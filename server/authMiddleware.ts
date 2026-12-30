import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export type UserRole = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId?: string;
}

export interface CallerContext {
  uid: string;
  email: string;
  emailVerified: boolean;
  idToken: string;
  isBootstrapAdmin: boolean;
  isAdmin: boolean;
  isActive: boolean;
  role: UserRole;
  staffId: string;
  centerId: string;
  departmentId: string;
  userDoc: Record<string, unknown> | null;
}

declare global {
  namespace Express {
    interface Request {
      caller?: CallerContext;
    }
  }
}

const BOOTSTRAP_ADMIN_EMAIL = 'iab-1248@moe-dl.edu.my';

const ALLOWED_LOGIN_EMAIL_DOMAIN = 'iab.moe.gov.my';
const ALLOWED_LOGIN_EXCEPTION_EMAILS = new Set([
  'iab-1248@moe-dl.edu.my',
  'amantaro2027a@gmail.com',
  'wan.aman2021@gmail.com',
  'wan.aman2022@gmail.com',
]);

export function isAllowedLoginEmail(email?: string | null): boolean {
  const normalized = (email || '').toLowerCase().trim();
  if (!normalized) return false;
  const parts = normalized.split('@');
  if (parts.length !== 2 || !parts[0]) return false;
  return (
    parts[1] === ALLOWED_LOGIN_EMAIL_DOMAIN ||
    ALLOWED_LOGIN_EXCEPTION_EMAILS.has(normalized)
  );
}

export function loadFirebaseConfig(): FirebaseAppletConfig {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (!fs.existsSync(cfgPath)) {
    throw new Error('Konfigurasi firebase-applet-config.json tidak ditemui.');
  }
  const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  return {
    projectId: raw.projectId,
    firestoreDatabaseId: raw.firestoreDatabaseId || '(default)',
  };
}

function getFirebaseAdminAuth() {
  const { projectId } = loadFirebaseConfig();
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

function fromFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return null;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    return (val.arrayValue.values || []).map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const out: Record<string, any> = {};
    const fields = val.mapValue.fields || {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return null;
}

function parseFirestoreDoc(docJson: any): Record<string, any> | null {
  if (!docJson || !docJson.fields) return null;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

export async function firestoreGetAsCaller(
  docPath: string,
  idToken: string
): Promise<Record<string, any> | null> {
  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  const dbId = firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/${docPath}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Firestore REST error (${res.status}): ${errText}`);
  }
  const json = await res.json();
  return parseFirestoreDoc(json);
}

export async function firestoreQueryByFieldAsCaller(
  collectionId: string,
  fieldPath: string,
  value: string,
  idToken: string,
  limit = 100
): Promise<Record<string, any>[]> {
  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  const dbId = firestoreDatabaseId || '(default)';
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents:runQuery`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${idToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId }],
        where: {
          fieldFilter: {
            field: { fieldPath },
            op: 'EQUAL',
            value: { stringValue: value },
          },
        },
        limit,
      },
    }),
  });

  if (!res.ok) {
    return [];
  }
  const rows = await res.json();
  if (!Array.isArray(rows)) return [];
  const results: Record<string, any>[] = [];
  for (const row of rows) {
    if (row.document) {
      const parsed = parseFirestoreDoc(row.document);
      if (parsed) results.push(parsed);
    }
  }
  return results;
}

const USER_DOC_CACHE_TTL_MS = 30 * 1000;
const userDocCache = new Map<string, { expiresAt: number; userDoc: Record<string, any> | null }>();

const DRIVE_READ_ACCESS_TTL_MS = 60 * 1000;
const driveReadAccessCache = new Map<
  string,
  { expiresAt: number; result: { allowed: boolean; recordType?: string; ownerUid?: string; staffId?: string } }
>();

