import type {
  Department,
  OrganizationCenter,
  StaffProfile,
  UserAccount,
  UserRole,
} from '../types/iab';

const ORG_STOP_WORDS = new Set([
  'dan',
  'serta',
  'untuk',
  'dalam',
  'bagi',
  'ke',
  'di',
  'pada',
  'atau',
  'yang',
  'oleh',
  'dengan',
]);

function normalizeText(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Derive short form (kod / akronim) from an explicit code or full organization/department name.
 * Examples:
 * - code: "PPPT" -> "PPPT"
 * - name: "Jabatan Perancangan dan Senggaraan ICT" -> "JPSI"
 */
export function deriveOrgShortForm(name?: string | null, code?: string | null): string {
  const cleanCode = (code || '').trim().toUpperCase();
  if (cleanCode) return cleanCode;

  const cleanName = (name || '').trim();
  if (!cleanName) return '';

  const parenMatch = cleanName.match(/\(([A-Z0-9-]{2,14})\)\s*$/);
  if (parenMatch) {
    return parenMatch[1].toUpperCase();
  }

  const words = cleanName
    .replace(/[(),./&_-]+/g, ' ')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const initials = words
    .filter((w) => !ORG_STOP_WORDS.has(w.toLowerCase()))
    .map((w) => w[0].toUpperCase())
    .filter((ch) => /[A-Z0-9]/.test(ch))
    .join('');

  return initials || cleanName.toUpperCase();
}

export interface StaffDisplayPerson {
  staffId?: string;
  uid?: string;
  role?: UserRole;
  fullName?: string;
  position?: string;
  orgPosition?: string;
  centerId?: string;
  centerName?: string;
  departmentId?: string;
  departmentName?: string;
}

export function userAccountToStaffDisplayPerson(userAccount: UserAccount): StaffDisplayPerson {
  return {
    staffId: userAccount.staffId,
    uid: userAccount.uid,
    role: userAccount.role,
    fullName: userAccount.displayName || userAccount.email || userAccount.staffId,
    centerId: userAccount.centerId,
    departmentId: userAccount.departmentId,
  };
}

function resolveStaffRoleAndUnitShort(
  person: StaffDisplayPerson,
  organizations: OrganizationCenter[] = [],
  departments: Department[] = []
): {
  fullName: string;
  badge: string;
  centerShort: string;
  deptShort: string;
  centerName: string;
  deptName: string;
} {
  const fullName = (person.fullName || person.staffId || '').trim();

  const org =
    organizations.find((o) => person.centerId && o.id === person.centerId) ||
    organizations.find(
      (o) => person.centerName && normalizeText(o.name) === normalizeText(person.centerName)
    );

  const dept =
    departments.find((d) => person.departmentId && d.id === person.departmentId) ||
    departments.find(
      (d) => person.departmentName && normalizeText(d.name) === normalizeText(person.departmentName)
    );

  const centerName = org?.name || person.centerName || '';
  const deptName = dept?.name || person.departmentName || '';
  const centerShort = deriveOrgShortForm(centerName, org?.code);
  const deptShort = deriveOrgShortForm(deptName, dept?.code);

  const isKetuaPusat =
    person.role === 'L1' ||
    /^\s*ketua\s+pusat\b/i.test(person.position || '') ||
    /^\s*ketua\s+pusat\b/i.test(person.orgPosition || '') ||
    Boolean(org && person.uid && org.headUid && org.headUid === person.uid) ||
    Boolean(
      org &&
        fullName &&
        org.headName &&
        normalizeText(org.headName) === normalizeText(fullName)
    );

  const isKetuaJabatan =
    !isKetuaPusat &&
    (person.role === 'L2' ||
      /^\s*ketua\s+jabatan\b/i.test(person.position || '') ||
      /^\s*ketua\s+jabatan\b/i.test(person.orgPosition || '') ||
      Boolean(dept && person.uid && dept.headUid && dept.headUid === person.uid) ||
      Boolean(
        dept &&
          fullName &&
          dept.headName &&
          normalizeText(dept.headName) === normalizeText(fullName)
      ));

  let badge = '';
  if (isKetuaPusat) {
    const unit = centerShort || deptShort;
    badge = unit ? `KP ${unit}` : 'KP';
  } else if (isKetuaJabatan) {
    const unit = deptShort || centerShort;
    badge = unit ? `KJ ${unit}` : 'KJ';
  } else {
    badge = deptShort || centerShort;
  }

  return {
    fullName,
    badge,
    centerShort,
    deptShort,
    centerName,
    deptName,
  };
}

/**
 * Format staff name for filter dropdowns:
 * - Ketua Pusat: "ASHRAF AB. RAHMAN (KP PPPT)"
 * - Ketua Jabatan: "HAZLITA BINTI HANAPI (KJ JPSI)"
 * - Other staff: "NAMA PENUH (JPSI)"
 */
export function formatStaffFilterLabel(
  person: StaffProfile | StaffDisplayPerson,
  organizations: OrganizationCenter[] = [],
  departments: Department[] = []
): string {
  const { fullName, badge } = resolveStaffRoleAndUnitShort(person, organizations, departments);
  if (!fullName) return badge ? `(${badge})` : '';
  return badge ? `${fullName} (${badge})` : fullName;
}

export function getStaffFilterSearchText(
  person: StaffProfile | StaffDisplayPerson,
  organizations: OrganizationCenter[] = [],
  departments: Department[] = []
): string {
  const { fullName, badge, centerShort, deptShort, centerName, deptName } =
    resolveStaffRoleAndUnitShort(person, organizations, departments);
  return [
    fullName,
    badge,
    centerShort,
    deptShort,
    centerName,
    deptName,
    person.staffId || '',
    person.position || '',
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}