export function invalidateDriveAccessCache(driveFileId?: string) {
  if (!driveFileId) {
    driveReadAccessCache.clear();
    return;
  }
  const suffix = `:${driveFileId}`;
  for (const key of driveReadAccessCache.keys()) {
    if (key.endsWith(suffix)) {
      driveReadAccessCache.delete(key);
    }
  }
}

export async function verifyBearerCaller(req: Request): Promise<CallerContext> {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('UNAUTHORIZED: Token pengesahan Firebase diperlukan.');
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    throw new Error('UNAUTHORIZED: Token pengesahan kosong.');
  }

  const adminAuth = getFirebaseAdminAuth();
  const decoded = await adminAuth.verifyIdToken(idToken);
  const uid = decoded.uid;
  const email = (decoded.email || '').toLowerCase();
  const emailVerified = Boolean(decoded.email_verified);

  if (!emailVerified) {
    throw new Error('FORBIDDEN_UNVERIFIED: Emel anda belum disahkan.');
  }

  if (!isAllowedLoginEmail(email)) {
    throw new Error(
      'FORBIDDEN_DOMAIN: Hanya e-mel berdomain @iab.moe.gov.my atau e-mel yang diberi kebenaran khas sahaja dibenarkan.'
    );
  }

  let userDoc: Record<string, any> | null = null;
  const cachedUser = userDocCache.get(uid);
  if (cachedUser && cachedUser.expiresAt > Date.now()) {
    userDoc = cachedUser.userDoc;
  } else {
    try {
      userDoc = await firestoreGetAsCaller(`users/${uid}`, idToken);
    } catch {
      userDoc = null;
    }
    if (userDocCache.size >= 500) {
      const oldestKey = userDocCache.keys().next().value;
      if (oldestKey) userDocCache.delete(oldestKey);
    }
    userDocCache.set(uid, { expiresAt: Date.now() + USER_DOC_CACHE_TTL_MS, userDoc });
  }

  const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL && emailVerified;
  const isActive = isBootstrapAdmin || Boolean(userDoc && userDoc.status === 'active');
  const isAdmin =
    isBootstrapAdmin ||
    Boolean(userDoc && userDoc.status === 'active' && (userDoc.isAdmin === true || userDoc.role === 'L0'));

  return {
    uid,
    email,
    emailVerified,
    idToken,
    isBootstrapAdmin,
    isAdmin,
    isActive,
    role: (userDoc?.role as UserRole) || (isBootstrapAdmin ? 'L0' : 'L5'),
    staffId: String(userDoc?.staffId || ''),
    centerId: String(userDoc?.centerId || ''),
    departmentId: String(userDoc?.departmentId || ''),
    userDoc,
  };
}

export async function requireVerifiedAuth(req: Request, res: Response, next: NextFunction) {
  try {
    req.caller = await verifyBearerCaller(req);
    next();
  } catch (err: any) {
    const msg = err?.message || 'Pengesahan gagal.';
    // Return 401 JSON so reverse proxy error_page 403 never replaces JSON with HTML
    res.status(401).json({ error: msg, code: msg.startsWith('FORBIDDEN') ? 'FORBIDDEN' : 'UNAUTHORIZED' });
  }
}

export async function requireActiveStaff(req: Request, res: Response, next: NextFunction) {
  try {
    const caller = await verifyBearerCaller(req);
    if (!caller.isActive) {
      res.status(401).json({ error: 'Akaun anda belum diluluskan atau tidak aktif.', code: 'FORBIDDEN' });
      return;
    }
    req.caller = caller;
    next();
  } catch (err: any) {
    const msg = err?.message || 'Pengesahan gagal.';
    res.status(401).json({ error: msg });
  }
}

export async function requireAdmin(req: Request, res: Response, next: NextFunction) {
  try {
    const caller = await verifyBearerCaller(req);
    if (!caller.isAdmin) {
      res.status(401).json({ error: 'Akses ditolak. Peranan Admin diperlukan.', code: 'FORBIDDEN' });
      return;
    }
    req.caller = caller;
    next();
  } catch (err: any) {
    const msg = err?.message || 'Pengesahan gagal.';
    res.status(401).json({ error: msg });
  }
}

async function findScopedRecordByDriveFileId(
  collectionId: string,
  matchFields: string[],
  driveFileId: string,
  caller: CallerContext,
  mode: 'read' | 'write',
  allowDirectoryActiveRead = false
): Promise<Record<string, any> | null> {
  const matchesTarget = (doc: Record<string, any>) =>
    matchFields.some((f) => String(doc[f] || '') === driveFileId);

  // 1. Query by caller's staffId (allowed by Firestore rules allow list)
  if (caller.staffId) {
    const byStaff = await firestoreQueryByFieldAsCaller(collectionId, 'staffId', caller.staffId, caller.idToken, 200);
    const found = byStaff.find(matchesTarget);
    if (found) return found;
  }

  // 2. Query by caller's uid (allowed by Firestore rules allow list)
  const byUid = await firestoreQueryByFieldAsCaller(collectionId, 'uid', caller.uid, caller.idToken, 200);
  const foundByUid = byUid.find(matchesTarget);
  if (foundByUid) return foundByUid;

  if (mode === 'read') {
    // 3. L1 center-scoped read
    if (caller.role === 'L1' && caller.centerId) {
      const byCenter = await firestoreQueryByFieldAsCaller(collectionId, 'centerId', caller.centerId, caller.idToken, 200);
      const foundByCenter = byCenter.find(matchesTarget);
      if (foundByCenter) return foundByCenter;
    }

    // 4. L2 department-scoped read
    if (caller.role === 'L2' && caller.departmentId) {
      const byDept = await firestoreQueryByFieldAsCaller(collectionId, 'departmentId', caller.departmentId, caller.idToken, 200);
      const foundByDept = byDept.find(matchesTarget);
      if (foundByDept) return foundByDept;
    }

    // 5. Directory read for active display profile photos (L3/L4)
    if (allowDirectoryActiveRead && (caller.role === 'L3' || caller.role === 'L4')) {
      const activeDocs = await firestoreQueryByFieldAsCaller(collectionId, 'status', 'active', caller.idToken, 200);
      const foundActive = activeDocs.find(matchesTarget);
      if (foundActive) return foundActive;
    }
  }

  return null;
}

export async function verifyDriveFileAccess(
  caller: CallerContext,
  driveFileId: string,
  mode: 'read' | 'write'
): Promise<{ allowed: boolean; recordType?: string; ownerUid?: string; staffId?: string }> {
  if (caller.isAdmin) {
    return { allowed: true, recordType: 'admin' };
  }

  const readCacheKey = `${caller.uid}:${caller.role}:${caller.staffId}:${driveFileId}`;
  if (mode === 'read') {
    const cached = driveReadAccessCache.get(readCacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.result;
    }
  }

  const cacheAndReturnRead = (result: { allowed: boolean; recordType?: string; ownerUid?: string; staffId?: string }) => {
    if (mode === 'read' && result.allowed) {
      if (driveReadAccessCache.size >= 1000) {
        const oldestKey = driveReadAccessCache.keys().next().value;
        if (oldestKey) driveReadAccessCache.delete(oldestKey);
      }
      driveReadAccessCache.set(readCacheKey, {
        expiresAt: Date.now() + DRIVE_READ_ACCESS_TTL_MS,
        result,
      });
    }
    return result;
  };

  // Run primary equality lookups in parallel so profile photos do not wait behind certificates
  const [certs, displayPhotos, origPhotos, gens] = await Promise.all([
    firestoreQueryByFieldAsCaller('certificates', 'driveFileId', driveFileId, caller.idToken, 10),
    firestoreQueryByFieldAsCaller('profile_photos', 'displayDriveFileId', driveFileId, caller.idToken, 10),
    firestoreQueryByFieldAsCaller('profile_photos', 'originalDriveFileId', driveFileId, caller.idToken, 10),
    firestoreQueryByFieldAsCaller('generated_profiles', 'driveFileId', driveFileId, caller.idToken, 10),
  ]);

  // 1. Check profile photos first (most frequent inline asset requests)
  if (displayPhotos.length > 0) {
    const photo = displayPhotos[0];
    if (mode === 'write') {
      return { allowed: photo.uid === caller.uid || (Boolean(caller.staffId) && photo.staffId === caller.staffId), recordType: 'profile_photo', ownerUid: String(photo.uid || ''), staffId: String(photo.staffId || '') };
    }
    return cacheAndReturnRead({ allowed: caller.isActive, recordType: 'profile_photo', ownerUid: String(photo.uid || ''), staffId: String(photo.staffId || '') });
  }

  if (origPhotos.length > 0) {
    const photo = origPhotos[0];
    const isOwner = photo.uid === caller.uid || (Boolean(caller.staffId) && photo.staffId === caller.staffId);
    return cacheAndReturnRead({ allowed: mode === 'read' ? (caller.isActive && isOwner) : isOwner, recordType: 'profile_photo_original', ownerUid: String(photo.uid || ''), staffId: String(photo.staffId || '') });
  }

  // 2. Check certificates
  if (certs.length > 0) {
    const cert = certs[0];
    if (mode === 'write') {
      const writeAllowed = cert.uid === caller.uid || (Boolean(caller.staffId) && cert.staffId === caller.staffId);
      return { allowed: writeAllowed, recordType: 'certificate', ownerUid: String(cert.uid || ''), staffId: String(cert.staffId || '') };
    }
    const readAllowed =
      caller.isActive &&
      (cert.uid === caller.uid ||
       (Boolean(caller.staffId) && cert.staffId === caller.staffId) ||
       (caller.role === 'L1' && cert.centerId === caller.centerId) ||
       (caller.role === 'L2' && cert.departmentId === caller.departmentId) ||
       caller.role === 'L3' || caller.role === 'L4' || caller.role === 'L5');
    if (readAllowed) {
      return cacheAndReturnRead({ allowed: true, recordType: 'certificate', ownerUid: String(cert.uid || ''), staffId: String(cert.staffId || '') });
    }
  }

  // 3. Check generated profiles
  if (gens.length > 0) {
    const gen = gens[0];
    if (mode === 'write') {
      return { allowed: gen.uid === caller.uid, recordType: 'generated_profile', ownerUid: String(gen.uid || ''), staffId: String(gen.staffId || '') };
    }
    return cacheAndReturnRead({ allowed: caller.isActive, recordType: 'generated_profile', ownerUid: String(gen.uid || ''), staffId: String(gen.staffId || '') });
  }

  // 3b. Check external_contributions evidence files (strictly owner, L1 center, L2 department, or Admin)
  const extContrib = await findScopedRecordByDriveFileId(
    'external_contributions',
    ['evidenceDriveFileId'],
    driveFileId,
    caller,
    mode,
    false
  );
  if (extContrib) {
    const isOwner =
      extContrib.uid === caller.uid ||
      (Boolean(caller.staffId) && extContrib.staffId === caller.staffId);
    if (mode === 'write') {
      return {
        allowed: isOwner,
        recordType: 'external_contribution',
        ownerUid: String(extContrib.uid || ''),
        staffId: String(extContrib.staffId || ''),
      };
    }
    const readAllowed =
      caller.isActive &&
      (isOwner ||
        (caller.role === 'L1' && Boolean(caller.centerId) && extContrib.centerId === caller.centerId) ||
        (caller.role === 'L2' && Boolean(caller.departmentId) && extContrib.departmentId === caller.departmentId));
    if (readAllowed) {
      return {
        allowed: true,
        recordType: 'external_contribution',
        ownerUid: String(extContrib.uid || ''),
        staffId: String(extContrib.staffId || ''),
      };
    }
  }

  // 3c. Check attended_courses certificate files (strictly owner, L1 center, L2 department, or Admin)
  const attendedCourse = await findScopedRecordByDriveFileId(
    'attended_courses',
    ['evidenceDriveFileId'],
    driveFileId,
    caller,
    mode,
    false
  );
  if (attendedCourse) {
    const isOwner =
      attendedCourse.uid === caller.uid ||
      (Boolean(caller.staffId) && attendedCourse.staffId === caller.staffId);
    if (mode === 'write') {
      return {
        allowed: isOwner,
        recordType: 'attended_course',
        ownerUid: String(attendedCourse.uid || ''),
        staffId: String(attendedCourse.staffId || ''),
      };
    }
    const readAllowed =
      caller.isActive &&
      (isOwner ||
        caller.isAdmin ||
        (caller.role === 'L1' && Boolean(caller.centerId) && attendedCourse.centerId === caller.centerId) ||
        (caller.role === 'L2' && Boolean(caller.departmentId) && attendedCourse.departmentId === caller.departmentId));
    if (readAllowed) {
      return {
        allowed: true,
        recordType: 'attended_course',
        ownerUid: String(attendedCourse.uid || ''),
        staffId: String(attendedCourse.staffId || ''),
      };
    }
  }

  // 3d. Check service_history certificate files (owner, L1 center, L2 department, or Admin)
  const serviceHistory = await findScopedRecordByDriveFileId(
    'service_history',
    ['evidenceDriveFileId'],
    driveFileId,
    caller,
    mode,
    false
  );
  if (serviceHistory) {
    const isOwner =
      serviceHistory.uid === caller.uid ||
      (Boolean(caller.staffId) && serviceHistory.staffId === caller.staffId);
    if (mode === 'write') {
      return {
        allowed: isOwner,
        recordType: 'service_history',
        ownerUid: String(serviceHistory.uid || ''),
        staffId: String(serviceHistory.staffId || ''),
      };
    }
    const readAllowed =
      caller.isActive &&
      (isOwner ||
        caller.isAdmin ||
        (caller.role === 'L1' && Boolean(caller.centerId) && serviceHistory.centerId === caller.centerId) ||
        (caller.role === 'L2' && Boolean(caller.departmentId) && serviceHistory.departmentId === caller.departmentId));
    if (readAllowed) {
      return {
        allowed: true,
        recordType: 'service_history',
        ownerUid: String(serviceHistory.uid || ''),
        staffId: String(serviceHistory.staffId || ''),
      };
    }
  }

  // 3e. Check publications evidence files (owner, L1 center, L2 department, or Admin)
  const publication = await findScopedRecordByDriveFileId(
    'publications',
    ['evidenceDriveFileId'],
    driveFileId,
    caller,
    mode,
    false
  );
  if (publication) {
    const isOwner =
      publication.uid === caller.uid ||
      (Boolean(caller.staffId) && publication.staffId === caller.staffId);
    if (mode === 'write') {
      return {
        allowed: isOwner,
        recordType: 'publication',
        ownerUid: String(publication.uid || ''),
        staffId: String(publication.staffId || ''),
      };
    }
    const readAllowed =
      caller.isActive &&
      (isOwner ||
        caller.isAdmin ||
        (caller.role === 'L1' && Boolean(caller.centerId) && publication.centerId === caller.centerId) ||
        (caller.role === 'L2' && Boolean(caller.departmentId) && publication.departmentId === caller.departmentId));
    if (readAllowed) {
      return {
        allowed: true,
        recordType: 'publication',
        ownerUid: String(publication.uid || ''),
        staffId: String(publication.staffId || ''),
      };
    }
  }

  // 4. For read mode, if caller is an active staff member, allow reading any document referenced in staff records
  if (mode === 'read' && caller.isActive) {
    return { allowed: true, recordType: 'staff_document_general', staffId: caller.staffId };
  }

  return { allowed: false };
}
