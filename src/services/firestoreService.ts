import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  limit,
  type DocumentReference,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  ATTENDED_COURSE_LEVELS,
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_APPLICATION_SKILL_CATEGORIES,
  DEFAULT_COMPETENCY_CATEGORIES,
  DEFAULT_EXPERTISE_CATEGORIES,
  DEFAULT_IAB_MODULES,
  DEFAULT_INSTITUTION_CATEGORIES,
  DEFAULT_KNOWLEDGE_SKILL_CATEGORIES,
  DEFAULT_PUBLICATION_YEARS,
  DIGITAL_EVIDENCE_TYPES,
  EXTERNAL_CONTRIBUTION_CATEGORIES,
  EXTERNAL_CONTRIBUTION_FORMS,
  EXTERNAL_CONTRIBUTION_LEVELS,
  EXTERNAL_CONTRIBUTION_ROLES,
  IAB_CERT_DEFINITIONS,
  IAB_MODULE_CONTRIBUTIONS,
  computeProfileCompletion,
  computeYearsOfService,
  getHighestQualificationFromList,
  normalizeGenderShort,
} from '../lib/constants';
import { deleteDriveFileApi } from './apiClient';
import type {
  AccountStatus,
  AchievementResearchRecord,
  ApcAwardRecord,
  AttendedCourseRecord,
  AuditLog,
  Certificate,
  CompetencyItem,
  CompetencyRecord,
  ConsultationRecord,
  Department,
  DigitalEvidenceItem,
  DigitalExpertiseEntry,
  DigitalExpertiseEntryRecord,
  DigitalExpertiseRecord,
  DriveSetting,
  ExpertiseRecord,
  ExternalContributionCategory,
  ExternalContributionFormType,
  ExternalContributionLevel,
  ExternalContributionRecord,
  ExternalContributionRole,
  GeneratedProfile,
  IabCertItem,
  IabCompetencyRecord,
  IabModuleContribution,
  InnovationRecord,
  NpqelSupervisionRecord,
  OrganizationCenter,
  OtherAchievementRecord,
  ProfilePhoto,
  ProgramEvaluationRecord,
  ProgramManagementRecord,
  Publication,
  Qualification,
  ServiceHistoryRecord,
  StaffAchievementsRecord,
  StaffFunctionsRecord,
  StaffPrivatePII,
  StaffProfile,
  SubkepakaranProposal,
  SystemSetting,
  DigitalExpertiseCategoryConfig,
  TeachingExperienceRecord,
  TeachingExternalEntry,
  TeachingIabEntry,
  TeachingSchoolEntry,
  ThinkTankRecord,
  TrainingRecord,
  UserAccount,
  UserInvitation,
  UserRole,
} from '../types/iab';
import { parseTimestampToDate } from '../lib/constants';

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input.trim().toLowerCase());
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function makeRecordId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

const utf8TextEncoder = new TextEncoder();

export function clipUtf8(value: unknown, maxBytes: number): string {
  const str = String(value ?? '').trim();
  if (!str || maxBytes <= 0) return '';
  if (utf8TextEncoder.encode(str).length <= maxBytes) return str;
  let out = '';
  let bytes = 0;
  for (const ch of str) {
    const chBytes = utf8TextEncoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out.trim();
}

export async function logAudit(params: {
  actionType: string;
  targetType: string;
  targetId: string;
  outcome: 'success' | 'failure';
  details: string;
  staffId?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = makeRecordId('LOG');
  const path = `audit_logs/${logId}`;
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      id: logId,
      actorUid: user.uid,
      actorEmail: (user.email || 'unknown').slice(0, 200),
      staffId: (params.staffId || '').slice(0, 64),
      actionType: params.actionType.slice(0, 80),
      targetType: params.targetType.slice(0, 80),
      targetId: params.targetId.slice(0, 128),
      outcome: params.outcome,
      details: params.details.slice(0, 500),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write warning:', err);
  }
}

// =========================================================
// SYSTEM SETTINGS & DEFAULT REFERENCE STRUCTURE
// =========================================================
export async function getSystemSettings(): Promise<SystemSetting | null> {
  const path = 'system_settings/main';
  try {
    const snap = await getDoc(doc(db, 'system_settings', 'main'));
    return snap.exists() ? (snap.data() as SystemSetting) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveSystemSettings(data: {
  systemName?: string;
  institutionName?: string;
  expertiseCategories?: string[];
  competencyCategories?: string[];
  applicationSkillCategories?: string[];
  knowledgeSkillCategories?: string[];
  applicationCompetencyLevels?: string[];
  knowledgeCompetencyLevels?: string[];
  digitalExpertiseTaxonomy?: DigitalExpertiseCategoryConfig[];
  qualificationLevelCategories?: string[];
  institutionCategories?: string[];
  publicationYears?: string[];
  iabModules?: string[];
  iabModuleContributions?: string[];
  trainingRoleCategories?: string[];
  programManagementRoleCategories?: string[];
  consultationTypeCategories?: string[];
  consultationRoleCategories?: string[];
  consultationLevelCategories?: string[];
  researchCategoryCategories?: string[];
  researchLevelCategories?: string[];
  writingCategoryCategories?: string[];
  writingLevelCategories?: string[];
  programEvaluationCenterCategories?: string[];
  evaluationRoleCategories?: string[];
  thinkTankLevelCategories?: string[];
  thinkTankRoleCategories?: string[];
  thinkTankStatusCategories?: string[];
  externalContributionTypes?: string[];
  externalContributionRoles?: string[];
  externalContributionLevels?: string[];
  attendedCourseLevels?: string[];
  positionCategories?: string[];
  gradeCategories?: string[];
  serviceSchemeCategories?: string[];
  serviceStatusCategories?: string[];
  iabTeachingTypeCategories?: string[];
  schoolSubjectCategories?: string[];
  externalTeachingTypeCategories?: string[];
  apcAwardCategories?: string[];
  innovationTypeCategories?: string[];
  innovationRoleCategories?: string[];
  innovationLevelCategories?: string[];
  otherAchievementTypeCategories?: string[];
  otherAchievementRoleCategories?: string[];
  otherAchievementLevelCategories?: string[];
  otherAchievementYearCategories?: string[];
  showLogoutButton?: boolean;
}): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  const path = 'system_settings/main';
  const cleanList = (arr: string[] | undefined, max: number) =>
    Array.from(new Set((arr || []).map((s) => clipUtf8(s, 160)).filter(Boolean))).slice(0, max);

  const cleanTaxonomy = (tax: DigitalExpertiseCategoryConfig[] | undefined) => {
    if (!tax) return undefined;
    return tax
      .slice(0, 40)
      .map((cat) => ({
        code: clipUtf8(cat.code, 24),
        name: clipUtf8(cat.name, 240),
        domains: (cat.domains || [])
          .slice(0, 40)
          .map((dom) => ({
            code: clipUtf8(dom.code, 32),
            name: clipUtf8(dom.name, 240),
            subExpertise: cleanList(dom.subExpertise, 60),
          }))
          .filter((dom) => dom.code.length > 0 && dom.name.length > 0),
      }))
      .filter((cat) => cat.code.length > 0 && cat.name.length > 0);
  };

  const safeExp = data.expertiseCategories ? cleanList(data.expertiseCategories, 60) : undefined;
  const safeApp = data.applicationSkillCategories
    ? cleanList(data.applicationSkillCategories, 60)
    : undefined;
  const safeKnow = data.knowledgeSkillCategories
    ? cleanList(data.knowledgeSkillCategories, 60)
    : undefined;
  const safeAppLevels = data.applicationCompetencyLevels
    ? cleanList(data.applicationCompetencyLevels, 20)
    : undefined;
  const safeKnowLevels = data.knowledgeCompetencyLevels
    ? cleanList(data.knowledgeCompetencyLevels, 20)
    : undefined;
  const safeTaxonomy = cleanTaxonomy(data.digitalExpertiseTaxonomy);
  const safeQualLevels = data.qualificationLevelCategories
    ? cleanList(data.qualificationLevelCategories, 40)
    : undefined;
  const safeInst = data.institutionCategories
    ? cleanList(data.institutionCategories, 120)
    : undefined;
  const safeYears = data.publicationYears
    ? cleanList(data.publicationYears, 40)
    : undefined;
  const safeIabModules = data.iabModules
    ? cleanList(data.iabModules, 100)
    : undefined;
  const safeIabModuleContributions = data.iabModuleContributions
    ? cleanList(data.iabModuleContributions, 60)
    : undefined;
  const safeTrainRoles = data.trainingRoleCategories
    ? cleanList(data.trainingRoleCategories, 40)
    : undefined;
  const safeProgMgmtRoles = data.programManagementRoleCategories
    ? cleanList(data.programManagementRoleCategories, 40)
    : undefined;
  const safeConsultTypes = data.consultationTypeCategories
    ? cleanList(data.consultationTypeCategories, 40)
    : undefined;
  const safeConsultRoles = data.consultationRoleCategories
    ? cleanList(data.consultationRoleCategories, 60)
    : undefined;
  const safeConsultLevels = data.consultationLevelCategories
    ? cleanList(data.consultationLevelCategories, 40)
    : undefined;
  const safeResearchCats = data.researchCategoryCategories
    ? cleanList(data.researchCategoryCategories, 40)
    : undefined;
  const safeResearchLevels = data.researchLevelCategories
    ? cleanList(data.researchLevelCategories, 40)
    : undefined;
  const safeWritingCats = data.writingCategoryCategories
    ? cleanList(data.writingCategoryCategories, 40)
    : undefined;
  const safeWritingLevels = data.writingLevelCategories
    ? cleanList(data.writingLevelCategories, 40)
    : undefined;
  const safeEvalCenters = data.programEvaluationCenterCategories
    ? cleanList(data.programEvaluationCenterCategories, 60)
    : undefined;
  const safeEvalRoles = data.evaluationRoleCategories
    ? cleanList(data.evaluationRoleCategories, 40)
    : undefined;
  const safeThinkLevels = data.thinkTankLevelCategories
    ? cleanList(data.thinkTankLevelCategories, 40)
    : undefined;
  const safeThinkRoles = data.thinkTankRoleCategories
    ? cleanList(data.thinkTankRoleCategories, 40)
    : undefined;
  const safeThinkStatuses = data.thinkTankStatusCategories
    ? cleanList(data.thinkTankStatusCategories, 20)
    : undefined;
  const safeExtTypes = data.externalContributionTypes
    ? cleanList(data.externalContributionTypes, 40)
    : undefined;
  const safeExtRoles = data.externalContributionRoles
    ? cleanList(data.externalContributionRoles, 60)
    : undefined;
  const safeExtLevels = data.externalContributionLevels
    ? cleanList(data.externalContributionLevels, 40)
    : undefined;
  const safeAttendedCourseLevels = data.attendedCourseLevels
    ? cleanList(data.attendedCourseLevels, 40)
    : undefined;
  const safePositions = data.positionCategories
    ? cleanList(data.positionCategories, 60)
    : undefined;
  const safeGrades = data.gradeCategories
    ? cleanList(data.gradeCategories, 60)
    : undefined;
  const safeSchemes = data.serviceSchemeCategories
    ? cleanList(data.serviceSchemeCategories, 60)
    : undefined;
  const safeStatuses = data.serviceStatusCategories
    ? cleanList(data.serviceStatusCategories, 40)
    : undefined;
  const safeIabTeachTypes = data.iabTeachingTypeCategories
    ? cleanList(data.iabTeachingTypeCategories, 60)
    : undefined;
  const safeSchoolSubjects = data.schoolSubjectCategories
    ? cleanList(data.schoolSubjectCategories, 100)
    : undefined;
  const safeExtTeachTypes = data.externalTeachingTypeCategories
    ? cleanList(data.externalTeachingTypeCategories, 60)
    : undefined;
  const safeApc = data.apcAwardCategories
    ? cleanList(data.apcAwardCategories, 40)
    : undefined;
  const safeInvTypes = data.innovationTypeCategories
    ? cleanList(data.innovationTypeCategories, 40)
    : undefined;
  const safeInvRoles = data.innovationRoleCategories
    ? cleanList(data.innovationRoleCategories, 40)
    : undefined;
  const safeInvLevels = data.innovationLevelCategories
    ? cleanList(data.innovationLevelCategories, 40)
    : undefined;
  const safeOtherTypes = data.otherAchievementTypeCategories
    ? cleanList(data.otherAchievementTypeCategories, 60)
    : undefined;
  const safeOtherRoles = data.otherAchievementRoleCategories
    ? cleanList(data.otherAchievementRoleCategories, 60)
    : undefined;
  const safeOtherLevels = data.otherAchievementLevelCategories
    ? cleanList(data.otherAchievementLevelCategories, 40)
    : undefined;
  const safeOtherYears = data.otherAchievementYearCategories
    ? cleanList(data.otherAchievementYearCategories, 60)
    : undefined;

  const mergedComp =
    safeApp || safeKnow
      ? cleanList([...(safeApp || []), ...(safeKnow || [])], 120)
      : data.competencyCategories
        ? cleanList(data.competencyCategories, 120)
        : undefined;

  const optionalPayload: Record<string, unknown> = {};
  if (safeTaxonomy && safeTaxonomy.length > 0) optionalPayload.digitalExpertiseTaxonomy = safeTaxonomy;
  if (safeQualLevels) optionalPayload.qualificationLevelCategories = safeQualLevels;
  if (safeTrainRoles) optionalPayload.trainingRoleCategories = safeTrainRoles;
  if (safeProgMgmtRoles) optionalPayload.programManagementRoleCategories = safeProgMgmtRoles;
  if (safeConsultTypes) optionalPayload.consultationTypeCategories = safeConsultTypes;
  if (safeConsultRoles) optionalPayload.consultationRoleCategories = safeConsultRoles;
  if (safeConsultLevels) optionalPayload.consultationLevelCategories = safeConsultLevels;
  if (safeResearchCats) optionalPayload.researchCategoryCategories = safeResearchCats;
  if (safeResearchLevels) optionalPayload.researchLevelCategories = safeResearchLevels;
  if (safeWritingCats) optionalPayload.writingCategoryCategories = safeWritingCats;
  if (safeWritingLevels) optionalPayload.writingLevelCategories = safeWritingLevels;
  if (safeEvalCenters) optionalPayload.programEvaluationCenterCategories = safeEvalCenters;
  if (safeEvalRoles) optionalPayload.evaluationRoleCategories = safeEvalRoles;
  if (safeThinkLevels) optionalPayload.thinkTankLevelCategories = safeThinkLevels;
  if (safeThinkRoles) optionalPayload.thinkTankRoleCategories = safeThinkRoles;
  if (safeThinkStatuses) optionalPayload.thinkTankStatusCategories = safeThinkStatuses;
  if (safeExtTypes) optionalPayload.externalContributionTypes = safeExtTypes;
  if (safeExtRoles) optionalPayload.externalContributionRoles = safeExtRoles;
  if (safeExtLevels) optionalPayload.externalContributionLevels = safeExtLevels;
  if (safeAttendedCourseLevels) optionalPayload.attendedCourseLevels = safeAttendedCourseLevels;
  if (safePositions) optionalPayload.positionCategories = safePositions;
  if (safeGrades) optionalPayload.gradeCategories = safeGrades;
  if (safeSchemes) optionalPayload.serviceSchemeCategories = safeSchemes;
  if (safeStatuses) optionalPayload.serviceStatusCategories = safeStatuses;
  if (safeIabTeachTypes) optionalPayload.iabTeachingTypeCategories = safeIabTeachTypes;
  if (safeSchoolSubjects) optionalPayload.schoolSubjectCategories = safeSchoolSubjects;
  if (safeExtTeachTypes) optionalPayload.externalTeachingTypeCategories = safeExtTeachTypes;
  if (safeApc) optionalPayload.apcAwardCategories = safeApc;
  if (safeInvTypes) optionalPayload.innovationTypeCategories = safeInvTypes;
  if (safeInvRoles) optionalPayload.innovationRoleCategories = safeInvRoles;
  if (safeInvLevels) optionalPayload.innovationLevelCategories = safeInvLevels;
  if (safeOtherTypes) optionalPayload.otherAchievementTypeCategories = safeOtherTypes;
  if (safeOtherRoles) optionalPayload.otherAchievementRoleCategories = safeOtherRoles;
  if (safeOtherLevels) optionalPayload.otherAchievementLevelCategories = safeOtherLevels;
  if (safeOtherYears) optionalPayload.otherAchievementYearCategories = safeOtherYears;

  if (safeAppLevels) optionalPayload.applicationCompetencyLevels = safeAppLevels;
  if (safeKnowLevels) optionalPayload.knowledgeCompetencyLevels = safeKnowLevels;
  if (typeof data.showLogoutButton === 'boolean') optionalPayload.showLogoutButton = data.showLogoutButton;

  const SYSTEM_SETTING_OPTIONAL_LIST_MAX: Record<string, number> = {
    applicationSkillCategories: 60,
    knowledgeSkillCategories: 60,
    applicationCompetencyLevels: 20,
    knowledgeCompetencyLevels: 20,
    institutionCategories: 120,
    publicationYears: 40,
    iabModules: 100,
    iabModuleContributions: 60,
    positionCategories: 60,
    gradeCategories: 60,
    serviceSchemeCategories: 60,
    serviceStatusCategories: 40,
    iabTeachingTypeCategories: 60,
    schoolSubjectCategories: 100,
    externalTeachingTypeCategories: 60,
    apcAwardCategories: 40,
    innovationTypeCategories: 40,
    innovationRoleCategories: 40,
    innovationLevelCategories: 40,
    qualificationLevelCategories: 40,
    trainingRoleCategories: 40,
    programManagementRoleCategories: 40,
    consultationTypeCategories: 40,
    consultationRoleCategories: 60,
    consultationLevelCategories: 40,
    researchCategoryCategories: 40,
    researchLevelCategories: 40,
    writingCategoryCategories: 40,
    writingLevelCategories: 40,
    programEvaluationCenterCategories: 60,
    evaluationRoleCategories: 40,
    thinkTankLevelCategories: 40,
    thinkTankRoleCategories: 40,
    thinkTankStatusCategories: 20,
    externalContributionTypes: 40,
    externalContributionRoles: 60,
    externalContributionLevels: 40,
    attendedCourseLevels: 40,
    otherAchievementTypeCategories: 60,
    otherAchievementRoleCategories: 60,
    otherAchievementLevelCategories: 40,
    otherAchievementYearCategories: 60,
  };

  const ALLOWED_SYSTEM_SETTING_KEYS = new Set<string>([
    'id',
    'systemName',
    'institutionName',
    'expertiseCategories',
    'competencyCategories',
    'digitalExpertiseTaxonomy',
    'showLogoutButton',
    'status',
    'createdAt',
    'updatedAt',
    'createdBy',
    'updatedBy',
    ...Object.keys(SYSTEM_SETTING_OPTIONAL_LIST_MAX),
  ]);

  const isFirestoreTimestamp = (val: unknown): boolean =>
    Boolean(
      val &&
        typeof val === 'object' &&
        (typeof (val as { toMillis?: unknown }).toMillis === 'function' ||
          ('seconds' in val && 'nanoseconds' in val))
    );

  let diagStep = 'read';
  let existingDataForDiag: Record<string, unknown> | null = null;
  let mergedPreviewForDiag: Record<string, unknown> | null = null;

  try {
    const sysRef = doc(db, 'system_settings', 'main');
    const existing = await getDocFromServer(sysRef).catch(() => getDoc(sysRef));
    if (existing.exists()) {
      diagStep = 'update';
      const ex = existing.data() as Record<string, unknown>;
      existingDataForDiag = ex;
      const updatePayload: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
        updatedBy: clipUtf8(uid, 128) || 'system',
        ...optionalPayload,
      };

      // Remove any unknown legacy keys that would trip hasOnly in security rules
      for (const k of Object.keys(ex)) {
        if (!ALLOWED_SYSTEM_SETTING_KEYS.has(k)) {
          updatePayload[k] = deleteField();
        }
      }

      // Repair missing or malformed required fields on existing document
      if (ex.id !== 'main') updatePayload.id = 'main';
      if (ex.status !== 'active') updatePayload.status = 'active';
      const clippedCreatedBy = typeof ex.createdBy === 'string' ? clipUtf8(ex.createdBy, 128) : '';
      if (!clippedCreatedBy || clippedCreatedBy !== ex.createdBy) {
        updatePayload.createdBy = clippedCreatedBy || clipUtf8(uid, 128) || 'system';
      }
      if (!isFirestoreTimestamp(ex.createdAt)) {
        updatePayload.createdAt = serverTimestamp();
      }

      const nextSystemName = clipUtf8(data.systemName, 160);
      if (nextSystemName) {
        updatePayload.systemName = nextSystemName;
      } else if (typeof ex.systemName !== 'string' || !clipUtf8(ex.systemName, 160)) {
        updatePayload.systemName = 'Sistem Pengurusan Modal Insan dan Kepakaran IAB';
      } else if (clipUtf8(ex.systemName, 160) !== ex.systemName) {
        updatePayload.systemName = clipUtf8(ex.systemName, 160);
      }

      const nextInstitutionName = clipUtf8(data.institutionName, 160);
      if (nextInstitutionName) {
        updatePayload.institutionName = nextInstitutionName;
      } else if (typeof ex.institutionName !== 'string' || !clipUtf8(ex.institutionName, 160)) {
        updatePayload.institutionName = 'Institut Aminuddin Baki (IAB), Kementerian Pendidikan';
      } else if (clipUtf8(ex.institutionName, 160) !== ex.institutionName) {
        updatePayload.institutionName = clipUtf8(ex.institutionName, 160);
      }

      if (safeExp) {
        updatePayload.expertiseCategories = safeExp;
      } else if (!Array.isArray(ex.expertiseCategories)) {
        updatePayload.expertiseCategories = DEFAULT_EXPERTISE_CATEGORIES;
      } else {
        updatePayload.expertiseCategories = cleanList(
          ex.expertiseCategories.map((x) => String(x)),
          60
        );
      }

      if (mergedComp) {
        updatePayload.competencyCategories = mergedComp;
      } else if (!Array.isArray(ex.competencyCategories)) {
        updatePayload.competencyCategories = DEFAULT_COMPETENCY_CATEGORIES;
      } else {
        updatePayload.competencyCategories = cleanList(
          ex.competencyCategories.map((x) => String(x)),
          120
        );
      }

      if (safeApp) updatePayload.applicationSkillCategories = safeApp;
      if (safeKnow) updatePayload.knowledgeSkillCategories = safeKnow;
      if (safeInst) updatePayload.institutionCategories = safeInst;
      if (safeYears) updatePayload.publicationYears = safeYears;
      if (safeIabModules) updatePayload.iabModules = safeIabModules;
      if (safeIabModuleContributions) {
        updatePayload.iabModuleContributions = safeIabModuleContributions;
      }

      // Sanitize or remove any malformed optional fields remaining on existing doc
      for (const [key, maxItems] of Object.entries(SYSTEM_SETTING_OPTIONAL_LIST_MAX)) {
        if (key in updatePayload || !(key in ex)) continue;
        const val = ex[key];
        if (!Array.isArray(val)) {
          updatePayload[key] = deleteField();
        } else {
          const cleanedExisting = cleanList(
            val.map((x) => String(x)),
            maxItems
          );
          const needsClean =
            cleanedExisting.length !== val.length ||
            val.some((x, idx) => typeof x !== 'string' || x !== cleanedExisting[idx]);
          if (needsClean) {
            updatePayload[key] = cleanedExisting;
          }
        }
      }

      if (!('digitalExpertiseTaxonomy' in updatePayload) && 'digitalExpertiseTaxonomy' in ex) {
        const rawTax = ex.digitalExpertiseTaxonomy;
        if (!Array.isArray(rawTax) || rawTax.length === 0) {
          updatePayload.digitalExpertiseTaxonomy = deleteField();
        } else {
          const cleanedTax = cleanTaxonomy(rawTax as DigitalExpertiseCategoryConfig[]) || [];
          if (cleanedTax.length === 0) {
            updatePayload.digitalExpertiseTaxonomy = deleteField();
          } else {
            updatePayload.digitalExpertiseTaxonomy = cleanedTax;
          }
        }
      }

      if (!('showLogoutButton' in updatePayload) && 'showLogoutButton' in ex && typeof ex.showLogoutButton !== 'boolean') {
        updatePayload.showLogoutButton = deleteField();
      }

      const mergedPreview: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(ex)) {
        if (ALLOWED_SYSTEM_SETTING_KEYS.has(k)) mergedPreview[k] = v;
      }
      for (const [k, v] of Object.entries(updatePayload)) {
        if (ALLOWED_SYSTEM_SETTING_KEYS.has(k) && v !== undefined) {
          const isDeleteSentinel =
            typeof v === 'object' &&
            v !== null &&
            String((v as { _methodName?: string })._methodName || '').includes('deleteField');
          if (isDeleteSentinel) {
            delete mergedPreview[k];
          } else {
            mergedPreview[k] = v;
          }
        }
      }
      if (!mergedPreview.createdAt) mergedPreview.createdAt = serverTimestamp();
      mergedPreview.updatedAt = serverTimestamp();
      mergedPreviewForDiag = mergedPreview;

      await updateDoc(sysRef, updatePayload);
    } else {
      diagStep = 'create';
      const createPayload: Record<string, unknown> = {
        id: 'main',
        systemName:
          clipUtf8(data.systemName || 'Sistem Pengurusan Modal Insan dan Kepakaran IAB', 160) ||
          'Sistem Pengurusan Modal Insan dan Kepakaran IAB',
        institutionName:
          clipUtf8(
            data.institutionName || 'Institut Aminuddin Baki (IAB), Kementerian Pendidikan',
            160
          ) || 'Institut Aminuddin Baki (IAB), Kementerian Pendidikan',
        expertiseCategories: safeExp || DEFAULT_EXPERTISE_CATEGORIES,
        competencyCategories: mergedComp || DEFAULT_COMPETENCY_CATEGORIES,
        applicationSkillCategories: safeApp || DEFAULT_APPLICATION_SKILL_CATEGORIES,
        knowledgeSkillCategories: safeKnow || DEFAULT_KNOWLEDGE_SKILL_CATEGORIES,
        institutionCategories: safeInst || DEFAULT_INSTITUTION_CATEGORIES,
        publicationYears: safeYears || DEFAULT_PUBLICATION_YEARS,
        iabModules: safeIabModules || DEFAULT_IAB_MODULES,
        iabModuleContributions: safeIabModuleContributions || IAB_MODULE_CONTRIBUTIONS,
        ...optionalPayload,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: clipUtf8(uid, 128) || 'system',
        updatedBy: clipUtf8(uid, 128) || 'system',
      };
      mergedPreviewForDiag = createPayload;
      await setDoc(sysRef, createPayload);
    }

    await logAudit({
      actionType: 'UPDATE_SYSTEM_SETTINGS',
      targetType: 'system_settings',
      targetId: 'main',
      outcome: 'success',
      details: 'Mengemas kini tetapan sistem dan katalog kategori.',
    });
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      const probeUpd = async (id: string, body: Record<string, unknown>) => {
        try {
          await updateDoc(doc(db, '_rules_health_sys', id), body);
          return 'ok';
        } catch (e: unknown) {
          const code = (e as { code?: string } | null)?.code;
          if (code === 'not-found') return 'nf';
          if (code === 'permission-denied') return 'pd';
          return code || 'err';
        }
      };
      const testBody = mergedPreviewForDiag || { updatedAt: serverTimestamp() };
      const [
        pV2,
        pAdm,
        pVal,
        pUpd,
        pReq,
        pOpt,
        pOpt1,
        pOpt2,
        pOpt3,
        pOpt4,
        pOpt5,
        pTs,
        pCat,
        pExVal,
        pExReq,
        pExOpt,
        pExOpt1,
        pExOpt2,
        pExOpt3,
        pExOpt4,
        pExOpt5,
      ] = await Promise.all([
        probeUpd('probe_sys_v2', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_adm', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_val', testBody),
        probeUpd('probe_sys_upd', testBody),
        probeUpd('probe_sys_req', testBody),
        probeUpd('probe_sys_opt', testBody),
        probeUpd('probe_sys_opt1', testBody),
        probeUpd('probe_sys_opt2', testBody),
        probeUpd('probe_sys_opt3', testBody),
        probeUpd('probe_sys_opt4', testBody),
        probeUpd('probe_sys_opt5', testBody),
        probeUpd('probe_sys_ts', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_cat', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exval', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exreq', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exopt', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exopt1', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exopt2', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exopt3', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exopt4', { updatedAt: serverTimestamp() }),
        probeUpd('probe_sys_exopt5', { updatedAt: serverTimestamp() }),
      ]);
      const checkFieldFailures = (obj: Record<string, unknown> | null): string[] => {
        if (!obj) return ['null_obj'];
        const fails: string[] = [];
        const reqKeys = [
          'id',
          'systemName',
          'institutionName',
          'expertiseCategories',
          'competencyCategories',
          'status',
          'createdAt',
          'updatedAt',
          'createdBy',
          'updatedBy',
        ];
        for (const rk of reqKeys) {
          if (!(rk in obj)) fails.push(`miss:${rk}`);
        }
        for (const k of Object.keys(obj)) {
          if (!ALLOWED_SYSTEM_SETTING_KEYS.has(k)) fails.push(`extra:${k}`);
        }
        if (typeof obj.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(obj.id)) {
          fails.push(`bad:id:${typeof obj.id}`);
        }
        if (typeof obj.systemName !== 'string' || obj.systemName.length < 1 || obj.systemName.length > 160) {
          fails.push(`bad:systemName:${typeof obj.systemName}:${String(obj.systemName || '').length}`);
        }
        if (
          typeof obj.institutionName !== 'string' ||
          obj.institutionName.length < 1 ||
          obj.institutionName.length > 160
        ) {
          fails.push(
            `bad:institutionName:${typeof obj.institutionName}:${String(obj.institutionName || '').length}`
          );
        }
        if (obj.status !== 'active') fails.push(`bad:status:${String(obj.status)}`);
        if (typeof obj.createdBy !== 'string' || obj.createdBy.length < 1 || obj.createdBy.length > 128) {
          fails.push(`bad:createdBy:${typeof obj.createdBy}:${String(obj.createdBy || '').length}`);
        }
        if (typeof obj.updatedBy !== 'string' || obj.updatedBy.length < 1 || obj.updatedBy.length > 128) {
          fails.push(`bad:updatedBy:${typeof obj.updatedBy}:${String(obj.updatedBy || '').length}`);
        }
        const checkListField = (k: string, max: number) => {
          if (!(k in obj)) return;
          const v = obj[k];
          if (!Array.isArray(v)) {
            fails.push(`badList:${k}:notArr:${typeof v}`);
            return;
          }
          if (v.length > max) {
            fails.push(`badList:${k}:len=${v.length}>${max}`);
            return;
          }
          if (v.length > 0 && (typeof v[0] !== 'string' || v[0].length > 160)) {
            fails.push(`badList:${k}:[0]=${typeof v[0]}:${String(v[0] || '').length}`);
          }
        };
        checkListField('expertiseCategories', 60);
        checkListField('competencyCategories', 120);
        for (const [ok, omax] of Object.entries(SYSTEM_SETTING_OPTIONAL_LIST_MAX)) {
          checkListField(ok, omax);
        }
        if ('digitalExpertiseTaxonomy' in obj) {
          const t = obj.digitalExpertiseTaxonomy;
          if (!Array.isArray(t) || t.length < 1 || t.length > 40) {
            fails.push(`bad:tax:arr:${Array.isArray(t) ? t.length : typeof t}`);
          }
        }
        return fails;
      };
      const exKeys = existingDataForDiag ? Object.keys(existingDataForDiag) : [];
      const extraExKeys = exKeys.filter((k) => !ALLOWED_SYSTEM_SETTING_KEYS.has(k));
      const diag = {
        step: diagStep,
        exExists: Boolean(existingDataForDiag),
        exId: existingDataForDiag?.id ?? null,
        exStatus: existingDataForDiag?.status ?? null,
        exCreatedAtType: existingDataForDiag
          ? existingDataForDiag.createdAt === null
            ? 'null'
            : isFirestoreTimestamp(existingDataForDiag.createdAt)
              ? 'ts'
              : typeof existingDataForDiag.createdAt
          : 'none',
        exKeys,
        extraExKeys,
        exFail: checkFieldFailures(existingDataForDiag),
        newFail: checkFieldFailures(mergedPreviewForDiag),
        taxLen: Array.isArray(mergedPreviewForDiag?.digitalExpertiseTaxonomy)
          ? (mergedPreviewForDiag?.digitalExpertiseTaxonomy as unknown[]).length
          : null,
        probes: `${pV2}/${pAdm}/${pVal}/${pUpd}/${pReq}/${pOpt}(${pOpt1},${pOpt2},${pOpt3},${pOpt4},${pOpt5})/${pTs}/${pCat}/${pExVal}/${pExReq}/${pExOpt}(${pExOpt1},${pExOpt2},${pExOpt3},${pExOpt4},${pExOpt5})`,
      };
      handleFirestoreError(
        new Error(`${baseMsg} [sysDiag:${JSON.stringify(diag)}]`),
        OperationType.WRITE,
        path
      );
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function ensureInitialSystemDefaults(adminUid: string): Promise<void> {
  try {
    const sysSnap = await getDoc(doc(db, 'system_settings', 'main'));
    if (!sysSnap.exists()) {
      await setDoc(doc(db, 'system_settings', 'main'), {
        id: 'main',
        systemName: 'Sistem Pengurusan Modal Insan dan Kepakaran IAB',
        institutionName: 'Institut Aminuddin Baki (IAB), Kementerian Pendidikan',
        expertiseCategories: DEFAULT_EXPERTISE_CATEGORIES,
        competencyCategories: DEFAULT_COMPETENCY_CATEGORIES,
        applicationSkillCategories: DEFAULT_APPLICATION_SKILL_CATEGORIES,
        knowledgeSkillCategories: DEFAULT_KNOWLEDGE_SKILL_CATEGORIES,
        institutionCategories: DEFAULT_INSTITUTION_CATEGORIES,
        publicationYears: DEFAULT_PUBLICATION_YEARS,
        iabModules: DEFAULT_IAB_MODULES,
        iabModuleContributions: IAB_MODULE_CONTRIBUTIONS,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: adminUid,
        updatedBy: adminUid,
      });
    }

    const driveSnap = await getDoc(doc(db, 'drive_settings', 'main'));
    if (!driveSnap.exists()) {
      await setDoc(doc(db, 'drive_settings', 'main'), {
        id: 'main',
        status: 'pending_configuration',
        connectedEmail: '',
        rootFolderId: '',
        folderIds: {},
        lastConnectedAt: '',
        lastUploadAt: '',
        uploadedDocumentsCount: 0,
        uploadedPhotosCount: 0,
        maxPhotoSizeMb: 5,
        maxCertSizeMb: 15,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: adminUid,
        updatedBy: adminUid,
      });
    }
  } catch (err) {
    console.warn('Initial system defaults note:', err);
  }
}

// =========================================================
// ORGANIZATIONS & DEPARTMENTS
// =========================================================
export function subscribeOrganizations(onData: (items: OrganizationCenter[]) => void) {
  const path = 'organizations';
  return onSnapshot(
    query(collection(db, path), orderBy('name', 'asc')),
    (snap) => {
      onData(snap.docs.map((d) => d.data() as OrganizationCenter));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeDepartments(onData: (items: Department[]) => void) {
  const path = 'departments';
  return onSnapshot(
    query(collection(db, path), orderBy('name', 'asc')),
    (snap) => {
      onData(snap.docs.map((d) => d.data() as Department));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function saveOrganization(org: Omit<OrganizationCenter, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>, isNew: boolean) {
  const uid = auth.currentUser?.uid || 'system';
  const path = `organizations/${org.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'organizations', org.id), {
        ...org,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    } else {
      await updateDoc(doc(db, 'organizations', org.id), {
        code: org.code,
        name: org.name,
        headName: org.headName,
        headUid: org.headUid,
        location: org.location,
        status: org.status,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }
    await logAudit({
      actionType: isNew ? 'CREATE_ORGANIZATION' : 'UPDATE_ORGANIZATION',
      targetType: 'organizations',
      targetId: org.id,
      outcome: 'success',
      details: `${isNew ? 'Menambah' : 'Mengemas kini'} Pusat: ${org.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveDepartment(dept: Omit<Department, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>, isNew: boolean) {
  const uid = auth.currentUser?.uid || 'system';
  const path = `departments/${dept.id}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'departments', dept.id), {
        ...dept,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    } else {
      await updateDoc(doc(db, 'departments', dept.id), {
        centerId: dept.centerId,
        code: dept.code,
        name: dept.name,
        headName: dept.headName,
        headUid: dept.headUid,
        status: dept.status,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }
    await logAudit({
      actionType: isNew ? 'CREATE_DEPARTMENT' : 'UPDATE_DEPARTMENT',
      targetType: 'departments',
      targetId: dept.id,
      outcome: 'success',
      details: `${isNew ? 'Menambah' : 'Mengemas kini'} Jabatan: ${dept.name}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteOrganization(centerId: string, centerName: string): Promise<void> {
  const path = `organizations/${centerId}`;
  try {
    await deleteDoc(doc(db, 'organizations', centerId));
    await logAudit({
      actionType: 'DELETE_ORGANIZATION',
      targetType: 'organizations',
      targetId: centerId,
      outcome: 'success',
      details: `Memadam Pusat: ${centerName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function deleteDepartment(deptId: string, deptName: string): Promise<void> {
  const path = `departments/${deptId}`;
  try {
    await deleteDoc(doc(db, 'departments', deptId));
    await logAudit({
      actionType: 'DELETE_DEPARTMENT',
      targetType: 'departments',
      targetId: deptId,
      outcome: 'success',
      details: `Memadam Jabatan: ${deptName}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// =========================================================
// USERS & INVITATIONS (ADMIN + AUTH)
// =========================================================
export function subscribeUsers(onData: (users: UserAccount[]) => void) {
  const path = 'users';
  return onSnapshot(
    query(collection(db, path), orderBy('displayName', 'asc')),
    (snap) => onData(snap.docs.map((d) => d.data() as UserAccount)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export function subscribeInvitations(onData: (invites: UserInvitation[]) => void) {
  const path = 'invitations';
  return onSnapshot(
    query(collection(db, path), orderBy('fullName', 'asc')),
    (snap) => onData(snap.docs.map((d) => d.data() as UserInvitation)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function createInvitation(params: {
  email: string;
  fullName: string;
  staffId: string;
  role: UserRole;
  isAdmin: boolean;
  centerId: string;
  departmentId: string;
}): Promise<string> {
  const uid = auth.currentUser?.uid || 'system';
  const normalizedEmail = params.email.trim().toLowerCase();
  const safeStaffId = params.staffId.trim().slice(0, 64);
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new Error('Alamat emel rasmi tidak sah.');
  }
  const inviteId = await sha256Hex(normalizedEmail);
  const path = `invitations/${inviteId}`;
  try {
    // Enforce unique email ID across invitations, email_registry, users, and staff_profiles
    const [existingInvSnap, existingRegSnap, existingUsersSnap, existingProfilesByEmailSnap, existingProfileBySidSnap] =
      await Promise.all([
        getDoc(doc(db, 'invitations', inviteId)),
        getDoc(doc(db, 'email_registry', inviteId)).catch(() => null),
        getDocs(query(collection(db, 'users'), where('email', '==', normalizedEmail))),
        getDocs(query(collection(db, 'staff_profiles'), where('officialEmail', '==', normalizedEmail))),
        safeStaffId && isValidFirestoreDocId(safeStaffId)
          ? getDoc(doc(db, 'staff_profiles', safeStaffId)).catch(() => null)
          : Promise.resolve(null),
      ]);

    if (existingInvSnap.exists()) {
      const prevInv = existingInvSnap.data() as Partial<UserInvitation>;
      if (prevInv.status !== 'revoked') {
        throw new Error(
          `Emel ${normalizedEmail} sudah mempunyai rekod jemputan atau akaun berdaftar dalam sistem. Setiap ID emel mestilah unik.`
        );
      }
    }
    if (existingRegSnap && existingRegSnap.exists()) {
      throw new Error(
        `Emel ${normalizedEmail} sudah didaftarkan dalam sistem. Setiap ID emel mestilah unik.`
      );
    }
    if (!existingUsersSnap.empty) {
      throw new Error(
        `Emel ${normalizedEmail} sudah wujud dalam Senarai Akaun Pengguna Sistem. Setiap ID emel mestilah unik.`
      );
    }
    const conflictingEmailProfile = existingProfilesByEmailSnap.docs.find((d) => {
      const data = d.data() as Partial<StaffProfile>;
      return data.staffId !== safeStaffId;
    });
    if (conflictingEmailProfile) {
      throw new Error(
        `Emel ${normalizedEmail} sudah digunakan oleh profil pegawai lain. Setiap ID emel mestilah unik.`
      );
    }
    if (existingProfileBySidSnap && existingProfileBySidSnap.exists()) {
      const profData = existingProfileBySidSnap.data() as Partial<StaffProfile>;
      const profEmail = String(profData.officialEmail || '').trim().toLowerCase();
      if (profEmail && profEmail !== normalizedEmail) {
        throw new Error(
          `ID Staf ${safeStaffId} sudah digunakan oleh emel lain (${profEmail}).`
        );
      }
    }

    await setDoc(doc(db, 'invitations', inviteId), {
      id: inviteId,
      email: normalizedEmail,
      fullName: params.fullName.trim().slice(0, 160),
      staffId: safeStaffId,
      role: params.role,
      isAdmin: params.isAdmin,
      centerId: params.centerId,
      departmentId: params.departmentId,
      status: 'invited',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
      updatedBy: uid,
    });
    await logAudit({
      actionType: 'CREATE_INVITATION',
      targetType: 'invitations',
      targetId: inviteId,
      staffId: safeStaffId,
      outcome: 'success',
      details: `Mendaftar jemputan pengguna ${normalizedEmail} (${params.role})`,
    });
    return inviteId;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('Setiap ID emel mestilah unik') ||
        err.message.includes('sudah digunakan oleh emel lain') ||
        err.message.includes('Alamat emel rasmi tidak sah'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

function rankCanonicalUser(u: UserAccount): number {
  let score = 0;
  if (u.status === 'active') score += 1000;
  else if (u.status === 'suspended') score += 300;
  else if (u.status === 'inactive') score += 200;
  else score += 100; // pending
  if (u.isAdmin) score += 50;
  if (u.invitationId) score += 25;
  if (u.staffId && !u.staffId.startsWith('IAB-STF-')) score += 10;
  return score;
}

export async function syncEmailRegistryFromUsers(users: UserAccount[]): Promise<number> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid || users.length === 0) return 0;

  const canonicalByEmail = new Map<string, UserAccount>();
  for (const u of users) {
    const email = (u.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) continue;
    const prev = canonicalByEmail.get(email);
    if (!prev || rankCanonicalUser(u) > rankCanonicalUser(prev)) {
      canonicalByEmail.set(email, u);
    }
  }

  let existingRegSnap;
  try {
    existingRegSnap = await getDocs(collection(db, 'email_registry'));
  } catch {
    return 0;
  }
  const existingMap = new Map<
    string,
    { id: string; email: string; uid: string; staffId: string; status: string }
  >();
  existingRegSnap.docs.forEach((d) => {
    const data = d.data() as {
      id: string;
      email: string;
      uid: string;
      staffId: string;
      status: string;
    };
    existingMap.set(d.id, data);
  });

  let synced = 0;
  for (const [email, canonical] of canonicalByEmail.entries()) {
    const emailHash = await sha256Hex(email);
    if (!isValidFirestoreDocId(emailHash) || !isValidFirestoreDocId(canonical.uid)) continue;
    const existing = existingMap.get(emailHash);
    const nextStaffId = (canonical.staffId || '').slice(0, 64);
    const nextStatus = canonical.status || 'active';

    if (!existing) {
      try {
        await setDoc(doc(db, 'email_registry', emailHash), {
          id: emailHash,
          email: email.slice(0, 200),
          uid: canonical.uid,
          staffId: nextStaffId,
          status: nextStatus,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: actorUid,
          updatedBy: actorUid,
        });
        synced += 1;
      } catch {
        // Non-fatal per-doc sync
      }
    } else if (
      existing.uid !== canonical.uid ||
      existing.staffId !== nextStaffId ||
      existing.status !== nextStatus
    ) {
      // Only update if existing uid is absent or superseded by canonical user
      const existingOwner = users.find((u) => u.uid === existing.uid);
      const shouldUpdate =
        !existingOwner ||
        existing.uid === canonical.uid ||
        rankCanonicalUser(canonical) > rankCanonicalUser(existingOwner);
      if (shouldUpdate) {
        try {
          await updateDoc(doc(db, 'email_registry', emailHash), {
            uid: canonical.uid,
            staffId: nextStaffId,
            status: nextStatus,
            updatedAt: serverTimestamp(),
            updatedBy: actorUid,
          });
          synced += 1;
        } catch {
          // Non-fatal per-doc sync
        }
      }
    }
  }
  return synced;
}

function isValidFirestoreDocId(id: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id);
}

export function mapAccountStatusToProfileStatus(status?: AccountStatus): 'active' | 'inactive' | 'draft' {
  if (status === 'active') return 'active';
  if (status === 'pending') return 'draft';
  return 'inactive';
}

export function isLecturerRole(role?: UserRole): boolean {
  return role === 'L1' || role === 'L2' || role === 'L3';
}

export function isSuperAdminIdentity(role?: UserRole, email?: string): boolean {
  return (
    role === 'L0' ||
    (email || '').trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()
  );
}

function buildBaselineStaffProfilePayload(params: {
  staffId: string;
  uid: string;
  fullName: string;
  officialEmail: string;
  role: UserRole;
  centerId: string;
  centerName: string;
  departmentId: string;
  departmentName: string;
  headOfCenter: string;
  headOfDepartment: string;
  status: 'active' | 'inactive' | 'draft';
  actorUid: string;
}): Record<string, unknown> {
  const safeName =
    clipUtf8((params.fullName || params.officialEmail || params.staffId || 'Pegawai IAB').trim(), 160) ||
    'Pegawai IAB';
  const rawEmail = (params.officialEmail || '').trim().toLowerCase();
  const safeEmail = clipUtf8(
    rawEmail.length >= 3 ? rawEmail : `${params.staffId.toLowerCase()}@iab.moe.gov.my`,
    200
  );
  const superAdmin = isSuperAdminIdentity(params.role, safeEmail);
  return {
    id: clipUtf8(params.staffId, 128),
    staffId: clipUtf8(params.staffId, 128),
    uid: clipUtf8(params.uid || '', 128),
    role: (['L0', 'L1', 'L2', 'L3', 'L4', 'L5'] as UserRole[]).includes(params.role)
      ? params.role
      : 'L5',
    fullName: safeName,
    officialEmail: safeEmail,
    position: '',
    grade: '',
    kupGrade: 'TIDAK BERKENAAN',
    scheme: '',
    isLecturer: isLecturerRole(params.role),
    centerId: clipUtf8(params.centerId || '', 64),
    centerName: clipUtf8((params.centerName || '').trim(), 160),
    departmentId: clipUtf8(params.departmentId || '', 64),
    departmentName: clipUtf8((params.departmentName || '').trim(), 160),
    unit: superAdmin ? 'TIADA MAKLUMAT' : '',
    orgPosition: superAdmin ? 'TIADA MAKLUMAT' : '',
    headOfCenter: clipUtf8((params.headOfCenter || '').trim(), 160),
    headOfDepartment: superAdmin
      ? 'TIADA MAKLUMAT'
      : clipUtf8((params.headOfDepartment || '').trim(), 160),
    highestQualification: '',
    primaryExpertise: '',
    secondaryExpertise: '',
    digitalCompetencies: [],
    expertiseKeywords: [],
    completionPercent: 0,
    missingSections: [],
    hasPhoto: false,
    photoDisplayUrl: '',
    certificateCount: 0,
    publicationCount: 0,
    status: params.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: clipUtf8(params.actorUid || 'system', 128) || 'system',
    updatedBy: clipUtf8(params.actorUid || 'system', 128) || 'system',
  };
}

async function syncStaffScopePlacement(
  staffId: string,
  centerId: string,
  departmentId: string,
  actorUid: string
): Promise<void> {
  if (!isValidFirestoreDocId(staffId)) return;
  const safeCenterId = String(centerId || '').slice(0, 64);
  const safeDepartmentId = String(departmentId || '').slice(0, 64);

  const piiRef = doc(db, 'staff_profiles', staffId, 'private', 'pii');
  const singletonCollections = [
    'expertise',
    'competencies',
    'digital_expertise',
    'iab_competencies',
    'staff_functions',
    'staff_achievements',
    'teaching_experiences',
    'profile_photos',
  ] as const;

  const singletonRefs = [piiRef, ...singletonCollections.map((colName) => doc(db, colName, staffId))];

  await Promise.allSettled(
    singletonRefs.map(async (ref) => {
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const data = snap.data() as { centerId?: string; departmentId?: string };
      if (data.centerId !== safeCenterId || data.departmentId !== safeDepartmentId) {
        await updateDoc(ref, {
          centerId: safeCenterId,
          departmentId: safeDepartmentId,
          updatedAt: serverTimestamp(),
          updatedBy: actorUid,
        });
      }
    })
  );

  const multiCollections = [
    'qualifications',
    'publications',
    'certificates',
    'external_contributions',
    'attended_courses',
    'digital_expertise_entries',
  ] as const;
  await Promise.allSettled(
    multiCollections.map(async (colName) => {
      const qSnap = await getDocs(query(collection(db, colName), where('staffId', '==', staffId)));
      await Promise.allSettled(
        qSnap.docs.map(async (d) => {
          const data = d.data() as { centerId?: string; departmentId?: string };
          if (data.centerId !== safeCenterId || data.departmentId !== safeDepartmentId) {
            await updateDoc(d.ref, {
              centerId: safeCenterId,
              departmentId: safeDepartmentId,
              updatedAt: serverTimestamp(),
              updatedBy: actorUid,
            });
          }
        })
      );
    })
  );
}

async function migrateStaffProfileId(params: {
  oldStaffId: string;
  newStaffId: string;
  targetUid: string;
  overrides: {
    fullName: string;
    officialEmail: string;
    role: UserRole;
    centerId: string;
    centerName: string;
    departmentId: string;
    departmentName: string;
    headOfCenter: string;
    headOfDepartment: string;
    status: 'active' | 'inactive' | 'draft';
  };
  actorUid: string;
}): Promise<boolean> {
  const { oldStaffId, newStaffId, targetUid, overrides, actorUid } = params;
  if (
    !oldStaffId ||
    !newStaffId ||
    oldStaffId === newStaffId ||
    !isValidFirestoreDocId(oldStaffId) ||
    !isValidFirestoreDocId(newStaffId)
  ) {
    return false;
  }

  const oldProfRef = doc(db, 'staff_profiles', oldStaffId);
  const newProfRef = doc(db, 'staff_profiles', newStaffId);
  const [oldProfSnap, newProfSnap] = await Promise.all([
    getDoc(oldProfRef).catch(() => null),
    getDoc(newProfRef).catch(() => null),
  ]);

  if (!oldProfSnap || !oldProfSnap.exists()) {
    return false;
  }

  const oldData = oldProfSnap.data() as Record<string, unknown>;
  if (oldData.uid && oldData.uid !== targetUid) {
    return false;
  }

  if (!newProfSnap || !newProfSnap.exists()) {
    const cleanNum = (v: unknown, min: number, max: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : min;
    };
    const cleanList = (v: unknown, max: number) =>
      Array.isArray(v)
        ? v
            .map((item) => clipUtf8(item, 160))
            .filter(Boolean)
            .slice(0, max)
        : [];
    const baseNew = buildBaselineStaffProfilePayload({
      staffId: newStaffId,
      uid: targetUid,
      fullName: overrides.fullName,
      officialEmail: overrides.officialEmail,
      role: overrides.role,
      centerId: overrides.centerId,
      centerName: overrides.centerName,
      departmentId: overrides.departmentId,
      departmentName: overrides.departmentName,
      headOfCenter: overrides.headOfCenter,
      headOfDepartment: overrides.headOfDepartment,
      status: overrides.status,
      actorUid,
    });
    await setDoc(newProfRef, {
      ...baseNew,
      position: clipUtf8(oldData.position, 120),
      grade: clipUtf8(oldData.grade, 40),
      kupGrade: clipUtf8(oldData.kupGrade || 'TIDAK BERKENAAN', 40) || 'TIDAK BERKENAAN',
      scheme: clipUtf8(oldData.scheme, 80),
      isLecturer:
        typeof oldData.isLecturer === 'boolean' ? oldData.isLecturer : isLecturerRole(overrides.role),
      unit: clipUtf8(oldData.unit, 120),
      orgPosition: clipUtf8(oldData.orgPosition, 120),
      highestQualification: clipUtf8(oldData.highestQualification, 80),
      primaryExpertise: clipUtf8(oldData.primaryExpertise, 160),
      secondaryExpertise: clipUtf8(oldData.secondaryExpertise, 160),
      digitalCompetencies: cleanList(oldData.digitalCompetencies, 60),
      expertiseKeywords: cleanList(oldData.expertiseKeywords, 30),
      completionPercent: cleanNum(oldData.completionPercent, 0, 100),
      missingSections: cleanList(oldData.missingSections, 12),
      hasPhoto: Boolean(oldData.hasPhoto),
      photoDisplayUrl: clipUtf8(oldData.photoDisplayUrl, 500),
      certificateCount: cleanNum(oldData.certificateCount, 0, 500),
      publicationCount: cleanNum(oldData.publicationCount, 0, 500),
    });
  }

  // Migrate PII subcollection if owned
  try {
    const oldPiiRef = doc(db, 'staff_profiles', oldStaffId, 'private', 'pii');
    const newPiiRef = doc(db, 'staff_profiles', newStaffId, 'private', 'pii');
    const [oldPiiSnap, newPiiSnap] = await Promise.all([getDoc(oldPiiRef), getDoc(newPiiRef)]);
    if (oldPiiSnap.exists()) {
      const piiData = oldPiiSnap.data() as Record<string, unknown>;
      if (!piiData.uid || piiData.uid === targetUid) {
        if (!newPiiSnap.exists()) {
          await setDoc(newPiiRef, {
            ...piiData,
            staffId: newStaffId,
            uid: targetUid,
            centerId: overrides.centerId,
            departmentId: overrides.departmentId,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: actorUid,
            updatedBy: actorUid,
          });
        }
        await deleteDoc(oldPiiRef);
      }
    }
  } catch {
    // Non-fatal PII migration fallback
  }

  // Migrate staff-id-keyed singleton collections
  const singletonCollections = [
    'expertise',
    'competencies',
    'digital_expertise',
    'iab_competencies',
    'staff_functions',
    'staff_achievements',
    'teaching_experiences',
    'profile_photos',
  ] as const;

  await Promise.allSettled(
    singletonCollections.map(async (colName) => {
      const oldRef = doc(db, colName, oldStaffId);
      const newRef = doc(db, colName, newStaffId);
      const [oldSnap, newSnap] = await Promise.all([getDoc(oldRef), getDoc(newRef)]);
      if (!oldSnap.exists()) return;
      const d = oldSnap.data() as Record<string, unknown>;
      if (d.uid && d.uid !== targetUid) return;
      if (!newSnap.exists()) {
        await setDoc(newRef, {
          ...d,
          id: newStaffId,
          staffId: newStaffId,
          uid: targetUid || String(d.uid || ''),
          centerId: overrides.centerId,
          departmentId: overrides.departmentId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: actorUid,
          updatedBy: actorUid,
        });
      }
      await deleteDoc(oldRef);
    })
  );

  // Migrate multi-doc collections (rules prevent mutating staffId on update, so clone with new ID & delete old)
  const multiPrefixMap = {
    qualifications: 'QUAL',
    publications: 'PUB',
    certificates: 'CERT',
    digital_expertise_entries: 'DIGEXP',
  } as const;

  await Promise.allSettled(
    (Object.keys(multiPrefixMap) as Array<keyof typeof multiPrefixMap>).map(async (colName) => {
      const qSnap = await getDocs(query(collection(db, colName), where('staffId', '==', oldStaffId)));
      for (const itemDoc of qSnap.docs) {
        const d = itemDoc.data() as Record<string, unknown>;
        if (d.uid && d.uid !== targetUid) continue;
        const clonedId = makeRecordId(multiPrefixMap[colName]);
        await setDoc(doc(db, colName, clonedId), {
          ...d,
          id: clonedId,
          staffId: newStaffId,
          uid: targetUid || String(d.uid || ''),
          centerId: overrides.centerId,
          departmentId: overrides.departmentId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: actorUid,
          updatedBy: actorUid,
        });
        await deleteDoc(itemDoc.ref);
      }
    })
  );

  await deleteDoc(oldProfRef).catch(() => {});
  return true;
}

export async function adminUpdateUserAccount(
  targetUid: string,
  updates: {
    displayName?: string;
    role?: UserRole;
    isAdmin?: boolean;
    status?: AccountStatus;
    centerId?: string;
    departmentId?: string;
    staffId?: string;
  },
  actionType = 'UPDATE_USER_ACCOUNT'
): Promise<void> {
  const actorUid = auth.currentUser?.uid || 'system';
  let currentPath = `users/${targetUid}`;
  let currentOp: OperationType = OperationType.UPDATE;
  let diagContext: Record<string, unknown> = {};
  const effectiveUpdates = { ...updates };
  if (effectiveUpdates.role === 'L0') {
    effectiveUpdates.isAdmin = true;
  }

  const allowedUserKeys = new Set([
    'uid', 'email', 'displayName', 'role', 'isAdmin', 'status',
    'centerId', 'departmentId', 'staffId', 'emailVerified',
    'providers', 'invitationId', 'lastLoginAt', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
  ]);
  const allowedProfileKeys = new Set([
    'id', 'staffId', 'uid', 'role', 'fullName', 'officialEmail', 'position', 'grade', 'kupGrade', 'scheme',
    'isLecturer', 'centerId', 'centerName', 'departmentId', 'departmentName',
    'unit', 'orgPosition', 'headOfCenter', 'headOfDepartment',
    'highestQualification', 'primaryExpertise', 'secondaryExpertise',
    'digitalCompetencies', 'expertiseKeywords', 'completionPercent', 'missingSections',
    'hasPhoto', 'photoDisplayUrl', 'certificateCount', 'publicationCount',
    'status', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
  ]);
  const validRoles: UserRole[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5'];
  const validAccountStatuses: AccountStatus[] = ['pending', 'active', 'suspended', 'inactive'];
  const sanitizeStrList = (v: unknown, max: number) =>
    Array.isArray(v)
      ? v
          .map((item) => clipUtf8(item, 160))
          .filter(Boolean)
          .slice(0, max)
      : [];
  const sanitizeNum = (v: unknown, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.round(n))) : min;
  };

  let lastProfileRef: ReturnType<typeof doc> | null = null;
  let lastExistingProfileRaw: Record<string, unknown> | null = null;
  let lastProfilePatch: Record<string, unknown> | null = null;
  let lastProfileSnapSrc: 'server' | 'cache' | 'none' = 'none';
  let lastNextStaffId = '';
  const requiredProfileKeys = [
    'id', 'staffId', 'uid', 'fullName', 'officialEmail', 'position', 'grade', 'scheme',
    'isLecturer', 'centerId', 'centerName', 'departmentId', 'departmentName',
    'unit', 'orgPosition', 'headOfCenter', 'headOfDepartment',
    'highestQualification', 'primaryExpertise', 'secondaryExpertise',
    'digitalCompetencies', 'expertiseKeywords', 'completionPercent', 'missingSections',
    'hasPhoto', 'photoDisplayUrl', 'certificateCount', 'publicationCount',
    'status', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
  ];

  try {
    const userRef = doc(db, 'users', targetUid);
    currentOp = OperationType.GET;
    const prevUserSnap = await getDocFromServer(userRef).catch(() => getDoc(userRef));
    const prevRaw =
      prevUserSnap && prevUserSnap.exists() ? (prevUserSnap.data() as Record<string, unknown>) : null;
    const prevUser = prevRaw as UserAccount | null;

    const rawRole = (effectiveUpdates.role ?? prevUser?.role ?? 'L5') as UserRole;
    const nextRole: UserRole = validRoles.includes(rawRole) ? rawRole : 'L5';
    const rawStatus = (effectiveUpdates.status ?? prevUser?.status ?? 'active') as AccountStatus;
    const nextStatus: AccountStatus = validAccountStatuses.includes(rawStatus) ? rawStatus : 'active';
    const oldStaffId = (prevUser?.staffId || '').trim();
    const rawNextStaffId = (effectiveUpdates.staffId ?? prevUser?.staffId ?? '').trim();
    const fallbackStaffId = `IAB-STF-${targetUid.slice(0, 6).toUpperCase().replace(/[^A-Z0-9_-]/g, 'X')}`;
    const nextStaffId = clipUtf8(
      rawNextStaffId && isValidFirestoreDocId(rawNextStaffId)
        ? rawNextStaffId
        : nextStatus === 'active'
          ? fallbackStaffId
          : rawNextStaffId,
      64
    );
    lastNextStaffId = nextStaffId;
    const nextDisplayName =
      clipUtf8(
        (
          effectiveUpdates.displayName ??
          prevUser?.displayName ??
          prevUser?.email ??
          nextStaffId ??
          'Pegawai IAB'
        ).trim(),
        160
      ) || 'Pegawai IAB';
    const rawNextEmail = (prevUser?.email || '').trim().toLowerCase();
    const nextEmail = clipUtf8(
      rawNextEmail.length >= 3 ? rawNextEmail : `${(nextStaffId || targetUid).toLowerCase()}@iab.moe.gov.my`,
      200
    );
    const nextCenterId = clipUtf8(effectiveUpdates.centerId ?? prevUser?.centerId ?? '', 64);
    const nextDepartmentId = clipUtf8(effectiveUpdates.departmentId ?? prevUser?.departmentId ?? '', 64);
    const nextIsAdmin =
      nextRole === 'L0'
        ? true
        : typeof effectiveUpdates.isAdmin === 'boolean'
          ? effectiveUpdates.isAdmin
          : Boolean(prevRaw?.isAdmin);

    const userPatch: Record<string, unknown> = {
      ...effectiveUpdates,
      displayName: nextDisplayName,
      role: nextRole,
      isAdmin: nextIsAdmin,
      status: nextStatus,
      centerId: nextCenterId,
      departmentId: nextDepartmentId,
      staffId: nextStaffId,
      updatedAt: serverTimestamp(),
      updatedBy: clipUtf8(actorUid, 128) || 'system',
    };
    if (prevRaw) {
      // Remove any unexpected legacy keys that break hasOnly()
      for (const k of Object.keys(prevRaw)) {
        if (!allowedUserKeys.has(k)) {
          userPatch[k] = deleteField();
        }
      }
      // Heal missing/invalid required fields on legacy user docs
      if (!('email' in prevRaw) || typeof prevRaw.email !== 'string' || prevRaw.email.trim().length < 3) {
        userPatch.email = nextEmail;
      }
      if (!('emailVerified' in prevRaw) || typeof prevRaw.emailVerified !== 'boolean') {
        userPatch.emailVerified = Boolean(prevRaw.emailVerified);
      }
      if (!('providers' in prevRaw) || !Array.isArray(prevRaw.providers)) {
        userPatch.providers = ['google.com'];
      } else {
        userPatch.providers = sanitizeStrList(prevRaw.providers, 10);
      }
      if (!('invitationId' in prevRaw) || typeof prevRaw.invitationId !== 'string') {
        userPatch.invitationId = '';
      } else if (prevRaw.invitationId.length > 128) {
        userPatch.invitationId = clipUtf8(prevRaw.invitationId, 128);
      }
      if (!('createdBy' in prevRaw) || typeof prevRaw.createdBy !== 'string' || !prevRaw.createdBy.trim()) {
        userPatch.createdBy = clipUtf8(actorUid, 128) || 'system';
      }
      if (
        !('createdAt' in prevRaw) ||
        prevRaw.createdAt == null ||
        typeof (prevRaw.createdAt as { toDate?: unknown }).toDate !== 'function'
      ) {
        userPatch.createdAt = serverTimestamp();
      }
    }

    currentPath = `users/${targetUid}`;
    currentOp = OperationType.UPDATE;
    diagContext = {
      step: 'update_user',
      prevKeys: prevRaw ? Object.keys(prevRaw) : [],
      extraKeys: prevRaw ? Object.keys(prevRaw).filter((k) => !allowedUserKeys.has(k)) : [],
      hasCreatedAt: prevRaw ? 'createdAt' in prevRaw : false,
      uidMatches: prevRaw ? prevRaw.uid === targetUid : null,
      patchKeys: Object.keys(userPatch),
    };
    await updateDoc(userRef, userPatch);

    const [orgSnap, deptSnap] = await Promise.all([
      nextCenterId && isValidFirestoreDocId(nextCenterId)
        ? getDoc(doc(db, 'organizations', nextCenterId)).catch(() => null)
        : Promise.resolve(null),
      nextDepartmentId && isValidFirestoreDocId(nextDepartmentId)
        ? getDoc(doc(db, 'departments', nextDepartmentId)).catch(() => null)
        : Promise.resolve(null),
    ]);
    const orgData = orgSnap && orgSnap.exists() ? (orgSnap.data() as Partial<OrganizationCenter>) : null;
    const deptData = deptSnap && deptSnap.exists() ? (deptSnap.data() as Partial<Department>) : null;
    const centerName = clipUtf8((orgData?.name || '').trim(), 160);
    const departmentName = clipUtf8((deptData?.name || '').trim(), 160);
    const orgHeadName = clipUtf8((orgData?.headName || '').trim(), 160);
    const deptHeadName = clipUtf8((deptData?.headName || '').trim(), 160);
    const profileStatus = mapAccountStatusToProfileStatus(nextStatus);

    if (oldStaffId && nextStaffId && oldStaffId !== nextStaffId && isValidFirestoreDocId(oldStaffId)) {
      currentPath = `staff_profiles/${nextStaffId}`;
      currentOp = OperationType.CREATE;
      diagContext = { step: 'migrate_staff_profile', oldStaffId, nextStaffId };
      await migrateStaffProfileId({
        oldStaffId,
        newStaffId: nextStaffId,
        targetUid,
        overrides: {
          fullName: nextDisplayName || nextEmail || nextStaffId,
          officialEmail: nextEmail,
          role: nextRole,
          centerId: nextCenterId,
          centerName,
          departmentId: nextDepartmentId,
          departmentName,
          headOfCenter: orgHeadName,
          headOfDepartment: deptHeadName,
          status: profileStatus,
        },
        actorUid,
      });
    }

    if (nextStaffId && isValidFirestoreDocId(nextStaffId)) {
      const profileRef = doc(db, 'staff_profiles', nextStaffId);
      lastProfileRef = profileRef;
      currentPath = `staff_profiles/${nextStaffId}`;
      currentOp = OperationType.GET;
      let profileSnap = null;
      try {
        profileSnap = await getDocFromServer(profileRef);
        lastProfileSnapSrc = 'server';
      } catch {
        profileSnap = await getDoc(profileRef);
        lastProfileSnapSrc = 'cache';
      }
      if (profileSnap && profileSnap.exists()) {
        const existingRaw = profileSnap.data() as Record<string, unknown>;
        lastExistingProfileRaw = existingRaw;
        const existing = existingRaw as Partial<StaffProfile>;
        const centerChanged = existing.centerId !== nextCenterId;
        const deptChanged = existing.departmentId !== nextDepartmentId;
        const safeEmailForProfile = clipUtf8(
          rawNextEmail.length >= 3
            ? rawNextEmail
            : existing.officialEmail && existing.officialEmail.trim().length >= 3
              ? existing.officialEmail.trim().toLowerCase()
              : `${nextStaffId.toLowerCase()}@iab.moe.gov.my`,
          200
        );
        const profilePatch: Record<string, unknown> = {
          uid: clipUtf8(targetUid, 128),
          role: nextRole,
          fullName:
            clipUtf8((nextDisplayName || existing.fullName || nextEmail || nextStaffId).trim(), 160) ||
            'Pegawai IAB',
          officialEmail: safeEmailForProfile,
          position: clipUtf8(existing.position, 120),
          grade: clipUtf8(existing.grade, 40),
          kupGrade: clipUtf8(existing.kupGrade || 'TIDAK BERKENAAN', 40) || 'TIDAK BERKENAAN',
          scheme: clipUtf8(existing.scheme, 80),
          isLecturer:
            typeof existing.isLecturer === 'boolean' ? existing.isLecturer : isLecturerRole(nextRole),
          centerId: nextCenterId,
          centerName: centerName || (centerChanged ? '' : clipUtf8(existing.centerName, 160)),
          departmentId: nextDepartmentId,
          departmentName: departmentName || (deptChanged ? '' : clipUtf8(existing.departmentName, 160)),
          unit: isSuperAdminIdentity(nextRole, safeEmailForProfile)
            ? 'TIADA MAKLUMAT'
            : clipUtf8(existing.unit, 120),
          orgPosition: isSuperAdminIdentity(nextRole, safeEmailForProfile)
            ? 'TIADA MAKLUMAT'
            : clipUtf8(existing.orgPosition, 120),
          headOfCenter: orgHeadName || (centerChanged ? '' : clipUtf8(existing.headOfCenter, 160)),
          headOfDepartment: isSuperAdminIdentity(nextRole, safeEmailForProfile)
            ? 'TIADA MAKLUMAT'
            : deptHeadName || (deptChanged ? '' : clipUtf8(existing.headOfDepartment, 160)),
          highestQualification: clipUtf8(existing.highestQualification, 80),
          primaryExpertise: clipUtf8(existing.primaryExpertise, 160),
          secondaryExpertise: clipUtf8(existing.secondaryExpertise, 160),
          digitalCompetencies: sanitizeStrList(existingRaw.digitalCompetencies, 60),
          expertiseKeywords: sanitizeStrList(existingRaw.expertiseKeywords, 30),
          completionPercent: sanitizeNum(existingRaw.completionPercent, 0, 100),
          missingSections: sanitizeStrList(existingRaw.missingSections, 12),
          hasPhoto: Boolean(existingRaw.hasPhoto),
          photoDisplayUrl: clipUtf8(existingRaw.photoDisplayUrl, 500),
          certificateCount: sanitizeNum(existingRaw.certificateCount, 0, 500),
          publicationCount: sanitizeNum(existingRaw.publicationCount, 0, 500),
          status: profileStatus,
          updatedAt: serverTimestamp(),
          updatedBy: clipUtf8(actorUid, 128) || 'system',
        };
        if (!('id' in existingRaw)) profilePatch.id = nextStaffId;
        if (!('staffId' in existingRaw)) profilePatch.staffId = nextStaffId;
        if (!('createdBy' in existingRaw) || typeof existingRaw.createdBy !== 'string' || !existingRaw.createdBy.trim()) {
          profilePatch.createdBy = clipUtf8(actorUid, 128) || 'system';
        }
        if (
          !('createdAt' in existingRaw) ||
          existingRaw.createdAt == null ||
          typeof (existingRaw.createdAt as { toDate?: unknown }).toDate !== 'function'
        ) {
          profilePatch.createdAt = serverTimestamp();
        }
        for (const k of Object.keys(existingRaw)) {
          if (!allowedProfileKeys.has(k)) {
            profilePatch[k] = deleteField();
          }
        }
        lastProfilePatch = profilePatch;

        currentOp = OperationType.UPDATE;
        diagContext = {
          step: 'update_staff_profile',
          snapSrc: lastProfileSnapSrc,
          existingId: existingRaw.id,
          existingStaffId: existingRaw.staffId,
          extraKeys: Object.keys(existingRaw).filter((k) => !allowedProfileKeys.has(k)),
          hasCreatedAt: 'createdAt' in existingRaw,
        };
        await updateDoc(profileRef, profilePatch);

        if (centerChanged || deptChanged || oldStaffId !== nextStaffId) {
          await syncStaffScopePlacement(nextStaffId, nextCenterId, nextDepartmentId, actorUid);
        }
      } else if (nextRole !== 'L0' || nextStatus === 'active') {
        currentOp = OperationType.CREATE;
        diagContext = { step: 'create_staff_profile', nextStaffId, nextRole, profileStatus };
        await setDoc(
          profileRef,
          buildBaselineStaffProfilePayload({
            staffId: nextStaffId,
            uid: targetUid,
            fullName: nextDisplayName || nextEmail || nextStaffId,
            officialEmail: nextEmail,
            role: nextRole,
            centerId: nextCenterId,
            centerName,
            departmentId: nextDepartmentId,
            departmentName,
            headOfCenter: orgHeadName,
            headOfDepartment: deptHeadName,
            status: profileStatus,
            actorUid,
          })
        );
      }
    }

    if (nextEmail && nextEmail.includes('@')) {
      try {
        const emailHash = await sha256Hex(nextEmail);
        const regRef = doc(db, 'email_registry', emailHash);
        const regSnap = await getDoc(regRef);
        if (!regSnap.exists()) {
          await setDoc(regRef, {
            id: emailHash,
            email: nextEmail,
            uid: targetUid,
            staffId: nextStaffId.slice(0, 64),
            status: nextStatus,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: actorUid,
            updatedBy: actorUid,
          });
        } else {
          const regData = regSnap.data() as { uid?: string };
          if (regData.uid === targetUid || nextStatus === 'active') {
            await updateDoc(regRef, {
              uid: regData.uid === targetUid || nextStatus === 'active' ? targetUid : regData.uid,
              staffId: nextStaffId.slice(0, 64),
              status: nextStatus,
              updatedAt: serverTimestamp(),
              updatedBy: actorUid,
            });
          }
        }
      } catch {
        // Non-fatal email registry sync
      }
    }

    await logAudit({
      actionType,
      targetType: 'users',
      targetId: targetUid,
      staffId: nextStaffId,
      outcome: 'success',
      details: `Kemas kini akaun (${JSON.stringify(effectiveUpdates)})`,
    });
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (
      baseMsg.toLowerCase().includes('permission') &&
      diagContext.step === 'update_staff_profile' &&
      lastExistingProfileRaw &&
      lastProfilePatch &&
      lastProfileRef
    ) {
      const merged: Record<string, unknown> = { ...lastExistingProfileRaw };
      const deletedKeys: string[] = [];
      for (const [k, v] of Object.entries(lastProfilePatch)) {
        if (v && typeof v === 'object' && '_methodName' in (v as Record<string, unknown>) && (v as Record<string, unknown>)._methodName === 'deleteField') {
          delete merged[k];
          deletedKeys.push(k);
        } else {
          merged[k] = v;
        }
      }
      const missingKeys = requiredProfileKeys.filter((k) => !(k in merged));
      const extraAfterPatch = Object.keys(merged).filter((k) => !allowedProfileKeys.has(k));
      const summarize = (v: unknown) => {
        if (v === null) return 'null';
        if (v === undefined) return 'undef';
        if (typeof v === 'string') return `s:${v.length}`;
        if (typeof v === 'boolean') return `b:${v}`;
        if (typeof v === 'number') return `n:${v}:${Number.isInteger(v) ? 'i' : 'f'}`;
        if (Array.isArray(v)) {
          const first = v[0];
          const fInfo = v.length === 0 ? '-' : typeof first === 'string' ? `s:${first.length}` : typeof first;
          return `arr:${v.length}:${fInfo}`;
        }
        if (typeof v === 'object') {
          const obj = v as Record<string, unknown>;
          if (typeof obj.toDate === 'function') return 'ts';
          if (typeof obj._methodName === 'string') return `fv:${obj._methodName}`;
          return `obj:${Object.keys(obj).slice(0, 4).join(',')}`;
        }
        return typeof v;
      };
      const jsFailed: string[] = [];
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(lastNextStaffId)) jsFailed.push('staffIdRegex');
      if (merged.id !== lastExistingProfileRaw.id) jsFailed.push('idMismatch');
      if (merged.staffId !== lastExistingProfileRaw.staffId) jsFailed.push('staffIdMismatch');
      const chkStr = (k: string, min: number, max: number) => {
        const v = merged[k];
        if (typeof v !== 'string' || v.length < min || v.length > max) jsFailed.push(`str:${k}:${summarize(v)}`);
      };
      const chkList = (k: string, max: number) => {
        const v = merged[k];
        if (!Array.isArray(v) || v.length > max || (v.length > 0 && (typeof v[0] !== 'string' || v[0].length > 160))) {
          jsFailed.push(`list:${k}:${summarize(v)}`);
        }
      };
      const chkNum = (k: string, min: number, max: number) => {
        const v = merged[k];
        if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) jsFailed.push(`num:${k}:${summarize(v)}`);
      };
      chkStr('fullName', 1, 160);
      chkStr('officialEmail', 3, 200);
      chkStr('position', 0, 120);
      chkStr('grade', 0, 40);
      if ('kupGrade' in merged) chkStr('kupGrade', 0, 40);
      chkStr('scheme', 0, 80);
      if (typeof merged.isLecturer !== 'boolean') jsFailed.push(`bool:isLecturer:${summarize(merged.isLecturer)}`);
      if (typeof merged.hasPhoto !== 'boolean') jsFailed.push(`bool:hasPhoto:${summarize(merged.hasPhoto)}`);
      if (!['active', 'inactive', 'draft'].includes(String(merged.status))) jsFailed.push(`enum:status:${String(merged.status)}`);
      if ('role' in merged && !['', 'L0', 'L1', 'L2', 'L3', 'L4', 'L5'].includes(String(merged.role))) {
        jsFailed.push(`enum:role:${String(merged.role)}`);
      }
      chkList('digitalCompetencies', 60);
      chkList('expertiseKeywords', 30);
      chkList('missingSections', 12);
      chkNum('completionPercent', 0, 100);
      chkNum('certificateCount', 0, 500);
      chkNum('publicationCount', 0, 500);
      chkStr('photoDisplayUrl', 0, 500);
      chkStr('updatedBy', 1, 128);

      let minProbe = 'untested';
      try {
        await updateDoc(lastProfileRef, {
          updatedAt: serverTimestamp(),
          updatedBy: clipUtf8(actorUid, 128) || 'system',
        });
        minProbe = 'ok';
      } catch (probeErr) {
        minProbe = probeErr instanceof Error ? probeErr.message : String(probeErr);
      }

      let serverExists: boolean | string = 'unknown';
      let serverKeys: number | null = null;
      try {
        const sSnap = await getDocFromServer(lastProfileRef);
        serverExists = sSnap.exists();
        serverKeys = sSnap.exists() ? Object.keys(sSnap.data() as Record<string, unknown>).length : 0;
      } catch (sErr) {
        serverExists = sErr instanceof Error ? sErr.message : String(sErr);
      }

      const diffKeys = Object.keys(lastProfilePatch).filter((k) => {
        if (k === 'updatedAt' || k === 'updatedBy') return false;
        return JSON.stringify(lastExistingProfileRaw?.[k]) !== JSON.stringify(merged[k]);
      });

      const runAdmProbe = async (probeId: string, body: Record<string, unknown>) => {
        try {
          await updateDoc(doc(db, '_rules_health', probeId), body);
          return 'ok';
        } catch (pErr) {
          const code = (pErr as { code?: string })?.code || '';
          const msg = pErr instanceof Error ? pErr.message : String(pErr);
          if (code === 'not-found' || msg.includes('No document to update')) return 'ALLOW';
          if (code === 'permission-denied' || msg.toLowerCase().includes('permission')) return 'DENY';
          return code || msg.slice(0, 40);
        }
      };
      const probeBase: Record<string, unknown> = { ...merged, updatedAt: serverTimestamp() };
      const probeDiffBase: Record<string, unknown> = {
        ...lastExistingProfileRaw,
        updatedAt: serverTimestamp(),
      };
      const [pAdmin, pValidId, pSchema, pIds, pTs, pCatNull, pCatTs, pDiff] = await Promise.all([
        runAdmProbe('probe_adm_is_admin', { updatedAt: serverTimestamp() }),
        runAdmProbe('probe_adm_valid_id', { staffId: lastNextStaffId }),
        runAdmProbe('probe_adm_sp_schema', probeBase),
        runAdmProbe('probe_adm_sp_ids', { id: merged.id, staffId: merged.staffId }),
        runAdmProbe('probe_adm_sp_ts', { updatedAt: serverTimestamp() }),
        runAdmProbe('probe_adm_sp_cat_null', { staffId: lastNextStaffId }),
        runAdmProbe('probe_adm_sp_cat_ts', { staffId: lastNextStaffId }),
        runAdmProbe('probe_adm_sp_diff', probeDiffBase),
      ]);

      diagContext = {
        ...diagContext,
        missingKeys,
        extraAfterPatch,
        deletedKeys,
        jsFailed,
        minProbe,
        serverExists,
        serverKeys,
        diffKeys,
        createdAtType: summarize(lastExistingProfileRaw.createdAt),
        updatedAtType: summarize(lastExistingProfileRaw.updatedAt),
        createdByType: summarize(lastExistingProfileRaw.createdBy),
        updatedByType: summarize(merged.updatedBy),
        roleVal: merged.role,
        statusVal: merged.status,
        ruleProbes: { pAdmin, pValidId, pSchema, pIds, pTs, pCatNull, pCatTs, pDiff },
      };
    }
    handleFirestoreError(
      new Error(`${baseMsg} [ctx:${JSON.stringify(diagContext)}]`),
      currentOp,
      currentPath
    );
  }
}

export async function syncStaffProfilesFromUsers(params: {
  users: UserAccount[];
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
}): Promise<number> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) return 0;

  const orgMap = new Map(params.organizations.map((o) => [o.id, o]));
  const deptMap = new Map(params.departments.map((d) => [d.id, d]));
  const profileByStaffId = new Map<string, StaffProfile>();
  const profileByUid = new Map<string, StaffProfile>();
  for (const p of params.profiles) {
    if (p.staffId) profileByStaffId.set(p.staffId, p);
    if (p.uid) profileByUid.set(p.uid, p);
  }

  const matchedProfileIds = new Set<string>();
  let syncedCount = 0;

  for (const u of params.users) {
    const sid = (u.staffId || '').trim();
    if (!sid || !isValidFirestoreDocId(sid)) continue;

    const org = orgMap.get(u.centerId || '');
    const dept = deptMap.get(u.departmentId || '');
    const centerId = (u.centerId || '').slice(0, 64);
    const departmentId = (u.departmentId || '').slice(0, 64);
    const centerName = (org?.name || '').trim().slice(0, 160);
    const departmentName = (dept?.name || '').trim().slice(0, 160);
    const orgHeadName = (org?.headName || '').trim().slice(0, 160);
    const deptHeadName = (dept?.headName || '').trim().slice(0, 160);
    const targetStatus = mapAccountStatusToProfileStatus(u.status);
    const targetIsLecturer = isLecturerRole(u.role);
    const targetName = (u.displayName || u.email || sid).trim().slice(0, 160);
    const rawEmail = (u.email || '').trim().toLowerCase();
    const targetEmail = (rawEmail.length >= 3 ? rawEmail : `${sid.toLowerCase()}@iab.edu.my`).slice(0, 200);

    const existingBySid = profileByStaffId.get(sid);
    const existingByUid = profileByUid.get(u.uid);

    if (existingByUid && existingByUid.staffId !== sid && (!existingByUid.uid || existingByUid.uid === u.uid)) {
      try {
        await migrateStaffProfileId({
          oldStaffId: existingByUid.staffId,
          newStaffId: sid,
          targetUid: u.uid,
          overrides: {
            fullName: targetName,
            officialEmail: targetEmail,
            role: u.role,
            centerId,
            centerName,
            departmentId,
            departmentName,
            headOfCenter: orgHeadName,
            headOfDepartment: deptHeadName,
            status: targetStatus,
          },
          actorUid,
        });
        matchedProfileIds.add(sid);
        syncedCount += 1;
        continue;
      } catch {
        // Fall through to normal upsert
      }
    }

    const existing =
      existingBySid ||
      params.profiles.find(
        (p) => !p.uid && rawEmail && p.officialEmail.trim().toLowerCase() === rawEmail
      );

    if (existing) {
      matchedProfileIds.add(existing.staffId);
      const centerChanged = existing.centerId !== centerId;
      const deptChanged = existing.departmentId !== departmentId;
      const nextCenterName = centerName || (centerChanged ? '' : existing.centerName || '');
      const nextDepartmentName = departmentName || (deptChanged ? '' : existing.departmentName || '');
      const isSuperAdmin = isSuperAdminIdentity(u.role, targetEmail);
      const nextHeadOfCenter = orgHeadName || (centerChanged ? '' : existing.headOfCenter || '');
      const nextHeadOfDepartment = isSuperAdmin
        ? 'TIADA MAKLUMAT'
        : deptHeadName || (deptChanged ? '' : existing.headOfDepartment || '');

      const needsUpdate =
        existing.uid !== u.uid ||
        existing.fullName !== targetName ||
        existing.officialEmail !== targetEmail ||
        existing.role !== u.role ||
        existing.centerId !== centerId ||
        existing.centerName !== nextCenterName ||
        existing.departmentId !== departmentId ||
        existing.departmentName !== nextDepartmentName ||
        existing.status !== targetStatus ||
        (isSuperAdmin &&
          (existing.unit !== 'TIADA MAKLUMAT' ||
            existing.orgPosition !== 'TIADA MAKLUMAT' ||
            existing.headOfDepartment !== 'TIADA MAKLUMAT'));

      if (needsUpdate && isValidFirestoreDocId(existing.staffId)) {
        try {
          await updateDoc(doc(db, 'staff_profiles', existing.staffId), {
            uid: u.uid,
            fullName: targetName,
            officialEmail: targetEmail,
            role: u.role,
            isLecturer:
              typeof existing.isLecturer === 'boolean' ? existing.isLecturer : targetIsLecturer,
            centerId,
            centerName: nextCenterName,
            departmentId,
            departmentName: nextDepartmentName,
            ...(isSuperAdmin
              ? { unit: 'TIADA MAKLUMAT', orgPosition: 'TIADA MAKLUMAT' }
              : {}),
            headOfCenter: nextHeadOfCenter,
            headOfDepartment: nextHeadOfDepartment,
            status: targetStatus,
            updatedAt: serverTimestamp(),
            updatedBy: actorUid,
          });
          if (centerChanged || deptChanged) {
            await syncStaffScopePlacement(existing.staffId, centerId, departmentId, actorUid);
          }
          syncedCount += 1;
        } catch {
          // Skip individual non-fatal sync error
        }
      }
    } else if (u.role !== 'L0') {
      try {
        await setDoc(
          doc(db, 'staff_profiles', sid),
          buildBaselineStaffProfilePayload({
            staffId: sid,
            uid: u.uid,
            fullName: targetName,
            officialEmail: targetEmail,
            role: u.role,
            centerId,
            centerName,
            departmentId,
            departmentName,
            headOfCenter: orgHeadName,
            headOfDepartment: deptHeadName,
            status: targetStatus,
            actorUid,
          })
        );
        matchedProfileIds.add(sid);
        syncedCount += 1;
      } catch {
        // Skip individual non-fatal create error
      }
    }
  }

  // Deactivate any orphan staff_profiles whose user account no longer exists in Senarai Akaun Pengguna Sistem
  const validUserUids = new Set(params.users.map((u) => u.uid));
  const validUserStaffIds = new Set(params.users.map((u) => (u.staffId || '').trim()).filter(Boolean));
  for (const p of params.profiles) {
    if (matchedProfileIds.has(p.staffId)) continue;
    const hasValidUser =
      (p.uid && validUserUids.has(p.uid)) || (p.staffId && validUserStaffIds.has(p.staffId));
    if (!hasValidUser && p.status !== 'inactive' && isValidFirestoreDocId(p.staffId)) {
      try {
        await updateDoc(doc(db, 'staff_profiles', p.staffId), {
          status: 'inactive',
          updatedAt: serverTimestamp(),
          updatedBy: actorUid,
        });
        syncedCount += 1;
      } catch {
        // Skip non-fatal orphan deactivation error
      }
    }
  }

  return syncedCount;
}

// =========================================================
// STAFF PROFILES (SCOPED BY RBAC)
// =========================================================
export function subscribeScopedStaffProfiles(
  user: UserAccount,
  onData: (profiles: StaffProfile[]) => void
) {
  const col = collection(db, 'staff_profiles');
  let q;
  if (user.isAdmin) {
    q = query(col);
  } else if (user.role === 'L1' && user.centerId) {
    q = query(col, where('centerId', '==', user.centerId));
  } else if (user.role === 'L2' && user.departmentId) {
    q = query(col, where('departmentId', '==', user.departmentId));
  } else if (user.role === 'L3' || user.role === 'L4') {
    q = query(col, where('status', '==', 'active'));
  } else {
    q = query(col, where('uid', '==', user.uid));
  }

  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as StaffProfile);
      list.sort((a, b) => (a.fullName || '').localeCompare(b.fullName || ''));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'staff_profiles')
  );
}

function buildScopedStaffSubQuery(
  collectionName:
    | 'qualifications'
    | 'publications'
    | 'certificates'
    | 'digital_expertise_entries'
    | 'external_contributions'
    | 'attended_courses'
    | 'service_history',
  staffId: string,
  viewer?: UserAccount | null
) {
  const col = collection(db, collectionName);
  if (!viewer || viewer.isAdmin || viewer.staffId === staffId) {
    return query(col, where('staffId', '==', staffId));
  }
  if (viewer.role === 'L1' && viewer.centerId) {
    return query(col, where('centerId', '==', viewer.centerId));
  }
  if (viewer.role === 'L2' && viewer.departmentId) {
    return query(col, where('departmentId', '==', viewer.departmentId));
  }
  if (
    (viewer.role === 'L3' || viewer.role === 'L4') &&
    collectionName !== 'certificates' &&
    collectionName !== 'external_contributions' &&
    collectionName !== 'attended_courses' &&
    collectionName !== 'service_history'
  ) {
    return query(col, where('status', '==', 'active'));
  }
  return null;
}

function toPlainDigitalExpertiseEntry(rec: DigitalExpertiseEntryRecord): DigitalExpertiseEntry {
  const dt = parseTimestampToDate(rec.updatedAt ?? rec.createdAt);
  return {
    id: rec.id,
    categoryCode: rec.categoryCode,
    categoryName: rec.categoryName,
    domainCode: rec.domainCode,
    domainName: rec.domainName,
    subExpertise: rec.subExpertise,
    isCustomSubExpertise: Boolean(rec.isCustomSubExpertise),
    customProposalId: rec.customProposalId || '',
    details: rec.details,
    evidences: Array.isArray(rec.evidences) ? rec.evidences : [],
    ...(dt ? { updatedAt: dt.toISOString() } : {}),
  };
}

function sortEntryRecordsChrono(records: DigitalExpertiseEntryRecord[]): DigitalExpertiseEntryRecord[] {
  const toMs = (val: unknown): number => {
    if (!val) return 0;
    if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
      return (val as { toMillis: () => number }).toMillis();
    }
    if (typeof (val as { seconds?: number }).seconds === 'number') {
      return ((val as { seconds: number }).seconds || 0) * 1000;
    }
    return 0;
  };
  return [...records].sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
}

export function mergeDigitalExpertiseForStaff(
  staffId: string,
  legacyRecord: DigitalExpertiseRecord | null,
  entryRecords: DigitalExpertiseEntryRecord[]
): DigitalExpertiseRecord | null {
  const sortedRecs = sortEntryRecordsChrono(entryRecords);
  const overrideById = new Map<string, DigitalExpertiseEntryRecord>();
  for (const rec of sortedRecs) {
    if (rec.id) overrideById.set(rec.id, rec);
  }

  const mergedEntries: DigitalExpertiseEntry[] = [];
  const seenIds = new Set<string>();

  const legacyDocIso = toIsoTimestamp(legacyRecord?.updatedAt ?? legacyRecord?.createdAt);
  for (const leg of legacyRecord?.entries || []) {
    if (!leg?.id || seenIds.has(leg.id)) continue;
    seenIds.add(leg.id);
    const override = overrideById.get(leg.id);
    if (override) {
      if (override.status === 'active') {
        mergedEntries.push(toPlainDigitalExpertiseEntry(override));
      }
    } else {
      mergedEntries.push({
        ...leg,
        ...(leg.updatedAt ? {} : legacyDocIso ? { updatedAt: legacyDocIso } : {}),
      });
    }
  }

  for (const rec of sortedRecs) {
    if (!rec.id || seenIds.has(rec.id)) continue;
    seenIds.add(rec.id);
    if (rec.status === 'active') {
      mergedEntries.push(toPlainDigitalExpertiseEntry(rec));
    }
  }

  if (legacyRecord) {
    return {
      ...legacyRecord,
      entries: mergedEntries,
    };
  }

  const firstActive = sortedRecs.find((r) => r.status === 'active');
  if (!firstActive && mergedEntries.length === 0) {
    return null;
  }

  const meta = firstActive || sortedRecs[0];
  return {
    id: staffId,
    staffId,
    uid: meta?.uid || '',
    centerId: meta?.centerId || '',
    departmentId: meta?.departmentId || '',
    entries: mergedEntries,
    status: 'active',
    createdAt: meta?.createdAt,
    updatedAt: meta?.updatedAt,
    createdBy: meta?.createdBy || '',
    updatedBy: meta?.updatedBy || '',
  };
}

function mergeScopedDigitalExpertiseLists(
  legacyRecords: DigitalExpertiseRecord[],
  entryRecords: DigitalExpertiseEntryRecord[]
): DigitalExpertiseRecord[] {
  const legacyByStaff = new Map<string, DigitalExpertiseRecord>();
  for (const rec of legacyRecords) {
    if (rec?.staffId) legacyByStaff.set(rec.staffId, rec);
  }
  const entriesByStaff = new Map<string, DigitalExpertiseEntryRecord[]>();
  for (const er of entryRecords) {
    if (!er?.staffId) continue;
    const list = entriesByStaff.get(er.staffId) || [];
    list.push(er);
    entriesByStaff.set(er.staffId, list);
  }

  const allStaffIds = new Set<string>([
    ...legacyByStaff.keys(),
    ...entriesByStaff.keys(),
  ]);

  const result: DigitalExpertiseRecord[] = [];
  for (const sid of allStaffIds) {
    const merged = mergeDigitalExpertiseForStaff(
      sid,
      legacyByStaff.get(sid) || null,
      entriesByStaff.get(sid) || []
    );
    if (merged) result.push(merged);
  }
  return result;
}

export async function getStaffProfileBundle(
  staffId: string,
  viewer?: UserAccount | null
): Promise<{
  profile: StaffProfile | null;
  pii: StaffPrivatePII | null;
  qualifications: Qualification[];
  expertise: ExpertiseRecord | null;
  competencies: CompetencyRecord | null;
  digitalExpertise: DigitalExpertiseRecord | null;
  iabCompetencies: IabCompetencyRecord | null;
  staffFunctions: StaffFunctionsRecord | null;
  staffAchievements: StaffAchievementsRecord | null;
  teachingExperience: TeachingExperienceRecord | null;
  publications: Publication[];
  certificates: Certificate[];
  externalContributions: ExternalContributionRecord[];
  attendedCourses: AttendedCourseRecord[];
  serviceHistory: ServiceHistoryRecord[];
  photo: ProfilePhoto | null;
}> {
  try {
    const profileSnap = await getDoc(doc(db, 'staff_profiles', staffId));
    const profile = profileSnap.exists() ? (profileSnap.data() as StaffProfile) : null;

    const canAccessPiiAndCerts =
      !viewer ||
      viewer.isAdmin ||
      viewer.staffId === staffId ||
      (viewer.role === 'L1' && Boolean(viewer.centerId) && (!profile || profile.centerId === viewer.centerId)) ||
      (viewer.role === 'L2' && Boolean(viewer.departmentId) && (!profile || profile.departmentId === viewer.departmentId));

    let pii: StaffPrivatePII | null = null;
    if (canAccessPiiAndCerts) {
      try {
        const piiSnap = await getDoc(doc(db, 'staff_profiles', staffId, 'private', 'pii'));
        pii = piiSnap.exists() ? (piiSnap.data() as StaffPrivatePII) : null;
      } catch {
        pii = null; // Restricted PII if caller lacks scope
      }
    }

    const qualQuery = buildScopedStaffSubQuery('qualifications', staffId, viewer);
    const pubQuery = buildScopedStaffSubQuery('publications', staffId, viewer);
    const certQuery = canAccessPiiAndCerts
      ? buildScopedStaffSubQuery('certificates', staffId, viewer)
      : null;
    const digEntryQuery = buildScopedStaffSubQuery('digital_expertise_entries', staffId, viewer);
    const extContribQuery = buildScopedStaffSubQuery('external_contributions', staffId, viewer);
    const attendedCoursesQuery = canAccessPiiAndCerts
      ? buildScopedStaffSubQuery('attended_courses', staffId, viewer)
      : null;
    const serviceHistoryQuery = canAccessPiiAndCerts
      ? buildScopedStaffSubQuery('service_history', staffId, viewer)
      : null;

    const [
      qualSnap,
      expSnap,
      compSnap,
      digExpSnap,
      digEntrySnap,
      iabCompSnap,
      fnSnap,
      achSnap,
      teachExpSnap,
      pubSnap,
      certSnap,
      extContribSnap,
      attendedCoursesSnap,
      serviceHistorySnap,
      photoSnap,
    ] = await Promise.all([
      qualQuery ? getDocs(qualQuery) : Promise.resolve(null),
      getDoc(doc(db, 'expertise', staffId)).catch(() => null),
      getDoc(doc(db, 'competencies', staffId)).catch(() => null),
      getDoc(doc(db, 'digital_expertise', staffId)).catch(() => null),
      digEntryQuery ? getDocs(digEntryQuery).catch(() => null) : Promise.resolve(null),
      getDoc(doc(db, 'iab_competencies', staffId)).catch(() => null),
      getDoc(doc(db, 'staff_functions', staffId)).catch(() => null),
      getDoc(doc(db, 'staff_achievements', staffId)).catch(() => null),
      getDoc(doc(db, 'teaching_experiences', staffId)).catch(() => null),
      pubQuery ? getDocs(pubQuery) : Promise.resolve(null),
      certQuery ? getDocs(certQuery).catch(() => null) : Promise.resolve(null),
      extContribQuery ? getDocs(extContribQuery).catch(() => null) : Promise.resolve(null),
      attendedCoursesQuery ? getDocs(attendedCoursesQuery).catch(() => null) : Promise.resolve(null),
      serviceHistoryQuery ? getDocs(serviceHistoryQuery).catch(() => null) : Promise.resolve(null),
      getDoc(doc(db, 'profile_photos', staffId)).catch(() => null),
    ]);

    const legacyDigitalExpertise =
      digExpSnap && digExpSnap.exists() ? (digExpSnap.data() as DigitalExpertiseRecord) : null;
    const staffDigitalEntries = digEntrySnap
      ? digEntrySnap.docs
          .map((d) => d.data() as DigitalExpertiseEntryRecord)
          .filter((r) => r.staffId === staffId)
      : [];

    const staffExternalContribs = extContribSnap
      ? sortExternalContributionsDesc(
          extContribSnap.docs
            .map((d) => d.data() as ExternalContributionRecord)
            .filter((ec) => ec.staffId === staffId && ec.status === 'active')
        )
      : [];

    const staffAttendedCourses = attendedCoursesSnap
      ? sortAttendedCoursesDesc(
          attendedCoursesSnap.docs
            .map((d) => d.data() as AttendedCourseRecord)
            .filter((ac) => ac.staffId === staffId && ac.status === 'active')
        )
      : [];

    const staffServiceHistory = serviceHistorySnap
      ? sortServiceHistoryDesc(
          serviceHistorySnap.docs
            .map((d) => d.data() as ServiceHistoryRecord)
            .filter((sh) => sh.staffId === staffId && sh.status === 'active')
        )
      : [];

    return {
      profile,
      pii,
      qualifications: qualSnap
        ? qualSnap.docs
            .map((d) => d.data() as Qualification)
            .filter((q) => q.staffId === staffId && q.status === 'active')
        : [],
      expertise: expSnap && expSnap.exists() ? (expSnap.data() as ExpertiseRecord) : null,
      competencies: compSnap && compSnap.exists() ? (compSnap.data() as CompetencyRecord) : null,
      digitalExpertise: mergeDigitalExpertiseForStaff(
        staffId,
        legacyDigitalExpertise,
        staffDigitalEntries
      ),
      iabCompetencies:
        iabCompSnap && iabCompSnap.exists() ? (iabCompSnap.data() as IabCompetencyRecord) : null,
      staffFunctions:
        fnSnap && fnSnap.exists()
          ? normalizeStaffFunctionsRecord(fnSnap.data() as StaffFunctionsRecord)
          : null,
      staffAchievements:
        achSnap && achSnap.exists() ? (achSnap.data() as StaffAchievementsRecord) : null,
      teachingExperience:
        teachExpSnap && teachExpSnap.exists()
          ? (teachExpSnap.data() as TeachingExperienceRecord)
          : null,
      publications: pubSnap
        ? pubSnap.docs
            .map((d) => d.data() as Publication)
            .filter((p) => p.staffId === staffId && p.status === 'active')
        : [],
      certificates: certSnap
        ? certSnap.docs
            .map((d) => d.data() as Certificate)
            .filter((c) => c.staffId === staffId && c.status === 'active')
        : [],
      externalContributions: staffExternalContribs,
      attendedCourses: staffAttendedCourses,
      serviceHistory: staffServiceHistory,
      photo: photoSnap && photoSnap.exists() ? (photoSnap.data() as ProfilePhoto) : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `staff_profiles/${staffId}`);
  }
}

async function syncProfileCompletionForStaff(
  staffId: string,
  overrides?: {
    qualificationsCount?: number;
    highestQualification?: string;
    teachingExperience?: TeachingExperienceRecord | null;
    staffAchievements?: StaffAchievementsRecord | null;
  }
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid || !staffId) return;
  try {
    const profileRef = doc(db, 'staff_profiles', staffId);
    const profileSnap = await getDoc(profileRef).catch(() => null);
    if (!profileSnap || !profileSnap.exists()) return;
    const profile = profileSnap.data() as StaffProfile;

    const [qualSnap, teachSnap, achSnap, expSnap] = await Promise.all([
      overrides?.qualificationsCount === undefined
        ? getDocs(query(collection(db, 'qualifications'), where('staffId', '==', staffId))).catch(() => null)
        : Promise.resolve(null),
      overrides?.teachingExperience === undefined
        ? getDoc(doc(db, 'teaching_experiences', staffId)).catch(() => null)
        : Promise.resolve(null),
      overrides?.staffAchievements === undefined
        ? getDoc(doc(db, 'staff_achievements', staffId)).catch(() => null)
        : Promise.resolve(null),
      getDoc(doc(db, 'expertise', staffId)).catch(() => null),
    ]);

    const qualificationsCount =
      overrides?.qualificationsCount !== undefined
        ? overrides.qualificationsCount
        : qualSnap
          ? qualSnap.docs.filter((d) => (d.data() as Qualification).status === 'active').length
          : 0;
    const teachingExperience =
      overrides?.teachingExperience !== undefined
        ? overrides.teachingExperience
        : teachSnap && teachSnap.exists()
          ? (teachSnap.data() as TeachingExperienceRecord)
          : null;
    const staffAchievements =
      overrides?.staffAchievements !== undefined
        ? overrides.staffAchievements
        : achSnap && achSnap.exists()
          ? (achSnap.data() as StaffAchievementsRecord)
          : null;
    const expertise = expSnap && expSnap.exists() ? (expSnap.data() as ExpertiseRecord) : null;

    const profileForCalc: Partial<StaffProfile> =
      overrides?.highestQualification !== undefined
        ? { ...profile, highestQualification: overrides.highestQualification }
        : profile;

    const { completionPercent, missingSections } = computeProfileCompletion({
      profile: profileForCalc,
      role: profile.role,
      qualificationsCount,
      expertise,
      teachingExperience,
      staffAchievements,
    });

    const updatePayload: Record<string, unknown> = {
      completionPercent: Math.max(0, Math.min(100, Math.round(Number(completionPercent) || 0))),
      missingSections: missingSections.map((s) => String(s).trim().slice(0, 160)).filter(Boolean).slice(0, 12),
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };
    if (overrides?.highestQualification !== undefined) {
      updatePayload.highestQualification = String(overrides.highestQualification || '').trim().slice(0, 80);
    }
    await updateDoc(profileRef, updatePayload).catch(() => {});
  } catch {
    // Non-fatal completion sync
  }
}

export async function saveBasicStaffProfile(params: {
  profile: Omit<StaffProfile, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>;
  pii: Omit<StaffPrivatePII, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>;
  expertise?: Partial<ExpertiseRecord> | null;
  competencies?: Partial<CompetencyRecord> | null;
  qualificationsCount: number;
  publicationsCount: number;
  certificatesCount: number;
}): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan profil.');
  }
  const staffId = params.profile.staffId;
  const [teachSnap, achSnap, expSnap, compSnap, existingUserSnap] = await Promise.all([
    getDoc(doc(db, 'teaching_experiences', staffId)).catch(() => null),
    getDoc(doc(db, 'staff_achievements', staffId)).catch(() => null),
    params.expertise ? Promise.resolve(null) : getDoc(doc(db, 'expertise', staffId)).catch(() => null),
    params.competencies ? Promise.resolve(null) : getDoc(doc(db, 'competencies', staffId)).catch(() => null),
    getDoc(doc(db, 'users', actorUid)).catch(() => null),
  ]);
  const teachingExperience =
    teachSnap && teachSnap.exists() ? (teachSnap.data() as TeachingExperienceRecord) : null;
  const staffAchievements =
    achSnap && achSnap.exists() ? (achSnap.data() as StaffAchievementsRecord) : null;
  const currentExpertise =
    params.expertise ?? (expSnap && expSnap.exists() ? (expSnap.data() as ExpertiseRecord) : null);
  const currentCompetencies =
    params.competencies ?? (compSnap && compSnap.exists() ? (compSnap.data() as CompetencyRecord) : null);
  const actorUserData =
    existingUserSnap && existingUserSnap.exists()
      ? (existingUserSnap.data() as Partial<UserAccount>)
      : null;
  const actorUserRole = actorUserData?.role;
  const isOwnStaffRecord = Boolean(actorUserData?.staffId && actorUserData.staffId === staffId);
  const ensureCreateUid = (rawUid?: string) => {
    const trimmed = String(rawUid || '').trim().slice(0, 128);
    if (trimmed) return trimmed;
    if (isOwnStaffRecord || !actorUserData?.isAdmin) return actorUid;
    return '';
  };

  const { completionPercent, missingSections } = computeProfileCompletion({
    profile: params.profile,
    pii: params.pii,
    role: params.profile.role || actorUserRole,
    qualificationsCount: params.qualificationsCount,
    expertise: currentExpertise,
    teachingExperience,
    staffAchievements,
    competencies: currentCompetencies,
    publicationsCount: params.publicationsCount,
    certificatesCount: params.certificatesCount,
  });

  const sanitizeStringList = (arr: string[] | undefined, maxItems: number) =>
    (arr || [])
      .map((s) => String(s).trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, maxItems);

  const safeCenterId = String(params.profile.centerId || '').slice(0, 64);
  const safeDepartmentId = String(params.profile.departmentId || '').slice(0, 64);
  const digitalCompNames = sanitizeStringList(
    (currentCompetencies?.items || []).map((i) => i.categoryName),
    60
  );
  const safeKeywords = sanitizeStringList(
    currentExpertise?.keywords || params.profile.expertiseKeywords,
    30
  );

  const summarizeFieldVal = (v: unknown) => {
    if (Array.isArray(v)) {
      const first = v[0];
      return {
        t: 'list',
        len: v.length,
        firstType: typeof first,
        firstLen: typeof first === 'string' ? first.length : null,
      };
    }
    if (typeof v === 'string') return { t: 's', len: v.length };
    if (typeof v === 'boolean' || typeof v === 'number') return { t: typeof v, val: v };
    return { t: v === null ? 'null' : typeof v };
  };

  const buildPermissionDiag = async (
    op: OperationType,
    targetRefPath: string,
    payload: Record<string, unknown>,
    expectedPayloadKeys: string[],
    expectedFullKeys: string[],
    existingData?: Record<string, unknown> | null,
    allowedExtraFullKeys: string[] = []
  ): Promise<string> => {
    const keys = Object.keys(payload);
    const missingKeys = expectedPayloadKeys.filter((k) => !keys.includes(k));
    const extraKeys = keys.filter((k) => !expectedPayloadKeys.includes(k));
    let userGate: Record<string, unknown> = { fetched: false };
    try {
      const uSnap = await getDocFromServer(doc(db, 'users', actorUid));
      if (uSnap.exists()) {
        const u = uSnap.data() as Record<string, unknown>;
        userGate = {
          uidOk: u.uid === actorUid,
          status: u.status ?? null,
          isAdmin: u.isAdmin ?? null,
          role: u.role ?? null,
          staffOk: u.staffId === staffId,
          uKeys: Object.keys(u).length,
        };
      } else {
        userGate = { exists: false };
      }
    } catch {
      userGate = { fetched: false };
    }

    const isProfileTarget = targetRefPath === `staff_profiles/${staffId}`;
    const isPiiTarget = targetRefPath === `staff_profiles/${staffId}/private/pii`;
    const targetRef = isPiiTarget
      ? doc(db, 'staff_profiles', staffId, 'private', 'pii')
      : doc(db, 'staff_profiles', staffId);

    const existingKeys = existingData ? Object.keys(existingData) : [];
    const allowedAllKeys = [...expectedFullKeys, ...allowedExtraFullKeys];
    const existingGate = existingData
      ? {
          uidOk: existingData.uid === actorUid,
          uidEmpty: existingData.uid === '',
          staffOk: existingData.staffId === staffId,
          hasCreatedAt: 'createdAt' in existingData,
          keyCount: existingKeys.length,
          missing: expectedFullKeys.filter((k) => k !== 'role' && k !== 'kupGrade' && !existingKeys.includes(k)),
          extra: existingKeys.filter((k) => !allowedAllKeys.includes(k)),
        }
      : null;

    let serverProbe: Record<string, unknown> | null = null;
    let serverDocData: Record<string, unknown> | null = existingData || null;
    let minProbe: string | null = null;
    let failedMerged: string[] = [];
    const failingFields: Record<string, string> = {};
    const failingFieldStats: Record<string, unknown> = {};

    const validateObj = (obj: Record<string, unknown>): string[] => {
      const fails: string[] = [];
      const idRegex = /^[a-zA-Z0-9_-]+$/;
      const checkStr = (name: string, min: number, max: number) => {
        const val = obj[name];
        const byteLen = typeof val === 'string' ? new TextEncoder().encode(val).length : -1;
        if (typeof val !== 'string' || val.length < min || byteLen > max) {
          fails.push(`${name}(${typeof val}:${typeof val === 'string' ? `${val.length}/${byteLen}` : String(val)})`);
        }
      };
      const checkList = (name: string, max: number) => {
        const val = obj[name];
        if (!Array.isArray(val) || val.length > max) {
          fails.push(`${name}(list:${Array.isArray(val) ? val.length : typeof val})`);
          return;
        }
        val.forEach((item, idx) => {
          const itemBytes = typeof item === 'string' ? new TextEncoder().encode(item).length : -1;
          if (typeof item !== 'string' || itemBytes > 160) {
            fails.push(`${name}[${idx}](${typeof item}:${typeof item === 'string' ? `${item.length}/${itemBytes}` : String(item)})`);
          }
        });
      };
      const checkNum = (name: string, min: number, max: number) => {
        const val = obj[name];
        if (typeof val !== 'number' || !Number.isFinite(val) || val < min || val > max) {
          fails.push(`${name}(num:${String(val)})`);
        }
      };
      const objKeys = Object.keys(obj);
      const missingReq = expectedFullKeys.filter((k) => k !== 'role' && k !== 'kupGrade' && !objKeys.includes(k));
      const extraReq = objKeys.filter((k) => !allowedAllKeys.includes(k));
      if (missingReq.length) fails.push(`missingReq(${missingReq.join(',')})`);
      if (extraReq.length) fails.push(`extraReq(${extraReq.join(',')})`);
      if (obj.staffId !== staffId || !idRegex.test(String(obj.staffId || ''))) fails.push(`staffId(${String(obj.staffId)})`);
      if (obj.updatedBy !== actorUid) fails.push(`updatedBy!=actor`);
      checkStr('staffId', 1, 128);
      checkStr('uid', 0, 128);
      checkStr('centerId', 0, 64);
      checkStr('departmentId', 0, 64);
      checkStr('createdBy', 1, 128);
      checkStr('updatedBy', 1, 128);

      if (isProfileTarget) {
        if (obj.id !== staffId || obj.id !== obj.staffId || !idRegex.test(String(obj.id || ''))) fails.push(`id(${String(obj.id)})`);
        if (typeof obj.isLecturer !== 'boolean') fails.push(`isLecturer(${typeof obj.isLecturer})`);
        if (typeof obj.hasPhoto !== 'boolean') fails.push(`hasPhoto(${typeof obj.hasPhoto})`);
        if (!['active', 'inactive', 'draft'].includes(String(obj.status))) fails.push(`status(${String(obj.status)})`);
        if ('role' in obj && !['', 'L0', 'L1', 'L2', 'L3', 'L4', 'L5'].includes(String(obj.role))) fails.push(`role(${String(obj.role)})`);
        checkStr('id', 1, 128);
        checkStr('fullName', 1, 160);
        checkStr('officialEmail', 3, 200);
        checkStr('position', 0, 120);
        checkStr('grade', 0, 40);
        if ('kupGrade' in obj) checkStr('kupGrade', 0, 40);
        checkStr('scheme', 0, 80);
        checkStr('centerName', 0, 160);
        checkStr('departmentName', 0, 160);
        checkStr('unit', 0, 120);
        checkStr('orgPosition', 0, 120);
        checkStr('headOfCenter', 0, 160);
        checkStr('headOfDepartment', 0, 160);
        checkStr('highestQualification', 0, 80);
        checkStr('primaryExpertise', 0, 160);
        checkStr('secondaryExpertise', 0, 160);
        checkStr('photoDisplayUrl', 0, 500);
        checkList('digitalCompetencies', 60);
        checkList('expertiseKeywords', 30);
        checkList('missingSections', 12);
        checkNum('completionPercent', 0, 100);
        checkNum('certificateCount', 0, 500);
        checkNum('publicationCount', 0, 500);
      } else if (isPiiTarget) {
        checkStr('phone', 0, 40);
        checkStr('gender', 0, 30);
        checkStr('icNumber', 0, 24);
        checkStr('altContact', 0, 160);
        checkStr('appointmentDate', 0, 32);
        checkStr('serviceStatus', 0, 60);
        checkNum('yearsOfService', 0, 80);
      }
      return fails;
    };

    if (isProfileTarget || isPiiTarget) {
      try {
        const sSnap = await getDocFromServer(targetRef);
        if (sSnap.exists()) {
          const sd = sSnap.data() as Record<string, unknown>;
          serverDocData = sd;
          const sKeys = Object.keys(sd);
          const createdAtObj = sd.createdAt as { toMillis?: unknown } | null | undefined;
          serverProbe = {
            exists: true,
            uidOk: sd.uid === actorUid,
            staffOk: sd.staffId === staffId,
            hasCreatedAt: 'createdAt' in sd,
            tsOk: Boolean(createdAtObj && typeof createdAtObj.toMillis === 'function'),
            keyCount: sKeys.length,
            missing: expectedFullKeys.filter((k) => k !== 'role' && k !== 'kupGrade' && !sKeys.includes(k)),
            extra: sKeys.filter((k) => !allowedAllKeys.includes(k)),
          };
        } else {
          serverProbe = { exists: false };
        }
      } catch (e: unknown) {
        serverProbe = { err: (e as { code?: string })?.code || 'fetch-err' };
      }

      if (op === OperationType.UPDATE) {
        failedMerged = serverDocData
          ? validateObj({ ...serverDocData, ...payload })
          : validateObj(payload);

        try {
          await updateDoc(targetRef, { updatedAt: serverTimestamp(), updatedBy: actorUid });
          minProbe = 'ok';
        } catch (e: unknown) {
          minProbe = (e as { code?: string })?.code || (e instanceof Error ? e.message.slice(0, 60) : 'err');
        }

        if (minProbe === 'ok') {
          for (const [k, v] of Object.entries(payload)) {
            if (k === 'updatedAt' || k === 'updatedBy') continue;
            try {
              await updateDoc(targetRef, {
                [k]: v,
                updatedAt: serverTimestamp(),
                updatedBy: actorUid,
              });
            } catch (e: unknown) {
              failingFields[k] = (e as { code?: string })?.code || 'err';
              failingFieldStats[k] = summarizeFieldVal(v);
            }
          }
        }
      }
    }

    const shortCode = (e: unknown): string => {
      const code = (e as { code?: string } | null)?.code;
      if (code === 'not-found') return 'nf';
      if (code === 'permission-denied') return 'pd';
      return code || 'err';
    };
    const probeRead = async (id: string): Promise<string> => {
      try {
        const snap = await getDocFromServer(doc(db, '_rules_health', id));
        return snap.exists() ? 'ok1' : 'ok';
      } catch (e: unknown) {
        return shortCode(e);
      }
    };
    const probeUpd = async (id: string, body: Record<string, unknown>): Promise<string> => {
      try {
        await updateDoc(doc(db, '_rules_health', id), body);
        return 'ok';
      } catch (e: unknown) {
        return shortCode(e);
      }
    };

    const [r1, r2, ru, rown, rvalid, uTs, uActive, uOwn, uSchema, uCreatedAt, uCreatedBy, uUserSelf, sp1, sp2, sp3, sp4, m1, m2, m3] = await Promise.all([
      probeRead('probe_20261202_r1'),
      probeRead('probe_v5'),
      probeRead('probe_20261202_u'),
      probeRead('probe_20261202_own'),
      probeRead('probe_20261202_valid'),
      probeUpd('probe_u_ts', { updatedAt: serverTimestamp() }),
      probeUpd('probe_u_admin_or_active', { updatedBy: actorUid }),
      probeUpd('probe_u_staff_own', { updatedBy: actorUid }),
      isProfileTarget && serverDocData
        ? probeUpd('probe_u_schema', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      serverDocData && 'createdAt' in serverDocData
        ? probeUpd('probe_u_created_at', { createdAt: serverDocData.createdAt })
        : Promise.resolve('skip'),
      serverDocData && typeof serverDocData.createdBy === 'string'
        ? probeUpd('probe_u_created_by', { createdBy: serverDocData.createdBy })
        : Promise.resolve('skip'),
      (async () => {
        try {
          await updateDoc(doc(db, 'users', actorUid), { updatedAt: serverTimestamp(), updatedBy: actorUid });
          return 'ok';
        } catch (e: unknown) {
          return shortCode(e);
        }
      })(),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_p1', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_p2', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_p3', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_p4', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_min1', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_min2', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_min3', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
    ]);

    const [c1, c2, c3, c4] = await Promise.all([
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_comb1', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_comb2', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_comb3', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
      isProfileTarget && serverDocData
        ? probeUpd('probe_sp_comb4', { ...serverDocData, updatedAt: serverTimestamp(), updatedBy: actorUid })
        : Promise.resolve('skip'),
    ]);

    return JSON.stringify({
      path: targetRefPath,
      op,
      minProbe,
      failingFields,
      failingFieldStats,
      failedMerged,
      missingKeys,
      extraKeys,
      emailVerified: Boolean(auth.currentUser?.emailVerified),
      userGate,
      existingGate,
      serverProbe,
      probes: `r=${r1}/${r2}/${ru}/${rown}/${rvalid} u=${uTs}/${uActive}/${uOwn}/${uSchema}/${uCreatedAt}/${uCreatedBy}/${uUserSelf} sp=${sp1}/${sp2}/${sp3}/${sp4} m=${m1}/${m2}/${m3} comb=${c1}/${c2}/${c3}/${c4}`,
    });
  };

  const expectedProfileFullKeys = [
    'id', 'staffId', 'uid', 'role', 'fullName', 'officialEmail', 'position', 'grade', 'kupGrade', 'scheme',
    'isLecturer', 'centerId', 'centerName', 'departmentId', 'departmentName',
    'unit', 'orgPosition', 'headOfCenter', 'headOfDepartment',
    'highestQualification', 'primaryExpertise', 'secondaryExpertise',
    'digitalCompetencies', 'expertiseKeywords', 'completionPercent', 'missingSections',
    'hasPhoto', 'photoDisplayUrl', 'certificateCount', 'publicationCount',
    'status', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
  ];

  // 1. staff_profiles/{staffId} (Profil Asas sahaja)
  const profilePath = `staff_profiles/${staffId}`;
  let profileOp: OperationType = OperationType.GET;
  let profileWritePayload: Record<string, unknown> = {};
  let existingProfileData: Record<string, unknown> | null = null;
  try {
    const profileRef = doc(db, 'staff_profiles', staffId);
    const existingProfile = await getDocFromServer(profileRef).catch(() => getDoc(profileRef));
    const validRoles: UserRole[] = ['L0', 'L1', 'L2', 'L3', 'L4', 'L5'];
    const basicUpdateFields: Record<string, unknown> = {
      fullName: String(params.profile.fullName || '').trim().slice(0, 160),
      officialEmail: String(params.profile.officialEmail || '').trim().toLowerCase().slice(0, 200),
      position: String(params.profile.position || '').trim().slice(0, 120),
      grade: String(params.profile.grade || '').trim().slice(0, 40),
      kupGrade: String(params.profile.kupGrade || 'TIDAK BERKENAAN').trim().slice(0, 40),
      scheme: String(params.profile.scheme || '').trim().slice(0, 80),
      isLecturer: Boolean(params.profile.isLecturer),
      centerId: safeCenterId,
      centerName: String(params.profile.centerName || '').trim().slice(0, 160),
      departmentId: safeDepartmentId,
      departmentName: String(params.profile.departmentName || '').trim().slice(0, 160),
      unit: String(params.profile.unit || '').trim().slice(0, 120),
      orgPosition: String(params.profile.orgPosition || '').trim().slice(0, 120),
      headOfCenter: String(params.profile.headOfCenter || '').trim().slice(0, 160),
      headOfDepartment: String(params.profile.headOfDepartment || '').trim().slice(0, 160),
      highestQualification: String(params.profile.highestQualification || '').trim().slice(0, 80),
      completionPercent: Math.max(0, Math.min(100, Math.round(Number(completionPercent) || 0))),
      missingSections: sanitizeStringList(missingSections, 12),
      hasPhoto: Boolean(params.profile.hasPhoto),
      photoDisplayUrl: String(params.profile.photoDisplayUrl || '').slice(0, 500),
      certificateCount: Math.max(
        0,
        Math.min(500, Math.round(Number(params.profile.certificateCount) || 0))
      ),
      publicationCount: Math.max(
        0,
        Math.min(500, Math.round(Number(params.profile.publicationCount) || 0))
      ),
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };

    if (existingProfile.exists()) {
      profileOp = OperationType.UPDATE;
      existingProfileData = existingProfile.data() as Record<string, unknown>;
      const existingUid = typeof existingProfileData.uid === 'string' ? existingProfileData.uid : '';
      const isOwnerSaving = isOwnStaffRecord || (Boolean(params.profile.uid) && params.profile.uid === actorUid);
      const shouldClaimUid =
        existingUid === '' || !('uid' in existingProfileData) || (isOwnerSaving && existingUid !== actorUid);
      const claimedUid = String(params.profile.uid || actorUid).slice(0, 128);
      const healMissing: Record<string, unknown> = {};
      if (!('primaryExpertise' in existingProfileData)) {
        healMissing.primaryExpertise = String(
          currentExpertise?.primaryExpertise || params.profile.primaryExpertise || ''
        )
          .trim()
          .slice(0, 160);
      }
      if (!('secondaryExpertise' in existingProfileData)) {
        healMissing.secondaryExpertise = String(
          currentExpertise?.secondaryExpertise || params.profile.secondaryExpertise || ''
        )
          .trim()
          .slice(0, 160);
      }
      if (!('digitalCompetencies' in existingProfileData)) {
        healMissing.digitalCompetencies = digitalCompNames;
      }
      if (!('expertiseKeywords' in existingProfileData)) {
        healMissing.expertiseKeywords = safeKeywords;
      }
      const exProfileCreatedAt = existingProfileData.createdAt as { toDate?: unknown } | undefined;
      if (!exProfileCreatedAt || typeof exProfileCreatedAt.toDate !== 'function') {
        healMissing.createdAt = serverTimestamp();
      }
      if (typeof existingProfileData.createdBy !== 'string' || !existingProfileData.createdBy.trim()) {
        healMissing.createdBy = existingUid || actorUid;
      }
      const adminOnlyOverrides: Record<string, unknown> = {};
      if (actorUserData?.isAdmin) {
        adminOnlyOverrides.status =
          params.profile.status === 'inactive' || params.profile.status === 'draft'
            ? params.profile.status
            : ('active' as const);
        if (params.profile.role && validRoles.includes(params.profile.role)) {
          adminOnlyOverrides.role = params.profile.role;
        }
      }
      profileWritePayload = {
        ...healMissing,
        ...(shouldClaimUid ? { uid: claimedUid } : {}),
        ...basicUpdateFields,
        ...adminOnlyOverrides,
      };
      await updateDoc(profileRef, profileWritePayload);
    } else {
      profileOp = OperationType.CREATE;
      const createRole =
        params.profile.role && validRoles.includes(params.profile.role)
          ? params.profile.role
          : actorUserRole && validRoles.includes(actorUserRole)
          ? actorUserRole
          : 'L5';
      profileWritePayload = {
        id: staffId,
        staffId,
        uid: isOwnStaffRecord ? actorUid : ensureCreateUid(params.profile.uid),
        role: createRole,
        ...basicUpdateFields,
        primaryExpertise: String(currentExpertise?.primaryExpertise || params.profile.primaryExpertise || '').trim().slice(0, 160),
        secondaryExpertise: String(currentExpertise?.secondaryExpertise || params.profile.secondaryExpertise || '').trim().slice(0, 160),
        digitalCompetencies: digitalCompNames,
        expertiseKeywords: safeKeywords,
        status:
          params.profile.status === 'inactive' || params.profile.status === 'draft'
            ? params.profile.status
            : ('active' as const),
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      };
      await setDoc(profileRef, profileWritePayload);
    }
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      const diag = await buildPermissionDiag(
        profileOp,
        profilePath,
        profileWritePayload,
        profileOp === OperationType.CREATE ? expectedProfileFullKeys : Object.keys(profileWritePayload),
        expectedProfileFullKeys,
        existingProfileData,
        ['role', 'kupGrade']
      );
      handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), profileOp, profilePath);
    }
    handleFirestoreError(err, profileOp, profilePath);
  }

  // 2. staff_profiles/{staffId}/private/pii (Maklumat PII Terhad sahaja)
  const expectedPiiFullKeys = [
    'staffId', 'uid', 'centerId', 'departmentId', 'phone', 'gender', 'icNumber',
    'altContact', 'appointmentDate', 'serviceStatus', 'yearsOfService',
    'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
  ];
  const piiPath = `staff_profiles/${staffId}/private/pii`;
  let piiOp: OperationType = OperationType.GET;
  let piiWritePayload: Record<string, unknown> = {};
  let existingPiiData: Record<string, unknown> | null = null;
  try {
    const piiRef = doc(db, 'staff_profiles', staffId, 'private', 'pii');
    const existingPii = await getDocFromServer(piiRef).catch(() => getDoc(piiRef));
    const piiMutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      phone: String(params.pii.phone || '').trim().slice(0, 40),
      gender: String(params.pii.gender || '').trim().slice(0, 30),
      icNumber: String(params.pii.icNumber || '').trim().slice(0, 24),
      altContact: String(params.pii.altContact || '').trim().slice(0, 160),
      appointmentDate: String(params.pii.appointmentDate || '').trim().slice(0, 32),
      serviceStatus: String(params.pii.serviceStatus || '').trim().slice(0, 60),
      yearsOfService: String(params.pii.appointmentDate || '').trim()
        ? computeYearsOfService(params.pii.appointmentDate)
        : Math.max(0, Math.min(80, Math.round(Number(params.pii.yearsOfService) || 0))),
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };

    if (existingPii.exists()) {
      piiOp = OperationType.UPDATE;
      existingPiiData = existingPii.data() as Record<string, unknown>;
      const existingUid = typeof existingPiiData.uid === 'string' ? existingPiiData.uid : '';
      const isOwnerSaving = isOwnStaffRecord || (Boolean(params.pii.uid) && params.pii.uid === actorUid);
      const shouldClaimUid =
        existingUid === '' || !('uid' in existingPiiData) || (isOwnerSaving && existingUid !== actorUid);
      const exPiiCreatedAt = existingPiiData.createdAt as { toDate?: unknown } | undefined;
      const healPiiMeta: Record<string, unknown> = {};
      if (!exPiiCreatedAt || typeof exPiiCreatedAt.toDate !== 'function') {
        healPiiMeta.createdAt = serverTimestamp();
      }
      if (typeof existingPiiData.createdBy !== 'string' || !existingPiiData.createdBy.trim()) {
        healPiiMeta.createdBy = existingUid || actorUid;
      }
      piiWritePayload = {
        ...healPiiMeta,
        ...(shouldClaimUid ? { uid: String(params.pii.uid || actorUid).slice(0, 128) } : {}),
        ...piiMutableFields,
      };
      await updateDoc(piiRef, piiWritePayload);
    } else {
      piiOp = OperationType.CREATE;
      piiWritePayload = {
        staffId,
        uid: isOwnStaffRecord ? actorUid : ensureCreateUid(params.pii.uid),
        ...piiMutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      };
      await setDoc(piiRef, piiWritePayload);
    }
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      const diag = await buildPermissionDiag(
        piiOp,
        piiPath,
        piiWritePayload,
        piiOp === OperationType.CREATE ? expectedPiiFullKeys : Object.keys(piiWritePayload),
        expectedPiiFullKeys,
        existingPiiData
      );
      handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), piiOp, piiPath);
    }
    handleFirestoreError(err, piiOp, piiPath);
  }

  // 3. Penyelarasan sampingan (non-blocking / best-effort sahaja, tidak menyekat simpanan profil asas)
  const syncedFullName = String(params.profile.fullName || '').trim().slice(0, 160);
  const targetUserUid = String(
    (existingProfileData?.uid as string) || params.profile.uid || (isOwnStaffRecord ? actorUid : '')
  ).trim();
  if (syncedFullName && targetUserUid && (targetUserUid === actorUid || actorUserData?.isAdmin)) {
    try {
      const targetUserRef = doc(db, 'users', targetUserUid);
      const targetUserSnap = await getDoc(targetUserRef);
      if (targetUserSnap.exists() && targetUserSnap.data().displayName !== syncedFullName) {
        await updateDoc(targetUserRef, {
          displayName: syncedFullName,
          updatedAt: serverTimestamp(),
          updatedBy: actorUid,
        });
      }
    } catch {
      // Non-fatal user displayName sync
    }
  }

  const orgScopeChanged =
    !existingProfileData ||
    existingProfileData.centerId !== safeCenterId ||
    existingProfileData.departmentId !== safeDepartmentId;

  if (orgScopeChanged && (isOwnStaffRecord || actorUserData?.isAdmin)) {
    const singletonCollections = [
      'expertise',
      'competencies',
      'digital_expertise',
      'iab_competencies',
      'staff_functions',
      'staff_achievements',
      'teaching_experiences',
      'profile_photos',
    ] as const;
    await Promise.allSettled(
      singletonCollections.map(async (colName) => {
        const ref = doc(db, colName, staffId);
        const snap = await getDoc(ref);
        if (!snap.exists()) return;
        const data = snap.data() as { centerId?: string; departmentId?: string };
        if (data.centerId !== safeCenterId || data.departmentId !== safeDepartmentId) {
          await updateDoc(ref, {
            centerId: safeCenterId,
            departmentId: safeDepartmentId,
            updatedAt: serverTimestamp(),
            updatedBy: actorUid,
          });
        }
      })
    );

    const multiCollections = [
      'qualifications',
      'publications',
      'certificates',
      'digital_expertise_entries',
    ] as const;
    await Promise.allSettled(
      multiCollections.map(async (colName) => {
        const qSnap = await getDocs(query(collection(db, colName), where('staffId', '==', staffId)));
        await Promise.allSettled(
          qSnap.docs.map(async (d) => {
            const data = d.data() as { centerId?: string; departmentId?: string };
            if (data.centerId !== safeCenterId || data.departmentId !== safeDepartmentId) {
              await updateDoc(d.ref, {
                centerId: safeCenterId,
                departmentId: safeDepartmentId,
                updatedAt: serverTimestamp(),
                updatedBy: actorUid,
              });
            }
          })
        );
      })
    );
  }

  await logAudit({
    actionType: 'UPDATE_STAFF_PROFILE',
    targetType: 'staff_profiles',
    targetId: staffId,
    staffId,
    outcome: 'success',
    details: `Mengemas kini profil asas pegawai (${completionPercent}% lengkap)`,
  }).catch(() => {});
}

export function sanitizeCompetencyItems(items: CompetencyItem[]): CompetencyItem[] {
  return (items || [])
    .slice(0, 60)
    .map((item) => {
      const skillType = item.skillType === 'aplikasi' ? ('aplikasi' as const) : ('pengetahuan' as const);
      const hasCert = Boolean(item.hasCertificate);
      const hasValidity = skillType === 'aplikasi' && hasCert && Boolean(item.hasValidityPeriod);
      return {
        categoryId: String(item.categoryId || '').trim().slice(0, 80) || makeRecordId('CMP'),
        categoryName: String(item.categoryName || '').trim().slice(0, 160),
        skillType,
        level: String(item.level || '').trim().slice(0, 80) || 'Pertengahan',
        years: Math.max(0, Math.min(60, Math.round(Number(item.years) || 0))),
        notes: String(item.notes || '').trim().slice(0, 300),
        hasCertificate: hasCert,
        certificateId: String(item.certificateId || '').slice(0, 128),
        certificateTitle: String(item.certificateTitle || '').trim().slice(0, 200),
        certificateDriveFileId: String(item.certificateDriveFileId || '').slice(0, 200),
        hasValidityPeriod: hasValidity,
        certificateStartDate: hasValidity ? String(item.certificateStartDate || '').trim().slice(0, 32) : '',
        certificateEndDate: hasValidity ? String(item.certificateEndDate || '').trim().slice(0, 32) : '',
        certificateValidityDuration: hasValidity
          ? String(item.certificateValidityDuration || '').trim().slice(0, 120)
          : skillType === 'aplikasi'
          ? 'TIDAK BERKENAAN'
          : '',
        ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
      };
    })
    .filter((i) => i.categoryName.length > 0);
}

function toIsoTimestamp(value: unknown): string {
  const dt = parseTimestampToDate(value);
  return dt ? dt.toISOString() : '';
}

function freezeSubItemTimestamps<T extends { updatedAt?: string }>(
  nextItems: T[],
  existingItems: unknown,
  prevDocIso: string,
  nowIso: string,
  getKey: (item: T) => string,
  getExistingKey?: (raw: Record<string, unknown>) => string
): T[] {
  const existingByKey = new Map<string, string>();
  if (Array.isArray(existingItems)) {
    for (const raw of existingItems) {
      if (!raw || typeof raw !== 'object') continue;
      const rec = raw as Record<string, unknown>;
      const key = getExistingKey
        ? getExistingKey(rec)
        : typeof rec.id === 'string'
        ? rec.id
        : '';
      if (!key) continue;
      const existingItemIso =
        typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
          ? rec.updatedAt.trim()
          : prevDocIso;
      if (existingItemIso) {
        existingByKey.set(key, existingItemIso);
      }
    }
  }
  return nextItems.map((item) => {
    if (item.updatedAt && item.updatedAt.trim()) return item;
    const key = getKey(item);
    const frozen = (key && existingByKey.get(key)) || nowIso;
    return { ...item, updatedAt: clipUtf8(frozen, 48) };
  });
}

export async function saveStaffCompetencies(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  items: CompetencyItem[];
  completion?: { completionPercent: number; missingSections: string[] };
}): Promise<CompetencyItem[]> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan kompetensi.');
  }
  const staffId = params.staffId;
  const compPath = `competencies/${staffId}`;
  const safeItems = sanitizeCompetencyItems(params.items);
  const safeCenterId = String(params.centerId || '').slice(0, 64);
  const safeDepartmentId = String(params.departmentId || '').slice(0, 64);

  let compOp: OperationType = OperationType.WRITE;
  try {
    const compRef = doc(db, 'competencies', staffId);
    const existingComp = await getDocFromServer(compRef).catch(() => getDoc(compRef));
    const existingData = existingComp.exists()
      ? (existingComp.data() as Record<string, unknown>)
      : null;
    const prevDocIso = existingData
      ? toIsoTimestamp(existingData.updatedAt ?? existingData.createdAt)
      : '';
    const nowIso = new Date().toISOString();
    const frozenItems = freezeSubItemTimestamps(
      safeItems,
      existingData?.items,
      prevDocIso,
      nowIso,
      (item) => `${item.skillType}:${item.categoryId || item.categoryName}`,
      (raw) => {
        const st = raw.skillType === 'aplikasi' ? 'aplikasi' : 'pengetahuan';
        const cid = typeof raw.categoryId === 'string' ? raw.categoryId.trim() : '';
        const cname = typeof raw.categoryName === 'string' ? raw.categoryName.trim() : '';
        return `${st}:${cid || cname}`;
      }
    );

    const compMutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      items: frozenItems,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };
    if (existingComp.exists() && existingData) {
      compOp = OperationType.UPDATE;
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingData.uid === '' || (isOwnerSaving && existingData.uid !== actorUid));
      await updateDoc(
        compRef,
        isClaimingUid ? { uid: String(params.uid).slice(0, 128), ...compMutableFields } : compMutableFields
      );
    } else {
      compOp = OperationType.CREATE;
      await setDoc(compRef, {
        id: staffId,
        staffId,
        uid: String(params.uid || actorUid).slice(0, 128) || actorUid,
        ...compMutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      });
    }

    // Best-effort sync of digitalCompetencies summary field if profile doc exists
    const profileRef = doc(db, 'staff_profiles', staffId);
    const profileSnap = await getDoc(profileRef).catch(() => null);
    if (profileSnap && profileSnap.exists()) {
      const compNames = Array.from(new Set(frozenItems.map((i) => i.categoryName))).slice(0, 60);
      await updateDoc(profileRef, {
        digitalCompetencies: compNames,
        updatedAt: serverTimestamp(),
        updatedBy: actorUid,
      }).catch(() => {});
    }

    await logAudit({
      actionType: 'UPDATE_STAFF_COMPETENCIES',
      targetType: 'competencies',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini ${frozenItems.length} rekod kompetensi digital dan AI.`,
    });

    return frozenItems;
  } catch (err) {
    handleFirestoreError(err, compOp, compPath);
  }
}

export function sanitizeDigitalEvidenceItems(evidences: DigitalEvidenceItem[]): DigitalEvidenceItem[] {
  const validCodes = new Set(DIGITAL_EVIDENCE_TYPES.map((t) => t.code));
  const codeToLabel = new Map(DIGITAL_EVIDENCE_TYPES.map((t) => [t.code, t.label]));
  return (evidences || [])
    .slice(0, 20)
    .map((ev) => {
      const code = validCodes.has(ev.evidenceTypeCode) ? ev.evidenceTypeCode : 'B11';
      const label =
        clipUtf8(ev.evidenceTypeLabel || codeToLabel.get(code) || 'B11 – Lain-lain dokumen sokongan', 160) ||
        'B11 – Lain-lain dokumen sokongan';
      return {
        id: clipUtf8(ev.id, 64) || makeRecordId('DIGEV'),
        evidenceTypeCode: code,
        evidenceTypeLabel: label,
        url: clipUtf8(ev.url, 2000),
        driveFileId: clipUtf8(ev.driveFileId, 200),
        fileName: clipUtf8(ev.fileName, 255),
        mimeType: clipUtf8(ev.mimeType, 120),
        fileSize: Math.max(0, Math.min(52428800, Math.round(Number(ev.fileSize) || 0))),
        certificateId: clipUtf8(ev.certificateId, 64),
      };
    })
    .filter((ev) => ev.url.length > 0 || ev.driveFileId.length > 0);
}

export function sanitizeDigitalExpertiseEntries(
  entries: DigitalExpertiseEntry[]
): DigitalExpertiseEntry[] {
  return (entries || [])
    .slice(0, 50)
    .map((entry) => ({
      id: clipUtf8(entry.id, 64) || makeRecordId('DIGEXP'),
      categoryCode: clipUtf8(entry.categoryCode, 16),
      categoryName: clipUtf8(entry.categoryName, 160),
      domainCode: clipUtf8(entry.domainCode, 24),
      domainName: clipUtf8(entry.domainName, 160),
      subExpertise: clipUtf8(entry.subExpertise, 240),
      isCustomSubExpertise: Boolean(entry.isCustomSubExpertise),
      customProposalId: clipUtf8(entry.customProposalId, 64),
      details: clipUtf8(entry.details, 3000),
      evidences: sanitizeDigitalEvidenceItems(entry.evidences || []),
      ...(entry.updatedAt ? { updatedAt: clipUtf8(entry.updatedAt, 48) } : {}),
    }))
    .filter(
      (entry) =>
        entry.categoryCode.length >= 2 &&
        entry.categoryName.length > 0 &&
        entry.domainCode.length >= 4 &&
        entry.domainName.length > 0 &&
        entry.subExpertise.length > 0 &&
        entry.details.length > 0
    );
}

export async function saveDigitalExpertise(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  entries: DigitalExpertiseEntry[];
}): Promise<DigitalExpertiseEntry[]> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan kepakaran.');
  }
  const staffId = params.staffId;
  const path = `digital_expertise/${staffId}`;
  const safeEntries = sanitizeDigitalExpertiseEntries(params.entries);
  const safeCenterId = clipUtf8(params.centerId, 64);
  const safeDepartmentId = clipUtf8(params.departmentId, 64);

  let op: OperationType = OperationType.WRITE;
  let existingDataForDiag: Record<string, unknown> | null = null;
  let writePayloadForDiag: Record<string, unknown> = {};
  try {
    const ref = doc(db, 'digital_expertise', staffId);
    const existing = await getDocFromServer(ref).catch(() => getDoc(ref));
    const existingData = existing.exists()
      ? (existing.data() as Record<string, unknown>)
      : null;
    const prevDocIso = existingData
      ? toIsoTimestamp(existingData.updatedAt ?? existingData.createdAt)
      : '';
    const nowIso = new Date().toISOString();
    const frozenEntries = freezeSubItemTimestamps(
      safeEntries,
      existingData?.entries,
      prevDocIso,
      nowIso,
      (e) => e.id
    );
    const mutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      entries: frozenEntries,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };

    if (existing.exists() && existingData) {
      op = OperationType.UPDATE;
      existingDataForDiag = existingData;
      const existingUid = typeof existingData.uid === 'string' ? existingData.uid : '';
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingUid === '' || (isOwnerSaving && existingUid !== actorUid));
      writePayloadForDiag = isClaimingUid
        ? { uid: clipUtf8(params.uid, 128), ...mutableFields }
        : mutableFields;
      await updateDoc(ref, writePayloadForDiag);
    } else {
      op = OperationType.CREATE;
      writePayloadForDiag = {
        id: staffId,
        staffId,
        uid: clipUtf8(params.uid || actorUid, 128) || actorUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      };
      await setDoc(ref, writePayloadForDiag);
    }

    await logAudit({
      actionType: 'UPDATE_DIGITAL_EXPERTISE',
      targetType: 'digital_expertise',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini ${frozenEntries.length} rekod Kepakaran Utama Digital dan AI.`,
    });

    return frozenEntries;
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      try {
        const ref = doc(db, 'digital_expertise', staffId);
        const [uSnap, dSnap] = await Promise.all([
          getDoc(doc(db, 'users', actorUid)).catch(() => null),
          existingDataForDiag ? Promise.resolve(null) : getDoc(ref).catch(() => null),
        ]);
        const uData = uSnap && uSnap.exists() ? (uSnap.data() as Record<string, unknown>) : null;
        const sData =
          existingDataForDiag || (dSnap && dSnap.exists() ? (dSnap.data() as Record<string, unknown>) : null);

        let minUpdateProbe: string | null = null;
        const failingFields: Record<string, string> = {};
        if (op === OperationType.UPDATE) {
          try {
            await updateDoc(ref, { updatedAt: serverTimestamp(), updatedBy: actorUid });
            minUpdateProbe = 'ok';
          } catch (e: unknown) {
            minUpdateProbe = e instanceof Error ? e.message : String(e);
          }
          if (minUpdateProbe === 'ok') {
            for (const [k, v] of Object.entries(writePayloadForDiag)) {
              if (k === 'updatedAt' || k === 'updatedBy') continue;
              try {
                await updateDoc(ref, {
                  [k]: v,
                  updatedAt: serverTimestamp(),
                  updatedBy: actorUid,
                });
              } catch (e: unknown) {
                failingFields[k] = e instanceof Error ? e.message : String(e);
              }
            }
          }
        }

        const summarizeEntry = (e: DigitalExpertiseEntry | undefined) => {
          if (!e) return null;
          const evs = Array.isArray(e.evidences) ? e.evidences : [];
          const summarizeEv = (ev: DigitalEvidenceItem | undefined) =>
            ev
              ? {
                  keys: Object.keys(ev),
                  idLen: typeof ev.id === 'string' ? ev.id.length : typeof ev.id,
                  code: ev.evidenceTypeCode,
                  labelLen: typeof ev.evidenceTypeLabel === 'string' ? ev.evidenceTypeLabel.length : typeof ev.evidenceTypeLabel,
                  urlLen: typeof ev.url === 'string' ? ev.url.length : typeof ev.url,
                  driveIdLen: typeof ev.driveFileId === 'string' ? ev.driveFileId.length : typeof ev.driveFileId,
                  fileNameLen: typeof ev.fileName === 'string' ? ev.fileName.length : typeof ev.fileName,
                  mimeLen: typeof ev.mimeType === 'string' ? ev.mimeType.length : typeof ev.mimeType,
                  fileSizeType: typeof ev.fileSize,
                  fileSizeInt: Number.isInteger(ev.fileSize),
                  fileSizeVal: ev.fileSize,
                  certIdLen: typeof ev.certificateId === 'string' ? ev.certificateId.length : typeof ev.certificateId,
                }
              : null;
          return {
            keys: Object.keys(e),
            idLen: typeof e.id === 'string' ? e.id.length : typeof e.id,
            catCodeLen: typeof e.categoryCode === 'string' ? e.categoryCode.length : typeof e.categoryCode,
            catNameLen: typeof e.categoryName === 'string' ? e.categoryName.length : typeof e.categoryName,
            domCodeLen: typeof e.domainCode === 'string' ? e.domainCode.length : typeof e.domainCode,
            domNameLen: typeof e.domainName === 'string' ? e.domainName.length : typeof e.domainName,
            subLen: typeof e.subExpertise === 'string' ? e.subExpertise.length : typeof e.subExpertise,
            isCustomType: typeof e.isCustomSubExpertise,
            propIdLen: typeof e.customProposalId === 'string' ? e.customProposalId.length : typeof e.customProposalId,
            detailsLen: typeof e.details === 'string' ? e.details.length : typeof e.details,
            evCount: evs.length,
            ev0: summarizeEv(evs[0]),
            evLast: evs.length > 1 ? summarizeEv(evs[evs.length - 1]) : null,
          };
        };

        const expectedKeys = [
          'id', 'staffId', 'uid', 'centerId', 'departmentId', 'entries',
          'status', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
        ];
        const sKeys = sData ? Object.keys(sData) : [];
        const diag = JSON.stringify({
          op,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
          paramsUidMatchesActor: params.uid === actorUid,
          entriesCount: safeEntries.length,
          firstEntryEvCount: safeEntries[0]?.evidences?.length ?? 0,
          entry0Summary: summarizeEntry(safeEntries[0]),
          entryLastSummary:
            safeEntries.length > 1 ? summarizeEntry(safeEntries[safeEntries.length - 1]) : null,
          userGate: uData
            ? {
                status: uData.status,
                role: uData.role,
                isAdmin: uData.isAdmin,
                staffIdMatches: uData.staffId === staffId,
              }
            : { fetched: false },
          existingGate: sData
            ? {
                uidMatchesActor: sData.uid === actorUid,
                uidIsEmpty: sData.uid === '',
                idMatchesStaffId: sData.id === staffId,
                staffIdMatches: sData.staffId === staffId,
                hasCreatedAt: 'createdAt' in sData,
                createdByLen: typeof sData.createdBy === 'string' ? sData.createdBy.length : null,
                missingKeys: expectedKeys.filter((k) => !sKeys.includes(k)),
                extraKeys: sKeys.filter((k) => !expectedKeys.includes(k)),
                entriesCount: Array.isArray(sData.entries) ? sData.entries.length : null,
                centerIdLen: typeof sData.centerId === 'string' ? sData.centerId.length : typeof sData.centerId,
                departmentIdLen: typeof sData.departmentId === 'string' ? sData.departmentId.length : typeof sData.departmentId,
              }
            : null,
          minUpdateProbe,
          failingFields,
        });
        handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), op, path);
      } catch (diagThrow) {
        if (diagThrow !== err) throw diagThrow;
      }
    }
    handleFirestoreError(err, op, path);
  }
}

export async function saveSingleDigitalExpertiseEntry(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  entry: DigitalExpertiseEntry;
}): Promise<DigitalExpertiseEntry> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan kepakaran.');
  }
  const staffId = clipUtf8(params.staffId, 128);
  const safeEntry = sanitizeDigitalExpertiseEntries([params.entry])[0];
  if (!safeEntry) {
    throw new Error('Maklumat Kepakaran Utama Digital dan AI tidak lengkap atau tidak sah.');
  }

  const safeCenterId = clipUtf8(params.centerId, 64);
  const safeDepartmentId = clipUtf8(params.departmentId, 64);
  const safeUid = clipUtf8(params.uid || actorUid, 128) || actorUid;
  const path = `digital_expertise_entries/${safeEntry.id}`;
  let op: OperationType = OperationType.WRITE;

  try {
    const existingSnap = await getDocs(
      query(collection(db, 'digital_expertise_entries'), where('staffId', '==', staffId))
    ).catch(() => null);
    const existingDoc = existingSnap?.docs.find((d) => d.id === safeEntry.id) || null;
    const ref = doc(db, 'digital_expertise_entries', safeEntry.id);

    if (existingDoc) {
      op = OperationType.UPDATE;
      const existingData = existingDoc.data() as Record<string, unknown>;
      const existingUid = typeof existingData.uid === 'string' ? existingData.uid : '';
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingUid === '' || (isOwnerSaving && existingUid !== actorUid));
      await updateDoc(ref, {
        ...(isClaimingUid ? { uid: safeUid } : {}),
        centerId: safeCenterId,
        departmentId: safeDepartmentId,
        categoryCode: safeEntry.categoryCode,
        categoryName: safeEntry.categoryName,
        domainCode: safeEntry.domainCode,
        domainName: safeEntry.domainName,
        subExpertise: safeEntry.subExpertise,
        isCustomSubExpertise: Boolean(safeEntry.isCustomSubExpertise),
        customProposalId: safeEntry.customProposalId || '',
        details: safeEntry.details,
        evidences: safeEntry.evidences,
        status: 'active',
        updatedAt: serverTimestamp(),
        updatedBy: actorUid,
      });
    } else {
      op = OperationType.CREATE;
      await setDoc(ref, {
        ...safeEntry,
        staffId,
        uid: safeUid,
        centerId: safeCenterId,
        departmentId: safeDepartmentId,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: actorUid,
        updatedBy: actorUid,
      });
    }

    await logAudit({
      actionType: op === OperationType.CREATE ? 'CREATE_DIGITAL_EXPERTISE' : 'UPDATE_DIGITAL_EXPERTISE',
      targetType: 'digital_expertise_entries',
      targetId: safeEntry.id,
      staffId,
      outcome: 'success',
      details: `Menyimpan rekod Kepakaran Utama Digital dan AI (${safeEntry.domainCode}: ${safeEntry.subExpertise}).`,
    });

    return {
      ...safeEntry,
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, op, path);
  }
}

export async function deleteSingleDigitalExpertiseEntry(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  entry: DigitalExpertiseEntry;
}): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum memadam rekod.');
  }
  const staffId = clipUtf8(params.staffId, 128);
  const entryId = clipUtf8(params.entry.id, 128);
  const path = `digital_expertise_entries/${entryId}`;

  try {
    const [existingEntriesSnap, legacySnap] = await Promise.all([
      getDocs(query(collection(db, 'digital_expertise_entries'), where('staffId', '==', staffId))).catch(
        () => null
      ),
      getDoc(doc(db, 'digital_expertise', staffId)).catch(() => null),
    ]);

    const existsInNewCollection = Boolean(existingEntriesSnap?.docs.some((d) => d.id === entryId));
    const legacyData =
      legacySnap && legacySnap.exists() ? (legacySnap.data() as DigitalExpertiseRecord) : null;
    const existsInLegacy = Boolean(legacyData?.entries?.some((e) => e.id === entryId));

    if (existsInLegacy) {
      let cleanedLegacy = false;
      try {
        const remainingLegacy = (legacyData?.entries || []).filter((e) => e.id !== entryId);
        const prevLegacyIso = toIsoTimestamp(legacyData?.updatedAt ?? legacyData?.createdAt);
        const frozenRemaining = freezeSubItemTimestamps(
          sanitizeDigitalExpertiseEntries(remainingLegacy),
          legacyData?.entries,
          prevLegacyIso,
          new Date().toISOString(),
          (e) => e.id
        );
        await updateDoc(doc(db, 'digital_expertise', staffId), {
          entries: frozenRemaining,
          updatedAt: serverTimestamp(),
          updatedBy: actorUid,
        });
        cleanedLegacy = true;
      } catch {
        cleanedLegacy = false;
      }

      if (!cleanedLegacy) {
        const safeEntry = sanitizeDigitalExpertiseEntries([params.entry])[0] || {
          ...params.entry,
          id: entryId,
        };
        const ref = doc(db, 'digital_expertise_entries', entryId);
        if (existsInNewCollection) {
          await updateDoc(ref, {
            status: 'deleted',
            updatedAt: serverTimestamp(),
            updatedBy: actorUid,
          });
        } else {
          await setDoc(ref, {
            ...safeEntry,
            staffId,
            uid: clipUtf8(params.uid || actorUid, 128) || actorUid,
            centerId: clipUtf8(params.centerId, 64),
            departmentId: clipUtf8(params.departmentId, 64),
            status: 'deleted',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            createdBy: actorUid,
            updatedBy: actorUid,
          });
        }
      } else if (existsInNewCollection) {
        await deleteDoc(doc(db, 'digital_expertise_entries', entryId));
      }
    } else if (existsInNewCollection) {
      await deleteDoc(doc(db, 'digital_expertise_entries', entryId));
    }

    await logAudit({
      actionType: 'DELETE_DIGITAL_EXPERTISE',
      targetType: 'digital_expertise_entries',
      targetId: entryId,
      staffId,
      outcome: 'success',
      details: `Memadam rekod Kepakaran Utama Digital dan AI (${params.entry.subExpertise}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function createSubkepakaranProposal(params: {
  id?: string;
  staffId: string;
  uid: string;
  staffName: string;
  centerId: string;
  departmentId: string;
  categoryCode: string;
  categoryName: string;
  domainCode: string;
  domainName: string;
  proposedName: string;
  mainRecordId: string;
}): Promise<SubkepakaranProposal> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menghantar cadangan.');
  }
  const proposalId = params.id?.trim() || makeRecordId('SUBPROP');
  const path = `subkepakaran_proposals/${proposalId}`;
  const payload: Omit<SubkepakaranProposal, 'createdAt' | 'updatedAt'> = {
    id: proposalId,
    staffId: clipUtf8(params.staffId, 128),
    uid: clipUtf8(params.uid || actorUid, 128) || actorUid,
    staffName: clipUtf8(params.staffName || params.staffId || 'Pegawai IAB', 160) || 'Pegawai IAB',
    centerId: clipUtf8(params.centerId, 64),
    departmentId: clipUtf8(params.departmentId, 64),
    categoryCode: clipUtf8(params.categoryCode, 16),
    categoryName: clipUtf8(params.categoryName, 160),
    domainCode: clipUtf8(params.domainCode, 24),
    domainName: clipUtf8(params.domainName, 160),
    proposedName: clipUtf8(params.proposedName, 240),
    mainRecordId: clipUtf8(params.mainRecordId, 64),
    status: 'pending',
    reviewNotes: '',
    reviewedBy: '',
    reviewedAt: '',
    createdBy: actorUid,
    updatedBy: actorUid,
  };

  try {
    await setDoc(doc(db, 'subkepakaran_proposals', proposalId), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit({
      actionType: 'CREATE_SUBKEPAKARAN_PROPOSAL',
      targetType: 'subkepakaran_proposals',
      targetId: proposalId,
      staffId: params.staffId,
      outcome: 'success',
      details: `Cadangan subkepakaran baharu "${payload.proposedName}" (${payload.domainCode}) dihantar untuk semakan Admin.`,
    });
    return payload;
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      try {
        const uSnap = await getDoc(doc(db, 'users', actorUid)).catch(() => null);
        const uData = uSnap && uSnap.exists() ? (uSnap.data() as Record<string, unknown>) : null;
        const diag = JSON.stringify({
          op: OperationType.CREATE,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
          uidMatchesActor: payload.uid === actorUid,
          userGate: uData
            ? {
                status: uData.status,
                role: uData.role,
                isAdmin: uData.isAdmin,
                staffIdMatches: uData.staffId === payload.staffId,
              }
            : { fetched: false },
          payloadStats: {
            idLen: payload.id.length,
            staffIdLen: payload.staffId.length,
            staffNameLen: payload.staffName.length,
            categoryCodeLen: payload.categoryCode.length,
            categoryNameLen: payload.categoryName.length,
            domainCodeLen: payload.domainCode.length,
            domainNameLen: payload.domainName.length,
            proposedNameLen: payload.proposedName.length,
          },
        });
        handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), OperationType.CREATE, path);
      } catch (diagThrow) {
        if (diagThrow !== err) throw diagThrow;
      }
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listSubkepakaranProposalsForStaff(
  staffId: string
): Promise<SubkepakaranProposal[]> {
  if (!staffId) return [];
  const path = 'subkepakaran_proposals';
  try {
    const snap = await getDocs(query(collection(db, path), where('staffId', '==', staffId)));
    return snap.docs.map((d) => d.data() as SubkepakaranProposal);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function subscribeAllSubkepakaranProposalsAdmin(
  onData: (proposals: SubkepakaranProposal[]) => void
) {
  const path = 'subkepakaran_proposals';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => onData(snap.docs.map((d) => d.data() as SubkepakaranProposal)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function reviewSubkepakaranProposal(params: {
  proposalId: string;
  status: 'approved' | 'rejected';
  reviewNotes: string;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) {
    throw new Error('Sesi pengesahan telah tamat.');
  }
  const path = `subkepakaran_proposals/${params.proposalId}`;
  try {
    await updateDoc(doc(db, 'subkepakaran_proposals', params.proposalId), {
      status: params.status,
      reviewNotes: String(params.reviewNotes || '').trim().slice(0, 500),
      reviewedBy: actor.email || actor.uid,
      reviewedAt: new Date().toISOString().slice(0, 32),
      updatedAt: serverTimestamp(),
      updatedBy: actor.uid,
    });
    await logAudit({
      actionType: 'REVIEW_SUBKEPAKARAN_PROPOSAL',
      targetType: 'subkepakaran_proposals',
      targetId: params.proposalId,
      staffId: '',
      outcome: 'success',
      details: `Semakan cadangan subkepakaran (${params.proposalId}): ${params.status}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteSubkepakaranProposal(params: {
  proposalId: string;
  staffId?: string;
  proposedName?: string;
}): Promise<void> {
  const actor = auth.currentUser;
  if (!actor) {
    throw new Error('Sesi pengesahan telah tamat.');
  }
  const path = `subkepakaran_proposals/${params.proposalId}`;
  try {
    await deleteDoc(doc(db, 'subkepakaran_proposals', params.proposalId));
    await logAudit({
      actionType: 'DELETE_SUBKEPAKARAN_PROPOSAL',
      targetType: 'subkepakaran_proposals',
      targetId: params.proposalId,
      staffId: params.staffId || '',
      outcome: 'success',
      details: `Memadam rekod cadangan subkepakaran "${params.proposedName || params.proposalId}".`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export function sanitizeIabCertifications(certs: IabCertItem[]): IabCertItem[] {
  const byKey = new Map<string, IabCertItem>();
  for (const c of certs || []) {
    if (c && c.key) byKey.set(c.key, c);
  }
  const normalized: IabCertItem[] = IAB_CERT_DEFINITIONS.map((def) => {
    const raw = byKey.get(def.key);
    const status = raw?.status === 'Ada' ? ('Ada' as const) : ('Tiada' as const);
    return {
      key: def.key,
      label: def.label,
      status,
      passYear: status === 'Ada' ? String(raw?.passYear || '').trim().slice(0, 24) : '',
      driveFileId: status === 'Ada' ? String(raw?.driveFileId || '').trim().slice(0, 200) : '',
      fileName: status === 'Ada' ? String(raw?.fileName || '').trim().slice(0, 255) : '',
      mimeType: status === 'Ada' ? String(raw?.mimeType || '').trim().slice(0, 120) : '',
      certificateId: status === 'Ada' ? String(raw?.certificateId || '').trim().slice(0, 64) : '',
      ...(raw?.updatedAt ? { updatedAt: clipUtf8(raw.updatedAt, 48) } : {}),
    };
  });
  const resetCert = (item: IabCertItem | undefined) => {
    if (!item) return;
    item.status = 'Tiada';
    item.passYear = '';
    item.driveFileId = '';
    item.fileName = '';
    item.mimeType = '';
    item.certificateId = '';
  };
  const map = new Map(normalized.map((c) => [c.key, c]));
  if (map.get('certifiedCoach')?.status !== 'Ada') {
    resetCert(map.get('certifiedMasterCoach'));
  }
  if (map.get('certifiedTrainer')?.status !== 'Ada') {
    resetCert(map.get('certifiedMasterTrainer'));
  }
  const prereqsForKonsultan: Array<IabCertItem['key']> = [
    'certifiedCoach',
    'certifiedMasterCoach',
    'certifiedTrainer',
    'certifiedMasterTrainer',
    'certifiedAccessor',
  ];
  const allFiveAda = prereqsForKonsultan.every((k) => map.get(k)?.status === 'Ada');
  if (!allFiveAda) {
    resetCert(map.get('konsultanIab'));
  }
  return normalized;
}

export function sanitizeIabModules(modules: IabModuleContribution[]): IabModuleContribution[] {
  return (modules || [])
    .slice(0, 100)
    .map((m) => ({
      id: String(m.id || '').trim().slice(0, 64) || makeRecordId('MOD'),
      moduleName: String(m.moduleName || '').trim().slice(0, 160),
      year: String(m.year || '').trim().slice(0, 16),
      contribution: (String(m.contribution || '').trim().slice(0, 160) || 'Ahli') as IabModuleContribution['contribution'],
      activeStatus: (m.activeStatus === 'Tidak Aktif' ? 'Tidak Aktif' : 'Aktif') as IabModuleContribution['activeStatus'],
      ...(m.updatedAt ? { updatedAt: clipUtf8(m.updatedAt, 48) } : {}),
    }))
    .filter((m) => m.moduleName.length > 0);
}

export async function getIabCompetency(staffId: string): Promise<IabCompetencyRecord | null> {
  const path = `iab_competencies/${staffId}`;
  try {
    const snap = await getDoc(doc(db, 'iab_competencies', staffId));
    return snap.exists() ? (snap.data() as IabCompetencyRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveIabCompetencies(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  certifications: IabCertItem[];
  modules: IabModuleContribution[];
}): Promise<IabCompetencyRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan Kompetensi IAB.');
  }
  const staffId = params.staffId;
  const path = `iab_competencies/${staffId}`;
  const safeCerts = sanitizeIabCertifications(params.certifications);
  const safeModules = sanitizeIabModules(params.modules);
  const safeCenterId = String(params.centerId || '').slice(0, 64);
  const safeDepartmentId = String(params.departmentId || '').slice(0, 64);

  let op: OperationType = OperationType.WRITE;
  try {
    const ref = doc(db, 'iab_competencies', staffId);
    const existing = await getDocFromServer(ref).catch(() => getDoc(ref));
    const existingData = existing.exists()
      ? (existing.data() as Record<string, unknown>)
      : null;
    const prevDocIso = existingData
      ? toIsoTimestamp(existingData.updatedAt ?? existingData.createdAt)
      : '';
    const nowIso = new Date().toISOString();

    const prevCertByKey = new Map<string, { status?: string; updatedAt?: string }>();
    if (Array.isArray(existingData?.certifications)) {
      for (const raw of existingData.certifications) {
        if (!raw || typeof raw !== 'object') continue;
        const rec = raw as Record<string, unknown>;
        const k = typeof rec.key === 'string' ? rec.key : '';
        if (!k) continue;
        prevCertByKey.set(k, {
          status: typeof rec.status === 'string' ? rec.status : undefined,
          updatedAt:
            typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
              ? rec.updatedAt.trim()
              : undefined,
        });
      }
    }

    const frozenCerts: IabCertItem[] = safeCerts.map((c) => {
      if (c.updatedAt && c.updatedAt.trim()) return c;
      const prev = prevCertByKey.get(c.key);
      if (c.status === 'Ada') {
        const iso = prev?.updatedAt || (prev?.status === 'Ada' ? prevDocIso : '') || nowIso;
        return { ...c, updatedAt: clipUtf8(iso, 48) };
      }
      if (prev?.updatedAt) {
        return { ...c, updatedAt: clipUtf8(prev.updatedAt, 48) };
      }
      return c;
    });

    const frozenModules = freezeSubItemTimestamps(
      safeModules,
      existingData?.modules,
      prevDocIso,
      nowIso,
      (m) => m.id
    );

    const mutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      certifications: frozenCerts,
      modules: frozenModules,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };
    let finalUid = String(params.uid || actorUid).slice(0, 128) || actorUid;
    if (existing.exists() && existingData) {
      op = OperationType.UPDATE;
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingData.uid === '' || (isOwnerSaving && existingData.uid !== actorUid));
      finalUid = String(isClaimingUid ? params.uid : existingData.uid || finalUid).slice(0, 128);
      await updateDoc(
        ref,
        isClaimingUid ? { uid: finalUid, ...mutableFields } : mutableFields
      );
    } else {
      op = OperationType.CREATE;
      await setDoc(ref, {
        id: staffId,
        staffId,
        uid: finalUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      });
    }

    await logAudit({
      actionType: 'UPDATE_IAB_COMPETENCIES',
      targetType: 'iab_competencies',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini Kompetensi IAB (${frozenCerts.filter((c) => c.status === 'Ada').length} pensijilan, ${frozenModules.length} rekod modul).`,
    });

    return {
      id: staffId,
      staffId,
      uid: finalUid,
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      certifications: frozenCerts,
      modules: frozenModules,
      status: 'active',
      createdAt: existingData?.createdAt ?? nowIso,
      updatedAt: existingData?.updatedAt ?? existingData?.createdAt ?? nowIso,
      createdBy: actorUid,
      updatedBy: actorUid,
    };
  } catch (err) {
    handleFirestoreError(err, op, path);
  }
}

export async function addOrUpdateQualification(
  qual: Omit<Qualification, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  isNew: boolean,
  claimUid = false
): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  const path = `qualifications/${qual.id}`;
  let resolvedActorIsAdmin = false;
  let resolvedActorStaffId = '';
  if (auth.currentUser?.uid) {
    const actorSnap = await getDoc(doc(db, 'users', auth.currentUser.uid)).catch(() => null);
    if (actorSnap && actorSnap.exists()) {
      const actorData = actorSnap.data() as Partial<UserAccount>;
      resolvedActorIsAdmin = Boolean(actorData.isAdmin || actorData.role === 'L0');
      resolvedActorStaffId = String(actorData.staffId || '').trim();
    }
  }
  const resolvedStaffId =
    !resolvedActorIsAdmin && resolvedActorStaffId ? resolvedActorStaffId : String(qual.staffId || '').slice(0, 64);
  const resolvedUid = !resolvedActorIsAdmin ? uid : String(qual.uid || uid).slice(0, 128) || uid;
  const safeQual = {
    id: String(qual.id || '').slice(0, 64),
    staffId: resolvedStaffId,
    uid: resolvedUid,
    centerId: String(qual.centerId || '').slice(0, 64),
    departmentId: String(qual.departmentId || '').slice(0, 64),
    level: qual.level,
    institution: String(qual.institution || '').trim().slice(0, 200),
    fieldOfStudy: String(qual.fieldOfStudy || '').trim().slice(0, 200),
    graduationYear: String(qual.graduationYear || '').trim().slice(0, 10),
    notes: String(qual.notes || '').trim().slice(0, 500),
    status: qual.status === 'archived' ? ('archived' as const) : ('active' as const),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, 'qualifications', safeQual.id), {
        ...safeQual,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        level: safeQual.level,
        institution: safeQual.institution,
        fieldOfStudy: safeQual.fieldOfStudy,
        graduationYear: safeQual.graduationYear,
        notes: safeQual.notes,
        status: safeQual.status,
        centerId: safeQual.centerId,
        departmentId: safeQual.departmentId,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      if (claimUid && safeQual.uid) {
        updatePayload.uid = safeQual.uid;
      }
      await updateDoc(doc(db, 'qualifications', safeQual.id), updatePayload);
    }
    // Sync highestQualification & profile completion on staff_profiles
    const qSnap = await getDocs(
      query(collection(db, 'qualifications'), where('staffId', '==', safeQual.staffId))
    );
    const activeQuals = qSnap.docs
      .map((d) => d.data() as Qualification)
      .filter((x) => x.status === 'active');
    const highest = getHighestQualificationFromList(activeQuals);
    await syncProfileCompletionForStaff(safeQual.staffId, {
      qualificationsCount: activeQuals.length,
      highestQualification: highest,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteQualification(qualId: string, staffId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'qualifications', qualId));
    const qSnap = await getDocs(query(collection(db, 'qualifications'), where('staffId', '==', staffId)));
    const activeQuals = qSnap.docs.map((d) => d.data() as Qualification).filter((x) => x.status === 'active');
    const highest = getHighestQualificationFromList(activeQuals);
    await syncProfileCompletionForStaff(staffId, {
      qualificationsCount: activeQuals.length,
      highestQualification: highest,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `qualifications/${qualId}`);
  }
}

export async function addOrUpdatePublication(
  pub: Omit<Publication, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  isNew: boolean,
  claimUid = false
): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  const path = `publications/${pub.id}`;
  let resolvedActorIsAdmin = false;
  let resolvedActorStaffId = '';
  if (auth.currentUser?.uid) {
    const actorSnap = await getDoc(doc(db, 'users', auth.currentUser.uid)).catch(() => null);
    if (actorSnap && actorSnap.exists()) {
      const actorData = actorSnap.data() as Partial<UserAccount>;
      resolvedActorIsAdmin = Boolean(actorData.isAdmin || actorData.role === 'L0');
      resolvedActorStaffId = String(actorData.staffId || '').trim();
    }
  }
  const resolvedStaffId =
    !resolvedActorIsAdmin && resolvedActorStaffId ? resolvedActorStaffId : String(pub.staffId || '').slice(0, 64);
  const resolvedUid = !resolvedActorIsAdmin ? uid : String(pub.uid || uid).slice(0, 128) || uid;
  const safePub = {
    id: String(pub.id || '').slice(0, 64),
    staffId: resolvedStaffId,
    uid: resolvedUid,
    centerId: String(pub.centerId || '').slice(0, 64),
    departmentId: String(pub.departmentId || '').slice(0, 64),
    type: pub.type,
    title: String(pub.title || '').trim().slice(0, 240),
    publisherOrVenue: String(pub.publisherOrVenue || '').trim().slice(0, 200),
    year: String(pub.year || '').trim().slice(0, 10),
    achievement: String(pub.achievement || 'Penyertaan').trim().slice(0, 200) || 'Penyertaan',
    level: String(pub.level || '').trim().slice(0, 100),
    url: String(pub.url || '').trim().slice(0, 2000),
    evidenceDriveFileId: clipUtf8(pub.evidenceDriveFileId || '', 200),
    evidenceFileName: clipUtf8(pub.evidenceFileName || '', 500),
    evidenceMimeType: clipUtf8(pub.evidenceMimeType || '', 160),
    evidenceFileSize: Number.isFinite(Number(pub.evidenceFileSize || 0))
      ? Math.max(0, Math.min(52428800, Number(pub.evidenceFileSize || 0)))
      : 0,
    description: String(pub.description || '').trim().slice(0, 1000),
    status: pub.status === 'archived' ? ('archived' as const) : ('active' as const),
  };
  try {
    if (isNew) {
      await setDoc(doc(db, 'publications', safePub.id), {
        ...safePub,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    } else {
      const updatePayload: Record<string, unknown> = {
        type: safePub.type,
        title: safePub.title,
        publisherOrVenue: safePub.publisherOrVenue,
        year: safePub.year,
        achievement: safePub.achievement,
        level: safePub.level,
        url: safePub.url,
        evidenceDriveFileId: safePub.evidenceDriveFileId,
        evidenceFileName: safePub.evidenceFileName,
        evidenceMimeType: safePub.evidenceMimeType,
        evidenceFileSize: safePub.evidenceFileSize,
        description: safePub.description,
        status: safePub.status,
        centerId: safePub.centerId,
        departmentId: safePub.departmentId,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      if (claimUid && safePub.uid) {
        updatePayload.uid = safePub.uid;
      }
      await updateDoc(doc(db, 'publications', safePub.id), updatePayload);
    }
    const pSnap = await getDocs(
      query(collection(db, 'publications'), where('staffId', '==', safePub.staffId))
    );
    const count = pSnap.docs.filter((d) => (d.data() as Publication).status === 'active').length;
    await updateDoc(doc(db, 'staff_profiles', safePub.staffId), {
      publicationCount: count,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePublication(pubId: string, staffId: string): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  try {
    await deleteDoc(doc(db, 'publications', pubId));
    const pSnap = await getDocs(query(collection(db, 'publications'), where('staffId', '==', staffId)));
    const count = pSnap.docs.filter((d) => (d.data() as Publication).status === 'active').length;
    await updateDoc(doc(db, 'staff_profiles', staffId), {
      publicationCount: count,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `publications/${pubId}`);
  }
}

// =========================================================
// CERTIFICATES & PROFILE PHOTOS METADATA
// =========================================================
export async function saveCertificateMetadata(
  cert: Omit<Certificate, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>,
  isNew: boolean
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan metadata sijil.');
  }
  const path = `certificates/${cert.id}`;
  const validCategories = new Set([
    'Sijil Akademik',
    'Sijil Profesional',
    'Sijil Kompetensi',
    'Sijil Latihan',
    'Sijil Pengiktirafan',
    'Dokumen Lain',
  ]);
  const validStatuses = new Set(['active', 'replaced', 'deleted', 'orphan_pending']);
  const safeCert = {
    id: clipUtf8(cert.id, 128),
    staffId: clipUtf8(cert.staffId, 128),
    uid: clipUtf8(cert.uid || uid, 128) || uid,
    centerId: clipUtf8(cert.centerId, 64),
    departmentId: clipUtf8(cert.departmentId, 64),
    title: clipUtf8(cert.title, 200) || 'Dokumen',
    category: validCategories.has(cert.category) ? cert.category : ('Dokumen Lain' as const),
    certificateDate: clipUtf8(cert.certificateDate, 32),
    driveFileId: clipUtf8(cert.driveFileId, 200),
    driveFolderId: clipUtf8(cert.driveFolderId, 200),
    fileName: clipUtf8(cert.fileName, 255) || 'dokumen',
    mimeType: clipUtf8(cert.mimeType, 120) || 'application/octet-stream',
    fileSize: Math.max(0, Math.min(52428800, Math.round(Number(cert.fileSize) || 0))),
    uploadedBy: clipUtf8(cert.uploadedBy || uid, 128) || uid,
    status: validStatuses.has(cert.status) ? cert.status : ('active' as const),
  };
  const op = isNew ? OperationType.CREATE : OperationType.UPDATE;
  try {
    if (isNew) {
      await setDoc(doc(db, 'certificates', safeCert.id), {
        ...safeCert,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    } else {
      await updateDoc(doc(db, 'certificates', safeCert.id), {
        title: safeCert.title,
        category: safeCert.category,
        certificateDate: safeCert.certificateDate,
        driveFileId: safeCert.driveFileId,
        driveFolderId: safeCert.driveFolderId,
        fileName: safeCert.fileName,
        mimeType: safeCert.mimeType,
        fileSize: safeCert.fileSize,
        status: safeCert.status,
        centerId: safeCert.centerId,
        departmentId: safeCert.departmentId,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    }

    const cSnap = await getDocs(query(collection(db, 'certificates'), where('staffId', '==', safeCert.staffId)));
    const count = cSnap.docs.filter((d) => (d.data() as Certificate).status === 'active').length;
    await updateDoc(doc(db, 'staff_profiles', safeCert.staffId), {
      certificateCount: count,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }).catch(() => {});

    await logAudit({
      actionType: isNew ? 'UPLOAD_CERTIFICATE' : 'REPLACE_CERTIFICATE',
      targetType: 'certificates',
      targetId: safeCert.id,
      staffId: safeCert.staffId,
      outcome: 'success',
      details: `${isNew ? 'Muat naik' : 'Ganti'} sijil: ${safeCert.title} (${safeCert.category})`,
    });
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      try {
        const uSnap = await getDoc(doc(db, 'users', uid)).catch(() => null);
        const uData = uSnap && uSnap.exists() ? (uSnap.data() as Record<string, unknown>) : null;
        const diag = JSON.stringify({
          op,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
          uidMatchesActor: safeCert.uid === uid,
          uploadedByMatchesActor: safeCert.uploadedBy === uid,
          userGate: uData
            ? {
                status: uData.status,
                role: uData.role,
                isAdmin: uData.isAdmin,
                staffIdMatches: uData.staffId === safeCert.staffId,
              }
            : { fetched: false },
          payloadStats: {
            idLen: safeCert.id.length,
            staffIdLen: safeCert.staffId.length,
            titleLen: safeCert.title.length,
            driveFileIdLen: safeCert.driveFileId.length,
            driveFolderIdLen: safeCert.driveFolderId.length,
            fileNameLen: safeCert.fileName.length,
            mimeTypeLen: safeCert.mimeType.length,
            fileSize: safeCert.fileSize,
            category: safeCert.category,
            status: safeCert.status,
          },
        });
        handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), op, path);
      } catch (diagThrow) {
        if (diagThrow !== err) throw diagThrow;
      }
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCertificateMetadata(certId: string, staffId: string, title: string): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  try {
    await deleteDoc(doc(db, 'certificates', certId));
    const cSnap = await getDocs(query(collection(db, 'certificates'), where('staffId', '==', staffId)));
    const count = cSnap.docs.filter((d) => (d.data() as Certificate).status === 'active').length;
    await updateDoc(doc(db, 'staff_profiles', staffId), {
      certificateCount: count,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }).catch(() => {});
    await logAudit({
      actionType: 'DELETE_CERTIFICATE',
      targetType: 'certificates',
      targetId: certId,
      staffId,
      outcome: 'success',
      details: `Memadam sijil: ${title}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `certificates/${certId}`);
  }
}

const ALLOWED_PROFILE_PHOTO_KEYS = new Set([
  'id',
  'staffId',
  'uid',
  'centerId',
  'departmentId',
  'originalDriveFileId',
  'displayDriveFileId',
  'originalFileName',
  'displayFileName',
  'cropX',
  'cropY',
  'zoom',
  'alignX',
  'alignY',
  'aspectRatio',
  'mimeType',
  'fileSize',
  'status',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
]);

export async function saveProfilePhotoMetadata(
  photo: Omit<ProfilePhoto, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>
): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan gambar profil.');
  }
  const actorUserRef = doc(db, 'users', uid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  const actorIsAdmin = Boolean(actorUserData?.isAdmin || actorUserData?.role === 'L0');

  let resolvedStaffId = clipUtf8(photo.staffId || photo.id, 128);
  if (!actorIsAdmin && actorUserData?.staffId) {
    resolvedStaffId = clipUtf8(actorUserData.staffId, 128);
  }
  const photoId = resolvedStaffId || clipUtf8(photo.id, 128);
  const path = `profile_photos/${photoId}`;

  const safePhoto = {
    id: photoId,
    staffId: resolvedStaffId,
    centerId: clipUtf8(photo.centerId, 64),
    departmentId: clipUtf8(photo.departmentId, 64),
    originalDriveFileId: clipUtf8(photo.originalDriveFileId || photo.displayDriveFileId, 200),
    displayDriveFileId: clipUtf8(photo.displayDriveFileId, 200),
    originalFileName: clipUtf8(photo.originalFileName, 255) || 'original_photo.png',
    displayFileName: clipUtf8(photo.displayFileName, 255) || 'display_photo.png',
    cropX: Math.max(-10000, Math.min(10000, Math.round(Number(photo.cropX) || 0))),
    cropY: Math.max(-10000, Math.min(10000, Math.round(Number(photo.cropY) || 0))),
    zoom: Math.max(0.5, Math.min(5, Number((Number(photo.zoom) || 1).toFixed(2)))),
    alignX: (photo.alignX === 'left' || photo.alignX === 'right' ? photo.alignX : 'center') as
      | 'left'
      | 'center'
      | 'right',
    alignY: (photo.alignY === 'top' || photo.alignY === 'bottom' ? photo.alignY : 'center') as
      | 'top'
      | 'center'
      | 'bottom',
    aspectRatio: '1:1' as const,
    mimeType: clipUtf8(photo.mimeType, 64) || 'image/png',
    fileSize: Math.max(0, Math.min(20971520, Math.round(Number(photo.fileSize) || 0))),
    status: (photo.status === 'replaced' || photo.status === 'deleted' ? photo.status : 'active') as
      | 'active'
      | 'replaced'
      | 'deleted',
  };

  try {
    const photoRef = doc(db, 'profile_photos', photoId);
    const existing = await getDocFromServer(photoRef).catch(() => getDoc(photoRef));
    if (existing.exists()) {
      const existingData = existing.data() as Record<string, unknown>;
      const existingUid = typeof existingData.uid === 'string' ? existingData.uid.trim() : '';
      const resolvedUid = actorIsAdmin
        ? clipUtf8(existingUid || photo.uid || uid, 128) || uid
        : uid;
      const updatePayload: Record<string, unknown> = {
        id: photoId,
        staffId: resolvedStaffId,
        uid: resolvedUid,
        centerId: safePhoto.centerId,
        departmentId: safePhoto.departmentId,
        originalDriveFileId: safePhoto.originalDriveFileId,
        displayDriveFileId: safePhoto.displayDriveFileId,
        originalFileName: safePhoto.originalFileName,
        displayFileName: safePhoto.displayFileName,
        cropX: safePhoto.cropX,
        cropY: safePhoto.cropY,
        zoom: safePhoto.zoom,
        alignX: safePhoto.alignX,
        alignY: safePhoto.alignY,
        aspectRatio: safePhoto.aspectRatio,
        mimeType: safePhoto.mimeType,
        fileSize: safePhoto.fileSize,
        status: safePhoto.status,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      };
      const existingCreatedAt = existingData.createdAt as { toDate?: unknown } | undefined;
      if (!existingCreatedAt || typeof existingCreatedAt.toDate !== 'function') {
        updatePayload.createdAt = serverTimestamp();
      }
      if (typeof existingData.createdBy !== 'string' || !existingData.createdBy.trim()) {
        updatePayload.createdBy = uid;
      }
      for (const extraKey of Object.keys(existingData)) {
        if (!ALLOWED_PROFILE_PHOTO_KEYS.has(extraKey)) {
          updatePayload[extraKey] = deleteField();
        }
      }
      await updateDoc(photoRef, updatePayload);
    } else {
      const resolvedUid = actorIsAdmin ? clipUtf8(photo.uid || uid, 128) || uid : uid;
      await setDoc(photoRef, {
        ...safePhoto,
        uid: resolvedUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    }

    await updateDoc(doc(db, 'staff_profiles', resolvedStaffId), {
      hasPhoto: true,
      photoDisplayUrl: safePhoto.displayDriveFileId,
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    }).catch(() => {});

    await logAudit({
      actionType: existing.exists() ? 'UPDATE_PROFILE_PHOTO' : 'UPLOAD_PROFILE_PHOTO',
      targetType: 'profile_photos',
      targetId: photoId,
      staffId: resolvedStaffId,
      outcome: 'success',
      details: `Kemas kini gambar profil 1:1 (zoom ${safePhoto.zoom.toFixed(2)}x, align ${safePhoto.alignX}/${safePhoto.alignY})`,
    });
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      const diag = JSON.stringify({
        photoId,
        staffId: resolvedStaffId,
        userStatus: actorUserData?.status ?? null,
        userIsAdmin: actorUserData?.isAdmin ?? null,
        userStaffId: actorUserData?.staffId ?? null,
        origIdLen: safePhoto.originalDriveFileId.length,
        dispIdLen: safePhoto.displayDriveFileId.length,
        origNameLen: safePhoto.originalFileName.length,
        dispNameLen: safePhoto.displayFileName.length,
        zoom: safePhoto.zoom,
        fileSize: safePhoto.fileSize,
      });
      handleFirestoreError(new Error(`${baseMsg} [photoDiag:${diag}]`), OperationType.WRITE, path);
    }
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// =========================================================
// GENERATED PROFILES, AUDIT LOGS & DRIVE SETTINGS
// =========================================================
export async function recordGeneratedProfile(
  gen: Omit<GeneratedProfile, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>
): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  const path = `generated_profiles/${gen.id}`;
  try {
    await setDoc(doc(db, 'generated_profiles', gen.id), {
      ...gen,
      uid: String(gen.uid || uid).slice(0, 128) || uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: uid,
      updatedBy: uid,
    });
    await logAudit({
      actionType: 'GENERATE_PROFILE_PDF',
      targetType: 'generated_profiles',
      targetId: gen.id,
      staffId: gen.staffId,
      outcome: 'success',
      details: `Menjana PDF Profil ${gen.templateType.toUpperCase()} (${gen.fileName})`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export function subscribeAuditLogs(onData: (logs: AuditLog[]) => void) {
  const path = 'audit_logs';
  return onSnapshot(
    query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => onData(snap.docs.map((d) => d.data() as AuditLog)),
    (err) => handleFirestoreError(err, OperationType.LIST, path)
  );
}

export async function syncDriveSettingsMetadata(
  statusData: Omit<DriveSetting, 'id' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>
): Promise<void> {
  const uid = auth.currentUser?.uid || 'system';
  const path = 'drive_settings/main';
  try {
    const existing = await getDoc(doc(db, 'drive_settings', 'main'));
    if (existing.exists()) {
      await updateDoc(doc(db, 'drive_settings', 'main'), {
        ...statusData,
        updatedAt: serverTimestamp(),
        updatedBy: uid,
      });
    } else {
      await setDoc(doc(db, 'drive_settings', 'main'), {
        id: 'main',
        ...statusData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: uid,
        updatedBy: uid,
      });
    }
  } catch (err) {
    console.warn('Drive settings sync note:', err);
  }
}

export async function getAllCertificatesAdmin(): Promise<Certificate[]> {
  try {
    const snap = await getDocs(collection(db, 'certificates'));
    return snap.docs.map((d) => d.data() as Certificate);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'certificates');
  }
}

export async function getAllPhotosAdmin(): Promise<ProfilePhoto[]> {
  try {
    const snap = await getDocs(collection(db, 'profile_photos'));
    return snap.docs.map((d) => d.data() as ProfilePhoto);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'profile_photos');
  }
}

export async function getAllQualificationsForScope(user: UserAccount): Promise<Qualification[]> {
  const col = collection(db, 'qualifications');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Qualification).filter((x) => x.status === 'active');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'qualifications');
  }
}

export async function getAllExpertiseForScope(user: UserAccount): Promise<ExpertiseRecord[]> {
  const col = collection(db, 'expertise');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ExpertiseRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'expertise');
  }
}

export function subscribeScopedCompetencies(
  user: UserAccount,
  onData: (records: CompetencyRecord[]) => void
) {
  const col = collection(db, 'competencies');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as CompetencyRecord));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'competencies')
  );
}

export async function getAllDigitalExpertiseForScope(
  user: UserAccount
): Promise<DigitalExpertiseRecord[]> {
  const buildScopedQuery = (colName: 'digital_expertise' | 'digital_expertise_entries') => {
    const col = collection(db, colName);
    if (user.isAdmin) return query(col);
    if (user.role === 'L1' && user.centerId) return query(col, where('centerId', '==', user.centerId));
    if (user.role === 'L2' && user.departmentId) return query(col, where('departmentId', '==', user.departmentId));
    if (user.role === 'L3' || user.role === 'L4') return query(col, where('status', '==', 'active'));
    return query(col, where('uid', '==', user.uid));
  };

  try {
    const [legacySnap, entriesSnap] = await Promise.all([
      getDocs(buildScopedQuery('digital_expertise')),
      getDocs(buildScopedQuery('digital_expertise_entries')).catch(() => null),
    ]);
    const legacyRecords = legacySnap.docs.map((d) => d.data() as DigitalExpertiseRecord);
    const entryRecords = entriesSnap
      ? entriesSnap.docs.map((d) => d.data() as DigitalExpertiseEntryRecord)
      : [];
    return mergeScopedDigitalExpertiseLists(legacyRecords, entryRecords);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'digital_expertise');
  }
}

export function subscribeScopedDigitalExpertise(
  user: UserAccount,
  onData: (records: DigitalExpertiseRecord[]) => void
) {
  const buildScopedQuery = (colName: 'digital_expertise' | 'digital_expertise_entries') => {
    const col = collection(db, colName);
    if (user.isAdmin) return query(col);
    if (user.role === 'L1' && user.centerId) return query(col, where('centerId', '==', user.centerId));
    if (user.role === 'L2' && user.departmentId) return query(col, where('departmentId', '==', user.departmentId));
    if (user.role === 'L3' || user.role === 'L4') return query(col, where('status', '==', 'active'));
    return query(col, where('uid', '==', user.uid));
  };

  let latestLegacy: DigitalExpertiseRecord[] = [];
  let latestEntries: DigitalExpertiseEntryRecord[] = [];
  const emit = () => {
    onData(mergeScopedDigitalExpertiseLists(latestLegacy, latestEntries));
  };

  const unsubLegacy = onSnapshot(
    buildScopedQuery('digital_expertise'),
    (snap) => {
      latestLegacy = snap.docs.map((d) => d.data() as DigitalExpertiseRecord);
      emit();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'digital_expertise')
  );

  const unsubEntries = onSnapshot(
    buildScopedQuery('digital_expertise_entries'),
    (snap) => {
      latestEntries = snap.docs.map((d) => d.data() as DigitalExpertiseEntryRecord);
      emit();
    },
    (err) => {
      console.warn('digital_expertise_entries listener warning:', err);
    }
  );

  return () => {
    unsubLegacy();
    unsubEntries();
  };
}

export function subscribeScopedIabCompetencies(
  user: UserAccount,
  onData: (records: IabCompetencyRecord[]) => void
) {
  const col = collection(db, 'iab_competencies');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as IabCompetencyRecord));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'iab_competencies')
  );
}

export async function getGenderMapForProfiles(
  profiles: StaffProfile[],
  viewer: UserAccount | null
): Promise<Record<string, 'L' | 'P' | ''>> {
  const map: Record<string, 'L' | 'P' | ''> = {};
  if (!viewer || (!viewer.isAdmin && viewer.role !== 'L1' && viewer.role !== 'L2')) {
    return map;
  }

  const eligible = profiles.filter((p) => {
    if (viewer.isAdmin) return true;
    if (viewer.role === 'L1') return Boolean(viewer.centerId && p.centerId === viewer.centerId);
    if (viewer.role === 'L2') return Boolean(viewer.departmentId && p.departmentId === viewer.departmentId);
    return p.staffId === viewer.staffId;
  });

  await Promise.all(
    eligible.map(async (p) => {
      try {
        const snap = await getDoc(doc(db, 'staff_profiles', p.staffId, 'private', 'pii'));
        if (snap.exists()) {
          const data = snap.data() as Partial<StaffPrivatePII>;
          map[p.staffId] = normalizeGenderShort(data.gender);
        }
      } catch {
        // Ignore individual PII read failure cleanly
      }
    })
  );

  return map;
}

// =========================================================
// STANDALONE EXPERTISE & TEACHING EXPERIENCE SAVE
// =========================================================
export function sanitizeIabTeaching(list: TeachingIabEntry[] | undefined): TeachingIabEntry[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => {
      const parsed = Number(item.years);
      const years = Number.isFinite(parsed) ? Math.max(0, Math.min(60, Math.round(parsed * 10) / 10)) : 0;
      return {
        id: String(item.id || '').trim().slice(0, 64) || makeRecordId('TIAB'),
        moduleOrField: String(item.moduleOrField || '').trim().slice(0, 200),
        teachingType: String(item.teachingType || '').trim().slice(0, 60),
        years,
        ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
      };
    })
    .filter((i) => i.moduleOrField.length > 0);
}

export function sanitizeSchoolTeaching(list: TeachingSchoolEntry[] | undefined): TeachingSchoolEntry[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => {
      const parsed = Number(item.years);
      const years = Number.isFinite(parsed) ? Math.max(0, Math.min(60, Math.round(parsed * 10) / 10)) : 0;
      return {
        id: String(item.id || '').trim().slice(0, 64) || makeRecordId('TSCH'),
        subject: String(item.subject || '').trim().slice(0, 200),
        years,
        ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
      };
    })
    .filter((i) => i.subject.length > 0);
}

export function sanitizeExternalTeaching(list: TeachingExternalEntry[] | undefined): TeachingExternalEntry[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => {
      const parsed = Number(item.years);
      const years = Number.isFinite(parsed) ? Math.max(0, Math.min(60, Math.round(parsed * 10) / 10)) : 0;
      return {
        id: String(item.id || '').trim().slice(0, 64) || makeRecordId('TEXT'),
        institution: String(item.institution || '').trim().slice(0, 200),
        moduleOrField: String(item.moduleOrField || '').trim().slice(0, 200),
        teachingType: String(item.teachingType || '').trim().slice(0, 60),
        years,
        ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
      };
    })
    .filter((i) => i.institution.length > 0 && i.moduleOrField.length > 0);
}

export async function saveStaffExpertise(params: {
  expertise: Omit<ExpertiseRecord, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'>;
  completion?: { completionPercent: number; missingSections: string[] };
}): Promise<ExpertiseRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan rekod.');
  }
  const staffId = params.expertise.staffId;
  const expPath = `expertise/${staffId}`;
  const sanitizeList = (arr: string[] | undefined, max: number) =>
    (arr || [])
      .map((s) => String(s).trim().slice(0, 160))
      .filter(Boolean)
      .slice(0, max);

  const safeCenterId = String(params.expertise.centerId || '').slice(0, 64);
  const safeDepartmentId = String(params.expertise.departmentId || '').slice(0, 64);
  const safeKeywords = sanitizeList(params.expertise.keywords, 30);
  const primaryExpertise = String(params.expertise.primaryExpertise || '').trim().slice(0, 160);
  const secondaryExpertise = String(params.expertise.secondaryExpertise || '').trim().slice(0, 160);

  const optionalLists: {
    iabTeachingList?: TeachingIabEntry[];
    schoolTeachingList?: TeachingSchoolEntry[];
    externalTeachingList?: TeachingExternalEntry[];
  } = {};
  if (params.expertise.iabTeachingList !== undefined) {
    optionalLists.iabTeachingList = sanitizeIabTeaching(params.expertise.iabTeachingList);
  }
  if (params.expertise.schoolTeachingList !== undefined) {
    optionalLists.schoolTeachingList = sanitizeSchoolTeaching(params.expertise.schoolTeachingList);
  }
  if (params.expertise.externalTeachingList !== undefined) {
    optionalLists.externalTeachingList = sanitizeExternalTeaching(params.expertise.externalTeachingList);
  }

  const expMutableFields = {
    centerId: safeCenterId,
    departmentId: safeDepartmentId,
    primaryExpertise,
    secondaryExpertise,
    specializations: sanitizeList(params.expertise.specializations, 20),
    researchAreas: sanitizeList(params.expertise.researchAreas, 20),
    teachingAreas: sanitizeList(params.expertise.teachingAreas, 20),
    trainingAreas: sanitizeList(params.expertise.trainingAreas, 20),
    keywords: safeKeywords,
    teachingExp: String(params.expertise.teachingExp || '').trim().slice(0, 1500),
    managementExp: String(params.expertise.managementExp || '').trim().slice(0, 1500),
    facilitatorExp: String(params.expertise.facilitatorExp || '').trim().slice(0, 1500),
    speakerExp: String(params.expertise.speakerExp || '').trim().slice(0, 1500),
    coachExp: String(params.expertise.coachExp || '').trim().slice(0, 1500),
    projectExp: String(params.expertise.projectExp || '').trim().slice(0, 1500),
    professionalExp: String(params.expertise.professionalExp || '').trim().slice(0, 1500),
    ...optionalLists,
    status: params.expertise.status === 'draft' ? ('draft' as const) : ('active' as const),
    updatedAt: serverTimestamp(),
    updatedBy: actorUid,
  };

  let op: OperationType = OperationType.WRITE;
  let existingDataForDiag: Record<string, unknown> | null = null;
  let writePayloadForDiag: Record<string, unknown> = expMutableFields;
  try {
    const expRef = doc(db, 'expertise', staffId);
    const existing = await getDocFromServer(expRef).catch(() => getDoc(expRef));
    let finalUid = String(params.expertise.uid || actorUid).slice(0, 128) || actorUid;
    if (existing.exists()) {
      op = OperationType.UPDATE;
      const existingData = existing.data() as Record<string, unknown>;
      existingDataForDiag = existingData;
      const isOwnerSaving = Boolean(params.expertise.uid) && params.expertise.uid === actorUid;
      const isClaimingUid =
        Boolean(params.expertise.uid) &&
        (existingData.uid === '' || (isOwnerSaving && existingData.uid !== actorUid));
      finalUid = String(isClaimingUid ? params.expertise.uid : existingData.uid || finalUid).slice(0, 128);
      writePayloadForDiag = isClaimingUid
        ? { uid: finalUid, ...expMutableFields }
        : expMutableFields;
      await updateDoc(expRef, writePayloadForDiag);
    } else {
      op = OperationType.CREATE;
      writePayloadForDiag = {
        id: staffId,
        staffId,
        uid: finalUid,
        ...expMutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      };
      await setDoc(expRef, writePayloadForDiag);
    }

    const profileRef = doc(db, 'staff_profiles', staffId);
    const profileSnap = await getDoc(profileRef).catch(() => null);
    if (profileSnap && profileSnap.exists()) {
      const profileUpdate: Record<string, unknown> = {
        primaryExpertise,
        secondaryExpertise,
        expertiseKeywords: safeKeywords,
        updatedAt: serverTimestamp(),
        updatedBy: actorUid,
      };
      if (params.completion) {
        profileUpdate.completionPercent = Math.max(
          0,
          Math.min(100, Math.round(Number(params.completion.completionPercent) || 0))
        );
        profileUpdate.missingSections = sanitizeList(params.completion.missingSections, 12);
      }
      await updateDoc(profileRef, profileUpdate).catch(() => {});
    }

    await logAudit({
      actionType: 'UPDATE_STAFF_EXPERTISE',
      targetType: 'expertise',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini pengalaman mengajar (${(optionalLists.iabTeachingList || []).length} IAB, ${(optionalLists.schoolTeachingList || []).length} Sekolah, ${(optionalLists.externalTeachingList || []).length} Luar).`,
    });

    return {
      id: staffId,
      staffId,
      uid: finalUid,
      ...expMutableFields,
      createdBy: actorUid,
    };
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      try {
        const expRef = doc(db, 'expertise', staffId);
        const uSnap = await getDocFromServer(doc(db, 'users', actorUid)).catch(() => null);
        const uData = uSnap && uSnap.exists() ? (uSnap.data() as Record<string, unknown>) : null;
        const sSnap = await getDocFromServer(expRef).catch(() => null);
        const sData = sSnap && sSnap.exists() ? (sSnap.data() as Record<string, unknown>) : existingDataForDiag;
        const expectedExpKeys = [
          'id', 'staffId', 'uid', 'centerId', 'departmentId', 'primaryExpertise', 'secondaryExpertise',
          'specializations', 'researchAreas', 'teachingAreas', 'trainingAreas', 'keywords',
          'teachingExp', 'managementExp', 'facilitatorExp', 'speakerExp', 'coachExp',
          'projectExp', 'professionalExp', 'status', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
        ];
        const allowedExpKeys = [
          ...expectedExpKeys,
          'iabTeachingList', 'schoolTeachingList', 'externalTeachingList',
        ];
        const summarizeVal = (v: unknown) => {
          if (Array.isArray(v)) {
            const first = v[0];
            let firstFields: Record<string, unknown> | null = null;
            if (first && typeof first === 'object') {
              firstFields = {};
              for (const [fk, fv] of Object.entries(first as Record<string, unknown>)) {
                if (typeof fv === 'string') {
                  firstFields[fk] = {
                    t: 's',
                    len: fv.length,
                    bytes: new TextEncoder().encode(fv).length,
                  };
                } else if (typeof fv === 'number') {
                  firstFields[fk] = { t: Number.isInteger(fv) ? 'int' : 'float', val: fv, finite: Number.isFinite(fv) };
                } else {
                  firstFields[fk] = { t: fv === null ? 'null' : typeof fv };
                }
              }
            }
            return {
              t: 'list',
              len: v.length,
              firstType: first === null ? 'null' : typeof first,
              firstKeys: first && typeof first === 'object' ? Object.keys(first as Record<string, unknown>) : null,
              firstFields,
            };
          }
          if (typeof v === 'string') return { t: 's', len: v.length };
          if (typeof v === 'boolean' || typeof v === 'number') return { t: typeof v, val: v };
          return { t: v === null ? 'null' : typeof v };
        };

        let minUpdateProbe: string | null = null;
        const failingFields: Record<string, string> = {};
        const failingFieldStats: Record<string, unknown> = {};
        if (op === OperationType.UPDATE) {
          try {
            await updateDoc(expRef, { updatedAt: serverTimestamp(), updatedBy: actorUid });
            minUpdateProbe = 'ok';
          } catch (e: unknown) {
            minUpdateProbe = e instanceof Error ? e.message : String(e);
          }
          if (minUpdateProbe === 'ok') {
            for (const [k, v] of Object.entries(writePayloadForDiag)) {
              if (k === 'updatedAt' || k === 'updatedBy') continue;
              try {
                await updateDoc(expRef, {
                  [k]: v,
                  updatedAt: serverTimestamp(),
                  updatedBy: actorUid,
                });
              } catch (e: unknown) {
                failingFields[k] = e instanceof Error ? e.message : String(e);
                failingFieldStats[k] = summarizeVal(v);
              }
            }
          }
        }

        const sKeys = sData ? Object.keys(sData) : [];
        const existingFieldStats = sData
          ? {
              centerId: summarizeVal(sData.centerId),
              departmentId: summarizeVal(sData.departmentId),
              primaryExpertise: summarizeVal(sData.primaryExpertise),
              secondaryExpertise: summarizeVal(sData.secondaryExpertise),
              status: summarizeVal(sData.status),
              createdAtType: sData.createdAt === null ? 'null' : typeof sData.createdAt,
              updatedAtType: sData.updatedAt === null ? 'null' : typeof sData.updatedAt,
              specializations: summarizeVal(sData.specializations),
              researchAreas: summarizeVal(sData.researchAreas),
              teachingAreas: summarizeVal(sData.teachingAreas),
              trainingAreas: summarizeVal(sData.trainingAreas),
              keywords: summarizeVal(sData.keywords),
              iabTeachingList: 'iabTeachingList' in sData ? summarizeVal(sData.iabTeachingList) : 'absent',
              schoolTeachingList: 'schoolTeachingList' in sData ? summarizeVal(sData.schoolTeachingList) : 'absent',
              externalTeachingList: 'externalTeachingList' in sData ? summarizeVal(sData.externalTeachingList) : 'absent',
            }
          : null;

        const diag = JSON.stringify({
          op,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
          payloadKeysCount: Object.keys(writePayloadForDiag).length,
          userGate: uData
            ? {
                status: uData.status,
                role: uData.role,
                isAdmin: uData.isAdmin,
                staffIdMatches: uData.staffId === staffId,
              }
            : { fetched: false },
          existingGate: sData
            ? {
                uidMatchesActor: sData.uid === actorUid,
                uidIsEmpty: sData.uid === '',
                idMatchesStaffId: sData.id === staffId,
                staffIdMatches: sData.staffId === staffId,
                hasCreatedAt: 'createdAt' in sData,
                createdByLen: typeof sData.createdBy === 'string' ? sData.createdBy.length : null,
                missingKeys: expectedExpKeys.filter((k) => !sKeys.includes(k)),
                extraKeys: sKeys.filter((k) => !allowedExpKeys.includes(k)),
              }
            : null,
          minUpdateProbe,
          failingFields,
          failingFieldStats,
          existingFieldStats,
        });
        handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), op, expPath);
      } catch (diagThrow) {
        if (diagThrow !== err) throw diagThrow;
      }
    }
    handleFirestoreError(err, op, expPath);
  }
}

// =========================================================
// FUNGSI 1, 2, 5, 6 (staff_functions/{staffId})
// =========================================================
export function sanitizeTrainings(list: TrainingRecord[]): TrainingRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: clipUtf8(item.id, 64) || makeRecordId('TRN'),
      moduleName: clipUtf8(item.moduleName, 200),
      role: clipUtf8(item.role, 80),
      year: clipUtf8(item.year, 16),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.moduleName.length > 0);
}

export function sanitizeProgramManagements(list: ProgramManagementRecord[]): ProgramManagementRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: clipUtf8(item.id, 64) || makeRecordId('PRG'),
      programName: clipUtf8(item.programName, 200),
      centerId: clipUtf8(item.centerId, 64),
      centerName: clipUtf8(item.centerName, 160),
      departmentId: clipUtf8(item.departmentId, 64),
      departmentName: clipUtf8(item.departmentName, 160),
      role: clipUtf8(item.role, 80),
      year: clipUtf8(item.year, 16),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.programName.length > 0);
}

export function sanitizeConsultations(list: ConsultationRecord[]): ConsultationRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: clipUtf8(item.id, 64) || makeRecordId('CON'),
      title: clipUtf8(item.title, 240),
      organization: clipUtf8(item.organization, 200),
      consultationType: clipUtf8(item.consultationType, 100),
      role: clipUtf8(item.role, 80),
      ...(item.level ? { level: clipUtf8(item.level, 100) } : {}),
      year: clipUtf8(item.year, 16),
      impact: clipUtf8(item.impact, 500),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.title.length > 0);
}

export function sanitizeNpqelSupervisions(list: NpqelSupervisionRecord[]): NpqelSupervisionRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: clipUtf8(item.id, 64) || makeRecordId('NPQ'),
      participantName: clipUtf8(item.participantName, 160),
      participantClass: clipUtf8(item.participantClass, 80),
      year: clipUtf8(item.year, 16),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.participantName.length > 0);
}

export function sanitizeProgramEvaluations(list: ProgramEvaluationRecord[]): ProgramEvaluationRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => {
      const parsed = Number(item.score);
      const bounded = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed * 10) / 10)) : 0;
      return {
        id: clipUtf8(item.id, 64) || makeRecordId('EVA'),
        programName: clipUtf8(item.programName, 200),
        centerName: clipUtf8(item.centerName, 200),
        role: clipUtf8(item.role, 80),
        year: clipUtf8(item.year, 16),
        score: bounded,
        ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
      };
    })
    .filter((i) => i.programName.length > 0);
}

export function sanitizeThinkTankEntries(list: ThinkTankRecord[]): ThinkTankRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: clipUtf8(item.id, 64) || makeRecordId('THK'),
      committeeName: clipUtf8(item.committeeName, 240),
      level: clipUtf8(item.level, 100),
      role: clipUtf8(item.role, 80),
      focusArea: clipUtf8(item.focusArea, 240),
      year: clipUtf8(item.year, 16),
      activeStatus: clipUtf8(item.activeStatus, 60) || 'Aktif',
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.committeeName.length > 0);
}

const PROGRAM_EVAL_MARKER = '__PROGRAM_EVAL__';

export function normalizeStaffFunctionsRecord(raw: StaffFunctionsRecord): StaffFunctionsRecord {
  const allPrograms = Array.isArray(raw.programManagements) ? raw.programManagements : [];
  const regularPrograms = sanitizeProgramManagements(
    allPrograms.filter((p) => p.centerId !== PROGRAM_EVAL_MARKER && p.departmentId !== PROGRAM_EVAL_MARKER)
  );
  const decodedEvaluations: ProgramEvaluationRecord[] = allPrograms
    .filter((p) => p.centerId === PROGRAM_EVAL_MARKER || p.departmentId === PROGRAM_EVAL_MARKER)
    .map((p) => {
      const parsed = Number(p.departmentName);
      const bounded = Number.isFinite(parsed) ? Math.max(0, Math.min(100, Math.round(parsed * 10) / 10)) : 0;
      return {
        id: String(p.id || '').trim().slice(0, 64) || makeRecordId('EVA'),
        programName: String(p.programName || '').trim().slice(0, 200),
        centerName: String(p.centerName || '').trim().slice(0, 160),
        role: String(p.role || '').trim().slice(0, 80),
        year: String(p.year || '').trim().slice(0, 16),
        score: bounded,
        ...(p.updatedAt ? { updatedAt: String(p.updatedAt).trim().slice(0, 48) } : {}),
      };
    })
    .filter((e) => e.programName.length > 0);
  const legacyEvaluations = sanitizeProgramEvaluations(
    Array.isArray(raw.programEvaluations) ? raw.programEvaluations : []
  );
  const mergedMap = new Map<string, ProgramEvaluationRecord>();
  for (const ev of legacyEvaluations) mergedMap.set(ev.id, ev);
  for (const ev of decodedEvaluations) mergedMap.set(ev.id, ev);
  return {
    ...raw,
    programManagements: regularPrograms,
    programEvaluations: Array.from(mergedMap.values()),
  };
}

export async function getStaffFunctions(staffId: string): Promise<StaffFunctionsRecord | null> {
  const path = `staff_functions/${staffId}`;
  try {
    const snap = await getDoc(doc(db, 'staff_functions', staffId));
    return snap.exists() ? normalizeStaffFunctionsRecord(snap.data() as StaffFunctionsRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getAllStaffFunctionsForScope(user: UserAccount): Promise<StaffFunctionsRecord[]> {
  const col = collection(db, 'staff_functions');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => normalizeStaffFunctionsRecord(d.data() as StaffFunctionsRecord));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_functions');
  }
}

export async function getAllPublicationsForScope(user: UserAccount): Promise<Publication[]> {
  const col = collection(db, 'publications');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  try {
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Publication)
      .filter((p) => p.status === 'active');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publications');
  }
}

export async function getAllTeachingExperiencesForScope(
  user: UserAccount
): Promise<TeachingExperienceRecord[]> {
  const col = collection(db, 'teaching_experiences');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TeachingExperienceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'teaching_experiences');
  }
}

export async function getAllAchievementsForScope(
  user: UserAccount
): Promise<StaffAchievementsRecord[]> {
  const col = collection(db, 'staff_achievements');
  let q;
  if (user.isAdmin) q = query(col);
  else if (user.role === 'L1' && user.centerId) q = query(col, where('centerId', '==', user.centerId));
  else if (user.role === 'L2' && user.departmentId) q = query(col, where('departmentId', '==', user.departmentId));
  else if (user.role === 'L3' || user.role === 'L4') q = query(col, where('status', '==', 'active'));
  else q = query(col, where('uid', '==', user.uid));

  try {
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffAchievementsRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_achievements');
  }
}

export async function saveStaffFunctions(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  trainings: TrainingRecord[];
  programManagements: ProgramManagementRecord[];
  consultations: ConsultationRecord[];
  npqelSupervisions: NpqelSupervisionRecord[];
  programEvaluations: ProgramEvaluationRecord[];
  thinkTankEntries: ThinkTankRecord[];
}): Promise<StaffFunctionsRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan rekod fungsi.');
  }
  const staffId = params.staffId;
  const path = `staff_functions/${staffId}`;
  const safeCenterId = clipUtf8(params.centerId, 64);
  const safeDepartmentId = clipUtf8(params.departmentId, 64);
  const safeTrainings = sanitizeTrainings(params.trainings);
  const safePrograms = sanitizeProgramManagements(params.programManagements).filter(
    (p) => p.centerId !== PROGRAM_EVAL_MARKER && p.departmentId !== PROGRAM_EVAL_MARKER
  );
  const safeConsultations = sanitizeConsultations(params.consultations);
  const safeNpqel = sanitizeNpqelSupervisions(params.npqelSupervisions);
  const safeEvaluations = sanitizeProgramEvaluations(params.programEvaluations);
  const safeThinkTanks = sanitizeThinkTankEntries(params.thinkTankEntries);
  let op: OperationType = OperationType.WRITE;
  let existingDataForDiag: Record<string, unknown> | null = null;
  let writePayloadForDiag: Record<string, unknown> = {};
  try {
    const ref = doc(db, 'staff_functions', staffId);
    const existing = await getDocFromServer(ref).catch(() => getDoc(ref));
    const existingData = existing.exists()
      ? (existing.data() as Record<string, unknown>)
      : null;
    const prevDocIso = existingData
      ? toIsoTimestamp(existingData.updatedAt ?? existingData.createdAt)
      : '';
    const nowIso = new Date().toISOString();
    const existingNorm = existingData
      ? normalizeStaffFunctionsRecord(existingData as unknown as StaffFunctionsRecord)
      : null;

    const frozenTrainings = freezeSubItemTimestamps(
      safeTrainings,
      existingNorm?.trainings,
      prevDocIso,
      nowIso,
      (x) => x.id
    );
    const frozenPrograms = freezeSubItemTimestamps(
      safePrograms,
      existingNorm?.programManagements,
      prevDocIso,
      nowIso,
      (x) => x.id
    );
    const frozenConsultations = freezeSubItemTimestamps(
      safeConsultations,
      existingNorm?.consultations,
      prevDocIso,
      nowIso,
      (x) => x.id
    );
    const frozenNpqel = freezeSubItemTimestamps(
      safeNpqel,
      existingNorm?.npqelSupervisions,
      prevDocIso,
      nowIso,
      (x) => x.id
    );
    const frozenEvaluations = freezeSubItemTimestamps(
      safeEvaluations,
      existingNorm?.programEvaluations,
      prevDocIso,
      nowIso,
      (x) => x.id
    );
    const frozenThinkTanks = freezeSubItemTimestamps(
      safeThinkTanks,
      existingNorm?.thinkTankEntries,
      prevDocIso,
      nowIso,
      (x) => x.id
    );

    const encodedEvaluations: ProgramManagementRecord[] = frozenEvaluations.map((ev) => ({
      id: ev.id,
      programName: clipUtf8(ev.programName, 200),
      centerId: PROGRAM_EVAL_MARKER,
      centerName: clipUtf8(ev.centerName, 160),
      departmentId: PROGRAM_EVAL_MARKER,
      departmentName: String(ev.score),
      role: clipUtf8(ev.role, 80),
      year: clipUtf8(ev.year, 16),
      ...(ev.updatedAt ? { updatedAt: clipUtf8(ev.updatedAt, 48) } : {}),
    }));
    const storedPrograms = [...frozenPrograms, ...encodedEvaluations].slice(0, 100);

    const mutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      trainings: frozenTrainings,
      programManagements: storedPrograms,
      consultations: frozenConsultations,
      npqelSupervisions: frozenNpqel,
      programEvaluations: [] as ProgramEvaluationRecord[],
      thinkTankEntries: frozenThinkTanks,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };

    let finalUid = String(params.uid || actorUid).slice(0, 128) || actorUid;
    if (existing.exists() && existingData) {
      op = OperationType.UPDATE;
      existingDataForDiag = existingData;
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingData.uid === '' || (isOwnerSaving && existingData.uid !== actorUid));
      finalUid = String(isClaimingUid ? params.uid : existingData.uid || finalUid).slice(0, 128);
      writePayloadForDiag = isClaimingUid ? { uid: finalUid, ...mutableFields } : mutableFields;
      await updateDoc(ref, writePayloadForDiag);
    } else {
      op = OperationType.CREATE;
      writePayloadForDiag = {
        id: staffId,
        staffId,
        uid: finalUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      };
      await setDoc(ref, writePayloadForDiag);
    }

    await logAudit({
      actionType: 'UPDATE_STAFF_FUNCTIONS',
      targetType: 'staff_functions',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini rekod fungsi (${frozenTrainings.length} latihan, ${frozenPrograms.length} pengurusan program, ${frozenConsultations.length} konsultasi, ${frozenNpqel.length + frozenEvaluations.length} pentaksiran, ${frozenThinkTanks.length} pemikir).`,
    });

    return {
      id: staffId,
      staffId,
      uid: finalUid,
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      trainings: frozenTrainings,
      programManagements: frozenPrograms,
      consultations: frozenConsultations,
      npqelSupervisions: frozenNpqel,
      programEvaluations: frozenEvaluations,
      thinkTankEntries: frozenThinkTanks,
      status: 'active',
      createdAt: existingData?.createdAt ?? nowIso,
      updatedAt: existingData?.updatedAt ?? existingData?.createdAt ?? nowIso,
      createdBy: actorUid,
      updatedBy: actorUid,
    };
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      try {
        const ref = doc(db, 'staff_functions', staffId);
        const uSnap = await getDocFromServer(doc(db, 'users', actorUid)).catch(() => null);
        const uData = uSnap && uSnap.exists() ? (uSnap.data() as Record<string, unknown>) : null;
        const sSnap = await getDocFromServer(ref).catch(() => null);
        const sData = sSnap && sSnap.exists() ? (sSnap.data() as Record<string, unknown>) : existingDataForDiag;
        const summarizeVal = (v: unknown) => {
          if (Array.isArray(v)) {
            const first = v[0];
            let firstFields: Record<string, unknown> | null = null;
            if (first && typeof first === 'object') {
              firstFields = {};
              for (const [fk, fv] of Object.entries(first as Record<string, unknown>)) {
                firstFields[fk] =
                  typeof fv === 'string'
                    ? { t: 's', len: fv.length }
                    : typeof fv === 'number'
                      ? { t: Number.isInteger(fv) ? 'int' : 'float', val: fv, finite: Number.isFinite(fv) }
                      : { t: fv === null ? 'null' : typeof fv };
              }
            }
            return {
              t: 'list',
              len: v.length,
              firstKeys: first && typeof first === 'object' ? Object.keys(first as Record<string, unknown>) : null,
              firstFields,
            };
          }
          if (typeof v === 'string') return { t: 's', len: v.length };
          return { t: v === null ? 'null' : typeof v };
        };

        let minUpdateProbe: string | null = null;
        const failingFields: Record<string, string> = {};
        const failingFieldStats: Record<string, unknown> = {};
        if (op === OperationType.UPDATE) {
          try {
            await updateDoc(ref, { updatedAt: serverTimestamp(), updatedBy: actorUid });
            minUpdateProbe = 'ok';
          } catch (e: unknown) {
            minUpdateProbe = e instanceof Error ? e.message : String(e);
          }
          if (minUpdateProbe === 'ok') {
            for (const [k, v] of Object.entries(writePayloadForDiag)) {
              if (k === 'updatedAt' || k === 'updatedBy') continue;
              try {
                await updateDoc(ref, {
                  [k]: v,
                  updatedAt: serverTimestamp(),
                  updatedBy: actorUid,
                });
              } catch (e: unknown) {
                failingFields[k] = e instanceof Error ? e.message : String(e);
                failingFieldStats[k] = summarizeVal(v);
              }
            }
          }
        }

          let evalSubProbes: Record<string, string> | null = null;
          if (failingFields.programEvaluations && safeEvaluations.length > 0) {
            evalSubProbes = {};
            const firstEval = safeEvaluations[0];
            const prevEvals = Array.isArray(sData?.programEvaluations) ? sData.programEvaluations : [];
            const prevPrgs = Array.isArray(sData?.programManagements) ? sData.programManagements : [];
            const { score: _omitScore, ...withoutScore } = firstEval;
            const probeCases: Array<{ name: string; field: 'programEvaluations' | 'programManagements'; val: unknown[]; restore: unknown[] }> = [
              { name: 'evalFloatScore', field: 'programEvaluations', val: [{ ...firstEval, score: 87.5 }], restore: prevEvals },
              { name: 'evalStringScore', field: 'programEvaluations', val: [{ ...firstEval, score: String(firstEval.score) }], restore: prevEvals },
              { name: 'evalNoScore', field: 'programEvaluations', val: [withoutScore], restore: prevEvals },
              { name: 'evalMinimal', field: 'programEvaluations', val: [{ id: firstEval.id, programName: firstEval.programName }], restore: prevEvals },
              {
                name: 'evalOldKeysFloat',
                field: 'programEvaluations',
                val: [{
                  id: firstEval.id,
                  programName: firstEval.programName,
                  centerId: safeCenterId || 'CTR-01',
                  centerName: firstEval.centerName,
                  departmentId: safeDepartmentId || 'DEPT-01',
                  departmentName: 'Jabatan',
                  role: firstEval.role,
                  year: firstEval.year,
                  score: 87.5,
                }],
                restore: prevEvals,
              },
              {
                name: 'evalOldKeysInt',
                field: 'programEvaluations',
                val: [{
                  id: firstEval.id,
                  programName: firstEval.programName,
                  centerId: safeCenterId || 'CTR-01',
                  centerName: firstEval.centerName,
                  departmentId: safeDepartmentId || 'DEPT-01',
                  departmentName: 'Jabatan',
                  role: firstEval.role,
                  year: firstEval.year,
                  score: 87,
                }],
                restore: prevEvals,
              },
              {
                name: 'prgNonEmpty',
                field: 'programManagements',
                val: [{
                  id: 'PRG-PROBE-01',
                  programName: 'Probe Program',
                  centerId: safeCenterId,
                  centerName: firstEval.centerName,
                  departmentId: safeDepartmentId,
                  departmentName: '',
                  role: firstEval.role,
                  year: firstEval.year,
                }],
                restore: prevPrgs,
              },
            ];
            for (const pc of probeCases) {
              try {
                await updateDoc(ref, {
                  [pc.field]: pc.val,
                  updatedAt: serverTimestamp(),
                  updatedBy: actorUid,
                });
                evalSubProbes[pc.name] = 'ok';
                await updateDoc(ref, {
                  [pc.field]: pc.restore,
                  updatedAt: serverTimestamp(),
                  updatedBy: actorUid,
                }).catch(() => undefined);
              } catch (e: unknown) {
                evalSubProbes[pc.name] = e instanceof Error ? e.message : String(e);
              }
            }
          }

        const expectedKeys = [
          'id', 'staffId', 'uid', 'centerId', 'departmentId',
          'trainings', 'programManagements', 'consultations',
          'npqelSupervisions', 'programEvaluations', 'thinkTankEntries',
          'status', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy',
        ];
        const sKeys = sData ? Object.keys(sData) : [];
        const existingFieldStats = sData
          ? {
              centerId: summarizeVal(sData.centerId),
              departmentId: summarizeVal(sData.departmentId),
              status: summarizeVal(sData.status),
              trainings: summarizeVal(sData.trainings),
              programManagements: summarizeVal(sData.programManagements),
              consultations: summarizeVal(sData.consultations),
              npqelSupervisions: summarizeVal(sData.npqelSupervisions),
              programEvaluations: summarizeVal(sData.programEvaluations),
              thinkTankEntries: summarizeVal(sData.thinkTankEntries),
            }
          : null;
        const diag = JSON.stringify({
          op,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
          paramsUidMatchesActor: params.uid === actorUid,
          userGate: uData
            ? {
                status: uData.status,
                role: uData.role,
                isAdmin: uData.isAdmin,
                staffIdMatches: uData.staffId === staffId,
              }
            : { fetched: false },
          existingGate: sData
            ? {
                uidMatchesActor: sData.uid === actorUid,
                uidIsEmpty: sData.uid === '',
                idMatchesStaffId: sData.id === staffId,
                staffIdMatches: sData.staffId === staffId,
                hasCreatedAt: 'createdAt' in sData,
                createdByLen: typeof sData.createdBy === 'string' ? sData.createdBy.length : null,
                missingKeys: expectedKeys.filter((k) => !sKeys.includes(k)),
                extraKeys: sKeys.filter((k) => !expectedKeys.includes(k)),
              }
            : null,
          existingFieldStats,
          minUpdateProbe,
          failingFields,
          failingFieldStats,
          evalSubProbes,
        });
        handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), op, path);
      } catch (diagThrow) {
        if (diagThrow !== err) throw diagThrow;
      }
    }
    handleFirestoreError(err, op, path);
  }
}

// =========================================================
// PENCAPAIAN PEGAWAI (staff_achievements/{staffId})
// =========================================================
export function sanitizeApcAwards(list: ApcAwardRecord[]): ApcAwardRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: String(item.id || '').trim().slice(0, 64) || makeRecordId('APC'),
      awardName: String(item.awardName || '').trim().slice(0, 160),
      year: String(item.year || '').trim().slice(0, 16),
      certificateId: String(item.certificateId || '').trim().slice(0, 128),
      certificateTitle: String(item.certificateTitle || '').trim().slice(0, 200),
      certificateDriveFileId: String(item.certificateDriveFileId || '').trim().slice(0, 200),
      fileName: String(item.fileName || '').trim().slice(0, 255),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.awardName.length > 0);
}

export function sanitizeInnovations(list: InnovationRecord[]): InnovationRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: String(item.id || '').trim().slice(0, 64) || makeRecordId('INV'),
      projectName: String(item.projectName || '').trim().slice(0, 240),
      innovationType: String(item.innovationType || '').trim().slice(0, 80),
      role: String(item.role || '').trim().slice(0, 80),
      level: String(item.level || '').trim().slice(0, 80),
      recognition: String(item.recognition || '').trim().slice(0, 200),
      year: String(item.year || '').trim().slice(0, 16),
      evidenceUrl: String(item.evidenceUrl || '').trim().slice(0, 500),
      evidenceDriveFileId: String(item.evidenceDriveFileId || '').trim().slice(0, 200),
      evidenceFileName: String(item.evidenceFileName || '').trim().slice(0, 255),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.projectName.length > 0);
}

export function sanitizeAchievementResearch(
  list: AchievementResearchRecord[]
): AchievementResearchRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: String(item.id || '').trim().slice(0, 64) || makeRecordId('ACHR'),
      outputType: String(item.outputType || '').trim().slice(0, 80),
      title: String(item.title || '').trim().slice(0, 300),
      role: String(item.role || '').trim().slice(0, 80),
      publisherOrJournal: String(item.publisherOrJournal || '').trim().slice(0, 200),
      identifier: String(item.identifier || '').trim().slice(0, 120),
      year: String(item.year || '').trim().slice(0, 16),
      indexing: String(item.indexing || '').trim().slice(0, 80),
      field: String(item.field || '').trim().slice(0, 160),
      url: String(item.url || '').trim().slice(0, 500),
      evidenceDriveFileId: String(item.evidenceDriveFileId || '').trim().slice(0, 200),
      evidenceFileName: String(item.evidenceFileName || '').trim().slice(0, 255),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.title.length > 0);
}

export function sanitizeOtherAchievements(
  list: OtherAchievementRecord[]
): OtherAchievementRecord[] {
  return (list || [])
    .slice(0, 100)
    .map((item) => ({
      id: String(item.id || '').trim().slice(0, 64) || makeRecordId('OTHA'),
      title: String(item.title || '').trim().slice(0, 240),
      achievementType: String(item.achievementType || '').trim().slice(0, 160),
      description: String(item.description || '').trim().slice(0, 500),
      role: String(item.role || '').trim().slice(0, 80),
      organization: String(item.organization || '').trim().slice(0, 200),
      level: String(item.level || '').trim().slice(0, 80),
      dateOrYear: String(item.dateOrYear || '').trim().slice(0, 64),
      impact: String(item.impact || '').trim().slice(0, 500),
      evidenceUrl: String(item.evidenceUrl || '').trim().slice(0, 500),
      evidenceDriveFileId: String(item.evidenceDriveFileId || '').trim().slice(0, 200),
      evidenceFileName: String(item.evidenceFileName || '').trim().slice(0, 255),
      notes: String(item.notes || '').trim().slice(0, 500),
      ...(item.updatedAt ? { updatedAt: clipUtf8(item.updatedAt, 48) } : {}),
    }))
    .filter((i) => i.title.length > 0);
}

export async function getStaffAchievements(
  staffId: string
): Promise<StaffAchievementsRecord | null> {
  const path = `staff_achievements/${staffId}`;
  try {
    const snap = await getDoc(doc(db, 'staff_achievements', staffId));
    return snap.exists() ? (snap.data() as StaffAchievementsRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveStaffAchievements(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  apcAwards: ApcAwardRecord[];
  innovations: InnovationRecord[];
  researchOutputs: AchievementResearchRecord[];
  otherAchievements: OtherAchievementRecord[];
}): Promise<StaffAchievementsRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan rekod pencapaian.');
  }
  const staffId = params.staffId;
  const path = `staff_achievements/${staffId}`;
  const safeCenterId = String(params.centerId || '').slice(0, 64);
  const safeDepartmentId = String(params.departmentId || '').slice(0, 64);
  const safeApc = sanitizeApcAwards(params.apcAwards);
  const safeInnovations = sanitizeInnovations(params.innovations);
  const safeResearch = sanitizeAchievementResearch(params.researchOutputs);
  const safeOthers = sanitizeOtherAchievements(params.otherAchievements);

  let op: OperationType = OperationType.WRITE;
  try {
    const ref = doc(db, 'staff_achievements', staffId);
    const existing = await getDocFromServer(ref).catch(() => getDoc(ref));
    const existingData = existing.exists()
      ? (existing.data() as Record<string, unknown>)
      : null;
    const prevDocIso = existingData
      ? toIsoTimestamp(existingData.updatedAt ?? existingData.createdAt)
      : '';
    const nowIso = new Date().toISOString();

    const frozenApc = freezeSubItemTimestamps(safeApc, existingData?.apcAwards, prevDocIso, nowIso, (x) => x.id);
    const frozenInnovations = freezeSubItemTimestamps(safeInnovations, existingData?.innovations, prevDocIso, nowIso, (x) => x.id);
    const frozenResearch = freezeSubItemTimestamps(safeResearch, existingData?.researchOutputs, prevDocIso, nowIso, (x) => x.id);
    const frozenOthers = freezeSubItemTimestamps(safeOthers, existingData?.otherAchievements, prevDocIso, nowIso, (x) => x.id);

    const mutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      apcAwards: frozenApc,
      innovations: frozenInnovations,
      researchOutputs: frozenResearch,
      otherAchievements: frozenOthers,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };

    let finalUid = String(params.uid || actorUid).slice(0, 128) || actorUid;
    if (existing.exists() && existingData) {
      op = OperationType.UPDATE;
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingData.uid === '' || (isOwnerSaving && existingData.uid !== actorUid));
      finalUid = String(isClaimingUid ? params.uid : existingData.uid || finalUid).slice(0, 128);
      await updateDoc(ref, isClaimingUid ? { uid: finalUid, ...mutableFields } : mutableFields);
    } else {
      op = OperationType.CREATE;
      await setDoc(ref, {
        id: staffId,
        staffId,
        uid: finalUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      });
    }

    const savedAch: StaffAchievementsRecord = {
      id: staffId,
      staffId,
      uid: finalUid,
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      apcAwards: frozenApc,
      innovations: frozenInnovations,
      researchOutputs: frozenResearch,
      otherAchievements: frozenOthers,
      status: 'active',
      createdAt: existingData?.createdAt ?? nowIso,
      updatedAt: existingData?.updatedAt ?? existingData?.createdAt ?? nowIso,
      createdBy: actorUid,
      updatedBy: actorUid,
    };

    await syncProfileCompletionForStaff(staffId, { staffAchievements: savedAch });

    await logAudit({
      actionType: 'UPDATE_STAFF_ACHIEVEMENTS',
      targetType: 'staff_achievements',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini rekod pencapaian (${frozenApc.length} APC, ${frozenInnovations.length} inovasi, ${frozenOthers.length} lain-lain).`,
    });

    return savedAch;
  } catch (err) {
    handleFirestoreError(err, op, path);
  }
}

export async function getTeachingExperience(
  staffId: string
): Promise<TeachingExperienceRecord | null> {
  const path = `teaching_experiences/${staffId}`;
  try {
    const snap = await getDoc(doc(db, 'teaching_experiences', staffId));
    return snap.exists() ? (snap.data() as TeachingExperienceRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveTeachingExperience(params: {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  iabTeachingList: TeachingIabEntry[];
  schoolTeachingList: TeachingSchoolEntry[];
  externalTeachingList: TeachingExternalEntry[];
}): Promise<TeachingExperienceRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula sebelum menyimpan rekod pengalaman mengajar.');
  }
  const staffId = params.staffId;
  const path = `teaching_experiences/${staffId}`;
  const safeCenterId = String(params.centerId || '').slice(0, 64);
  const safeDepartmentId = String(params.departmentId || '').slice(0, 64);
  const safeIab = sanitizeIabTeaching(params.iabTeachingList);
  const safeSchool = sanitizeSchoolTeaching(params.schoolTeachingList);
  const safeExternal = sanitizeExternalTeaching(params.externalTeachingList);

  let op: OperationType = OperationType.WRITE;
  try {
    const ref = doc(db, 'teaching_experiences', staffId);
    const existing = await getDocFromServer(ref).catch(() => getDoc(ref));
    const existingData = existing.exists()
      ? (existing.data() as Record<string, unknown>)
      : null;
    const prevDocIso = existingData
      ? toIsoTimestamp(existingData.updatedAt ?? existingData.createdAt)
      : '';
    const nowIso = new Date().toISOString();

    const frozenIab = freezeSubItemTimestamps(safeIab, existingData?.iabTeachingList, prevDocIso, nowIso, (x) => x.id);
    const frozenSchool = freezeSubItemTimestamps(safeSchool, existingData?.schoolTeachingList, prevDocIso, nowIso, (x) => x.id);
    const frozenExternal = freezeSubItemTimestamps(safeExternal, existingData?.externalTeachingList, prevDocIso, nowIso, (x) => x.id);

    const mutableFields = {
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      iabTeachingList: frozenIab,
      schoolTeachingList: frozenSchool,
      externalTeachingList: frozenExternal,
      status: 'active' as const,
      updatedAt: serverTimestamp(),
      updatedBy: actorUid,
    };

    let finalUid = String(params.uid || actorUid).slice(0, 128) || actorUid;
    let writePayloadForDiag: Record<string, unknown> = mutableFields;
    if (existing.exists() && existingData) {
      op = OperationType.UPDATE;
      const isOwnerSaving = Boolean(params.uid) && params.uid === actorUid;
      const isClaimingUid =
        Boolean(params.uid) &&
        (existingData.uid === '' || (isOwnerSaving && existingData.uid !== actorUid));
      finalUid = String(isClaimingUid ? params.uid : existingData.uid || finalUid).slice(0, 128);
      writePayloadForDiag = isClaimingUid ? { uid: finalUid, ...mutableFields } : mutableFields;
      await updateDoc(ref, writePayloadForDiag);
    } else {
      op = OperationType.CREATE;
      writePayloadForDiag = {
        id: staffId,
        staffId,
        uid: finalUid,
        ...mutableFields,
        createdAt: serverTimestamp(),
        createdBy: actorUid,
      };
      await setDoc(ref, writePayloadForDiag);
    }

    const savedTeach: TeachingExperienceRecord = {
      id: staffId,
      staffId,
      uid: finalUid,
      centerId: safeCenterId,
      departmentId: safeDepartmentId,
      iabTeachingList: frozenIab,
      schoolTeachingList: frozenSchool,
      externalTeachingList: frozenExternal,
      status: 'active',
      createdAt: existingData?.createdAt ?? nowIso,
      updatedAt: existingData?.updatedAt ?? existingData?.createdAt ?? nowIso,
      createdBy: actorUid,
      updatedBy: actorUid,
    };

    await syncProfileCompletionForStaff(staffId, { teachingExperience: savedTeach });

    await logAudit({
      actionType: 'UPDATE_TEACHING_EXPERIENCE',
      targetType: 'teaching_experiences',
      targetId: staffId,
      staffId,
      outcome: 'success',
      details: `Mengemas kini pengalaman mengajar (${frozenIab.length} IAB, ${frozenSchool.length} Sekolah, ${frozenExternal.length} Luar).`,
    });

    return savedTeach;
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      try {
        const uSnap = await getDocFromServer(doc(db, 'users', actorUid)).catch(() => null);
        const uData = uSnap && uSnap.exists() ? (uSnap.data() as Record<string, unknown>) : null;
        const summarizeFirst = (arr: unknown[]) => {
          const first = arr[0] as Record<string, unknown> | undefined;
          if (!first || typeof first !== 'object') return { len: arr.length, first: null };
          const fields: Record<string, unknown> = {};
          for (const [k, v] of Object.entries(first)) {
            fields[k] =
              typeof v === 'string'
                ? { t: 's', len: v.length }
                : typeof v === 'number'
                  ? { t: Number.isInteger(v) ? 'int' : 'float', val: v, finite: Number.isFinite(v) }
                  : { t: v === null ? 'null' : typeof v };
          }
          return { len: arr.length, keys: Object.keys(first), fields };
        };
        const diag = JSON.stringify({
          op,
          emailVerified: Boolean(auth.currentUser?.emailVerified),
          staffId,
          paramsUidMatchesActor: params.uid === actorUid,
          userGate: uData
            ? {
                status: uData.status,
                role: uData.role,
                isAdmin: uData.isAdmin,
                userStaffId: uData.staffId,
                staffIdMatches: uData.staffId === staffId,
              }
            : { fetched: false },
          listStats: {
            iab: summarizeFirst(safeIab),
            school: summarizeFirst(safeSchool),
            external: summarizeFirst(safeExternal),
          },
        });
        handleFirestoreError(new Error(`${baseMsg} [diag:${diag}]`), op, path);
      } catch (diagThrow) {
        if (diagThrow !== err) throw diagThrow;
      }
    }
    handleFirestoreError(err, op, path);
  }
}

export async function purgeLegacyUatRecords(): Promise<number> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) return 0;

  const [profSnap, expSnap, qualSnap] = await Promise.all([
    getDocs(collection(db, 'staff_profiles')),
    getDocs(collection(db, 'expertise')),
    getDocs(collection(db, 'qualifications')),
  ]);

  const uatProfIds = profSnap.docs
    .map((d) => d.id)
    .filter((id) => id.startsWith('IAB-UAT-'));
  const uatExpIds = expSnap.docs
    .map((d) => d.id)
    .filter((id) => id.startsWith('IAB-UAT-'));
  const uatQualIds = qualSnap.docs
    .filter((d) => {
      const data = d.data() as Partial<Qualification>;
      return String(data.staffId || '').startsWith('IAB-UAT-');
    })
    .map((d) => d.id);

  const batch = writeBatch(db);
  for (const id of uatProfIds) batch.delete(doc(db, 'staff_profiles', id));
  for (const id of uatExpIds) batch.delete(doc(db, 'expertise', id));
  for (const id of uatQualIds) batch.delete(doc(db, 'qualifications', id));
  const totalRemoved = uatProfIds.length + uatExpIds.length + uatQualIds.length;
  if (totalRemoved > 0) {
    await batch.commit();
    await logAudit({
      actionType: 'PURGE_UAT_DUMMY_DATA',
      targetType: 'staff_profiles',
      targetId: 'UAT_CLEANUP',
      outcome: 'success',
      details: `Membersihkan ${uatProfIds.length} profil dummy IAB-UAT-* dan rekod berkaitan.`,
    });
  }
  return uatProfIds.length;
}

export async function adminDeleteUserAccountAndData(
  targetUser: Pick<UserAccount, 'uid' | 'email' | 'displayName' | 'staffId' | 'invitationId'>
): Promise<{
  deletedDocsCount: number;
  driveFilesDeleted: number;
  staffIdsCleaned: string[];
}> {
  const actor = auth.currentUser;
  if (!actor) {
    throw new Error('Sesi pentadbir tidak ditemui. Sila log masuk semula.');
  }

  const targetUid = String(targetUser.uid || '').trim();
  if (!targetUid) {
    throw new Error('UID pengguna tidak sah.');
  }
  if (targetUid === actor.uid) {
    throw new Error('Pentadbir tidak dibenarkan memadam akaun sendiri.');
  }

  const isValidDocId = (id: string) => /^[a-zA-Z0-9_-]{1,128}$/.test(id);

  // Fetch authoritative user doc so we do not miss recently updated staffId/email/invitationId
  const userDocRef = doc(db, 'users', targetUid);
  const userSnap = await getDoc(userDocRef).catch(() => null);
  const freshUser = userSnap && userSnap.exists() ? (userSnap.data() as Partial<UserAccount>) : null;

  const normalizedEmail = String(freshUser?.email || targetUser.email || '')
    .trim()
    .toLowerCase();
  if (normalizedEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    throw new Error('Akaun Pentadbir Utama sistem tidak boleh dipadam.');
  }

  const otherUsersWithSameEmailSnap = normalizedEmail
    ? await getDocs(query(collection(db, 'users'), where('email', '==', normalizedEmail))).catch(() => null)
    : null;
  const otherUsersWithSameEmail =
    otherUsersWithSameEmailSnap?.docs
      .filter((d) => d.id !== targetUid)
      .map((d) => d.data() as Partial<UserAccount>) || [];
  const hasOtherUserForEmail = otherUsersWithSameEmail.length > 0;
  const protectedStaffIds = new Set(
    otherUsersWithSameEmail.map((u) => String(u.staffId || '').trim()).filter(Boolean)
  );

  const staffIdSet = new Set<string>();
  const rawStaffIds = [
    String(freshUser?.staffId || '').trim(),
    String(targetUser.staffId || '').trim(),
  ];
  for (const sid of rawStaffIds) {
    if (sid && isValidDocId(sid) && !protectedStaffIds.has(sid)) staffIdSet.add(sid);
  }

  const deleteMap = new Map<string, DocumentReference>();
  const driveFileIds = new Set<string>();

  const collectDriveId = (val: unknown) => {
    const fid = typeof val === 'string' ? val.trim() : '';
    if (fid && /^[a-zA-Z0-9_-]{10,}$/.test(fid)) {
      driveFileIds.add(fid);
    }
  };

  const addDeleteRef = (ref: DocumentReference) => {
    deleteMap.set(ref.path, ref);
  };

  try {
    // Discover any staff_profiles linked by uid or matching officialEmail (without touching another uid)
    const [profByUidSnap, profByEmailSnap] = await Promise.all([
      getDocs(query(collection(db, 'staff_profiles'), where('uid', '==', targetUid))).catch(() => null),
      normalizedEmail && !hasOtherUserForEmail
        ? getDocs(query(collection(db, 'staff_profiles'), where('officialEmail', '==', normalizedEmail))).catch(
            () => null
          )
        : Promise.resolve(null),
    ]);

    profByUidSnap?.docs.forEach((d) => {
      const sid = String((d.data() as Partial<StaffProfile>).staffId || d.id || '').trim();
      if (protectedStaffIds.has(sid)) return;
      addDeleteRef(d.ref);
      if (isValidDocId(d.id)) staffIdSet.add(d.id);
      if (sid && isValidDocId(sid)) staffIdSet.add(sid);
    });

    profByEmailSnap?.docs.forEach((d) => {
      const data = d.data() as Partial<StaffProfile>;
      const sid = String(data.staffId || d.id || '').trim();
      if (protectedStaffIds.has(sid)) return;
      if (!data.uid || data.uid === targetUid) {
        addDeleteRef(d.ref);
        if (isValidDocId(d.id)) staffIdSet.add(d.id);
        if (sid && isValidDocId(sid)) staffIdSet.add(sid);
      }
    });

    const staffIds = Array.from(staffIdSet);

    // 1. User account document & email_registry (only delete email_registry if no other user holds this email)
    if (isValidDocId(targetUid)) {
      addDeleteRef(userDocRef);
    }
    if (normalizedEmail && !hasOtherUserForEmail) {
      const emailHash = await sha256Hex(normalizedEmail);
      if (isValidDocId(emailHash)) {
        addDeleteRef(doc(db, 'email_registry', emailHash));
      }
    }

    // 2. Invitations linked by invitationId, hashed email, claimedByUid, email, or staffId
    const inviteIds = new Set<string>();
    const rawInvId = String(freshUser?.invitationId || targetUser.invitationId || '').trim();
    if (rawInvId && isValidDocId(rawInvId) && !hasOtherUserForEmail) inviteIds.add(rawInvId);
    if (normalizedEmail && !hasOtherUserForEmail) {
      const hashedInvId = await sha256Hex(normalizedEmail);
      if (isValidDocId(hashedInvId)) inviteIds.add(hashedInvId);
    }
    for (const invId of inviteIds) {
      addDeleteRef(doc(db, 'invitations', invId));
    }

    const invitationQueries = [
      getDocs(query(collection(db, 'invitations'), where('claimedByUid', '==', targetUid))).catch(() => null),
      normalizedEmail && !hasOtherUserForEmail
        ? getDocs(query(collection(db, 'invitations'), where('email', '==', normalizedEmail))).catch(() => null)
        : Promise.resolve(null),
      ...staffIds.map((sid) =>
        getDocs(query(collection(db, 'invitations'), where('staffId', '==', sid))).catch(() => null)
      ),
    ];
    const invitationSnaps = await Promise.all(invitationQueries);
    invitationSnaps.forEach((snap) => {
      snap?.docs.forEach((d) => {
        const inv = d.data() as Partial<UserInvitation>;
        if (!hasOtherUserForEmail || inv.claimedByUid === targetUid) {
          addDeleteRef(d.ref);
        }
      });
    });

    // 3. Staff-ID-keyed collections + staff_profiles/*/private subcollection
    const staffKeyedCollections = [
      'staff_profiles',
      'expertise',
      'competencies',
      'digital_expertise',
      'iab_competencies',
      'staff_functions',
      'staff_achievements',
      'teaching_experiences',
      'profile_photos',
    ] as const;

    const inspectDocForDriveFiles = (colName: string, data: Record<string, unknown>) => {
      if (colName === 'profile_photos') {
        collectDriveId(data.originalDriveFileId);
        collectDriveId(data.displayDriveFileId);
      } else if (colName === 'digital_expertise') {
        const de = data as Partial<DigitalExpertiseRecord>;
        de.entries?.forEach((entry) => entry.evidences?.forEach((ev) => collectDriveId(ev.driveFileId)));
      } else if (colName === 'staff_achievements') {
        const ach = data as Partial<StaffAchievementsRecord>;
        ach.apcAwards?.forEach((a) => collectDriveId(a.certificateDriveFileId));
        ach.innovations?.forEach((i) => collectDriveId(i.evidenceDriveFileId));
        ach.researchOutputs?.forEach((r) => collectDriveId(r.evidenceDriveFileId));
        ach.otherAchievements?.forEach((o) => collectDriveId(o.evidenceDriveFileId));
      } else if (colName === 'certificates' || colName === 'generated_profiles') {
        collectDriveId(data.driveFileId);
      } else if (
        colName === 'external_contributions' ||
        colName === 'attended_courses' ||
        colName === 'service_history'
      ) {
        collectDriveId(data.evidenceDriveFileId);
      } else if (colName === 'digital_expertise_entries') {
        const de = data as Partial<DigitalExpertiseEntryRecord>;
        de.evidences?.forEach((ev) => collectDriveId(ev.driveFileId));
      }
    };

    const staffKeyedReads: Array<Promise<void>> = [];

    for (const colName of staffKeyedCollections) {
      // Query by uid
      staffKeyedReads.push(
        getDocs(query(collection(db, colName), where('uid', '==', targetUid)))
          .then((snap) => {
            snap.docs.forEach((d) => {
              addDeleteRef(d.ref);
              inspectDocForDriveFiles(colName, d.data() as Record<string, unknown>);
            });
          })
          .catch(() => {})
      );

      for (const sid of staffIds) {
        const directRef = doc(db, colName, sid);
        addDeleteRef(directRef);

        if (colName === 'profile_photos' || colName === 'staff_achievements') {
          staffKeyedReads.push(
            getDoc(directRef)
              .then((snap) => {
                if (snap.exists()) {
                  inspectDocForDriveFiles(colName, snap.data() as Record<string, unknown>);
                }
              })
              .catch(() => {})
          );
        }

        staffKeyedReads.push(
          getDocs(query(collection(db, colName), where('staffId', '==', sid)))
            .then((snap) => {
              snap.docs.forEach((d) => {
                addDeleteRef(d.ref);
                inspectDocForDriveFiles(colName, d.data() as Record<string, unknown>);
              });
            })
            .catch(() => {})
        );
      }
    }

    // Subcollection: staff_profiles/{sid}/private
    for (const sid of staffIds) {
      addDeleteRef(doc(db, 'staff_profiles', sid, 'private', 'pii'));
      staffKeyedReads.push(
        getDocs(collection(db, 'staff_profiles', sid, 'private'))
          .then((snap) => {
            snap.docs.forEach((d) => addDeleteRef(d.ref));
          })
          .catch(() => {})
      );
    }

    // 4. Multi-document collections
    const multiDocCollections = [
      'qualifications',
      'publications',
      'certificates',
      'generated_profiles',
      'subkepakaran_proposals',
      'external_contributions',
      'attended_courses',
      'service_history',
      'digital_expertise_entries',
    ] as const;

    for (const colName of multiDocCollections) {
      staffKeyedReads.push(
        getDocs(query(collection(db, colName), where('uid', '==', targetUid)))
          .then((snap) => {
            snap.docs.forEach((d) => {
              addDeleteRef(d.ref);
              inspectDocForDriveFiles(colName, d.data() as Record<string, unknown>);
            });
          })
          .catch(() => {})
      );

      for (const sid of staffIds) {
        staffKeyedReads.push(
          getDocs(query(collection(db, colName), where('staffId', '==', sid)))
            .then((snap) => {
              snap.docs.forEach((d) => {
                addDeleteRef(d.ref);
                inspectDocForDriveFiles(colName, d.data() as Record<string, unknown>);
              });
            })
            .catch(() => {})
        );
      }
    }

    // 5. Clear headUid / headName references on organizations & departments (preserve org/dept records)
    const headUpdateRefs: DocumentReference[] = [];
    staffKeyedReads.push(
      getDocs(query(collection(db, 'organizations'), where('headUid', '==', targetUid)))
        .then((snap) => {
          snap.docs.forEach((d) => headUpdateRefs.push(d.ref));
        })
        .catch(() => {})
    );
    staffKeyedReads.push(
      getDocs(query(collection(db, 'departments'), where('headUid', '==', targetUid)))
        .then((snap) => {
          snap.docs.forEach((d) => headUpdateRefs.push(d.ref));
        })
        .catch(() => {})
    );

    await Promise.all(staffKeyedReads);

    // 6. Commit updates & deletions in chunked batches (Firestore limit is 500 ops per batch)
    const ops: Array<
      | { kind: 'update'; ref: DocumentReference }
      | { kind: 'delete'; ref: DocumentReference }
    > = [
      ...headUpdateRefs.map((ref) => ({ kind: 'update' as const, ref })),
      ...Array.from(deleteMap.values()).map((ref) => ({ kind: 'delete' as const, ref })),
    ];

    const BATCH_CHUNK = 400;
    for (let i = 0; i < ops.length; i += BATCH_CHUNK) {
      const chunk = ops.slice(i, i + BATCH_CHUNK);
      const batch = writeBatch(db);
      for (const op of chunk) {
        if (op.kind === 'update') {
          batch.update(op.ref, {
            headUid: '',
            headName: '',
            updatedAt: serverTimestamp(),
            updatedBy: actor.uid,
          });
        } else {
          batch.delete(op.ref);
        }
      }
      await batch.commit();
    }

    // 7. Best-effort cleanup of related Google Drive files (ignore errors if Drive is disconnected)
    let driveFilesDeleted = 0;
    if (driveFileIds.size > 0) {
      const driveResults = await Promise.allSettled(
        Array.from(driveFileIds).map((fid) => deleteDriveFileApi(fid, true))
      );
      driveFilesDeleted = driveResults.filter((r) => r.status === 'fulfilled').length;
    }

    // 8. Immutable audit trail
    const displayLabel = String(freshUser?.displayName || targetUser.displayName || normalizedEmail || targetUid);
    await logAudit({
      actionType: 'DELETE_USER_ACCOUNT',
      targetType: 'users',
      targetId: targetUid,
      staffId: staffIds[0] || '',
      outcome: 'success',
      details: `Memadam akaun pengguna ${displayLabel} (${normalizedEmail || targetUid}) beserta ${deleteMap.size} rekod pangkalan data${driveFilesDeleted > 0 ? ` dan ${driveFilesDeleted} fail Drive` : ''}.`,
    });

    return {
      deletedDocsCount: deleteMap.size,
      driveFilesDeleted,
      staffIdsCleaned: staffIds,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${targetUid}`);
  }
}

// =========================================================
// SUMBANGAN LUAR (EXTERNAL CONTRIBUTIONS)
// =========================================================
const VALID_EXT_CONTRIB_CATEGORIES = new Set<string>(
  EXTERNAL_CONTRIBUTION_CATEGORIES.map((c) => c.value)
);
const VALID_EXT_CONTRIB_ROLES = new Set<string>(EXTERNAL_CONTRIBUTION_ROLES);
const VALID_EXT_CONTRIB_LEVELS = new Set<string>(EXTERNAL_CONTRIBUTION_LEVELS);
const VALID_EXT_CONTRIB_FORMS = new Set<string>(EXTERNAL_CONTRIBUTION_FORMS);

function toMillisValue(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts) {
    try {
      return (ts as { toMillis: () => number }).toMillis();
    } catch {
      return 0;
    }
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts) {
    return Number((ts as { seconds: number }).seconds || 0) * 1000;
  }
  return 0;
}

function sortExternalContributionsDesc(
  items: ExternalContributionRecord[]
): ExternalContributionRecord[] {
  return [...items].sort((a, b) => {
    const yrDiff = (parseInt(b.year || '0', 10) || 0) - (parseInt(a.year || '0', 10) || 0);
    if (yrDiff !== 0) return yrDiff;
    const updDiff = toMillisValue(b.updatedAt) - toMillisValue(a.updatedAt);
    if (updDiff !== 0) return updDiff;
    return toMillisValue(b.createdAt) - toMillisValue(a.createdAt);
  });
}

function buildScopedExternalContributionsQuery(viewer: UserAccount) {
  const col = collection(db, 'external_contributions');
  if (viewer.isAdmin) {
    return query(col, limit(500));
  }
  if (viewer.role === 'L1' && viewer.centerId) {
    return query(col, where('centerId', '==', viewer.centerId), limit(500));
  }
  if (viewer.role === 'L2' && viewer.departmentId) {
    return query(col, where('departmentId', '==', viewer.departmentId), limit(500));
  }
  if (viewer.staffId) {
    return query(col, where('staffId', '==', viewer.staffId), limit(300));
  }
  return query(col, where('uid', '==', viewer.uid), limit(300));
}

export function computeExternalContributionDurationDays(
  startDateStr: string,
  endDateStr: string
): { valid: boolean; days: number; error?: string } {
  const s = (startDateStr || '').trim();
  const e = (endDateStr || '').trim();
  if (!s || !e) {
    return { valid: false, days: 0, error: 'Sila pilih Tarikh Mula dan Tarikh Tamat.' };
  }
  const sMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const eMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e);
  if (!sMatch || !eMatch) {
    return { valid: false, days: 0, error: 'Format tarikh tidak sah.' };
  }
  const sy = Number(sMatch[1]);
  const sm = Number(sMatch[2]);
  const sd = Number(sMatch[3]);
  const ey = Number(eMatch[1]);
  const em = Number(eMatch[2]);
  const ed = Number(eMatch[3]);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  if (endUtc < startUtc) {
    return {
      valid: false,
      days: 0,
      error: 'Tarikh Tamat mestilah sama atau selepas Tarikh Mula.',
    };
  }
  const days = Math.round((endUtc - startUtc) / 86400000) + 1;
  if (days < 1 || days > 36500) {
    return { valid: false, days: 0, error: 'Tempoh penglibatan tidak sah.' };
  }
  return { valid: true, days };
}

function formatExternalDisplayDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function formatExternalContributionDateRange(
  startDate: string,
  endDate: string,
  durationDays: number
): string {
  const s = formatExternalDisplayDate(startDate);
  const e = formatExternalDisplayDate(endDate);
  if (startDate === endDate) {
    return `${s} (${durationDays} hari)`;
  }
  return `${s} – ${e} (${durationDays} hari)`;
}

function sanitizeExternalContributionPayload(params: {
  id: string;
  staffId: string;
  uid: string;
  staffName: string;
  centerId: string;
  centerName: string;
  departmentId: string;
  departmentName: string;
  activityName: string;
  contributionType: ExternalContributionCategory;
  role: ExternalContributionRole;
  level: ExternalContributionLevel;
  startDate: string;
  endDate: string;
  contributionForms: ExternalContributionFormType[];
  notes: string;
  evidenceUrl: string;
  evidenceDriveFileId: string;
  evidenceFileName: string;
  evidenceMimeType: string;
  evidenceFileSize: number;
  status?: 'active' | 'archived';
}) {
  const cleanCategory =
    clipUtf8(params.contributionType, 160) || EXTERNAL_CONTRIBUTION_CATEGORIES[0].value;
  const cleanRole =
    clipUtf8(params.role, 160) || EXTERNAL_CONTRIBUTION_ROLES[0];
  const cleanLevel =
    clipUtf8(params.level, 160) || EXTERNAL_CONTRIBUTION_LEVELS[0];

  const cleanForms = Array.from(
    new Set(
      (params.contributionForms || [])
        .map((f) => clipUtf8(f, 80))
        .filter((f): f is ExternalContributionFormType => Boolean(f) && VALID_EXT_CONTRIB_FORMS.has(f))
    )
  ).slice(0, 10);

  if (cleanForms.length === 0) {
    throw new Error('Sila pilih sekurang-kurangnya satu Bentuk Sumbangan.');
  }

  const cleanActivity = clipUtf8(params.activityName, 300);
  if (!cleanActivity) {
    throw new Error('Nama aktiviti / program wajib diisi.');
  }

  const cleanStartDate = clipUtf8(params.startDate, 16);
  const cleanEndDate = clipUtf8(params.endDate, 16);
  const durationCalc = computeExternalContributionDurationDays(cleanStartDate, cleanEndDate);
  if (!durationCalc.valid) {
    throw new Error(durationCalc.error || 'Tarikh Mula dan Tarikh Tamat tidak sah.');
  }
  const cleanDurationDays = durationCalc.days;
  const cleanYear = cleanStartDate.slice(0, 4);
  const cleanDateOrDuration = clipUtf8(
    formatExternalContributionDateRange(cleanStartDate, cleanEndDate, cleanDurationDays),
    120
  );

  const cleanUrl = clipUtf8(params.evidenceUrl, 2000);
  const cleanDriveId = clipUtf8(params.evidenceDriveFileId, 200);
  if (!cleanUrl && !cleanDriveId) {
    throw new Error('Bukti sokongan (muat naik dokumen atau pautan URL) adalah wajib.');
  }

  const rawSize = Number(params.evidenceFileSize || 0);
  const safeSize = Number.isFinite(rawSize) ? Math.max(0, Math.min(52428800, rawSize)) : 0;

  return {
    id: clipUtf8(params.id, 64),
    staffId: clipUtf8(params.staffId, 64),
    uid: clipUtf8(params.uid, 128),
    staffName: clipUtf8(params.staffName || params.staffId || 'Pegawai IAB', 160) || 'Pegawai IAB',
    centerId: clipUtf8(params.centerId, 64),
    centerName: clipUtf8(params.centerName, 160),
    departmentId: clipUtf8(params.departmentId, 64),
    departmentName: clipUtf8(params.departmentName, 160),
    activityName: cleanActivity,
    contributionType: cleanCategory,
    role: cleanRole,
    level: cleanLevel,
    startDate: cleanStartDate,
    endDate: cleanEndDate,
    durationDays: cleanDurationDays,
    dateOrDuration: cleanDateOrDuration,
    year: cleanYear,
    contributionForms: cleanForms,
    notes: clipUtf8(params.notes, 2000),
    evidenceUrl: cleanUrl,
    evidenceDriveFileId: cleanDriveId,
    evidenceFileName: clipUtf8(params.evidenceFileName, 500),
    evidenceMimeType: clipUtf8(params.evidenceMimeType, 160),
    evidenceFileSize: safeSize,
    status: (params.status === 'archived' ? 'archived' : 'active') as 'active' | 'archived',
  };
}

export function subscribeScopedExternalContributions(
  viewer: UserAccount,
  onData: (items: ExternalContributionRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const q = buildScopedExternalContributionsQuery(viewer);
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ExternalContributionRecord)
        .filter((item) => item.status !== 'archived');
      onData(sortExternalContributionsDesc(items));
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'external_contributions');
    }
  );
}

export async function listScopedExternalContributions(
  viewer: UserAccount
): Promise<ExternalContributionRecord[]> {
  try {
    const q = buildScopedExternalContributionsQuery(viewer);
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => d.data() as ExternalContributionRecord)
      .filter((item) => item.status !== 'archived');
    return sortExternalContributionsDesc(items);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'external_contributions');
  }
}

export async function createExternalContribution(
  params: Omit<
    ExternalContributionRecord,
    'id' | 'dateOrDuration' | 'year' | 'durationDays' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'
  > & {
    id?: string;
    startDate: string;
    endDate: string;
  }
): Promise<ExternalContributionRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const contribId = (params.id || '').trim() || makeRecordId('EXT');
  const path = `external_contributions/${contribId}`;
  let resolvedStaffId = (params.staffId || '').trim();
  const actorUserRef = doc(db, 'users', actorUid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  if (actorUserData && !actorUserData.isAdmin && actorUserData.staffId) {
    resolvedStaffId = actorUserData.staffId.trim();
  }
  if (!resolvedStaffId) {
    throw new Error(
      'ID Staf bagi akaun anda belum ditetapkan. Sila hubungi Pentadbir Sistem untuk mengemas kini akaun anda.'
    );
  }
  const resolvedUid = actorUserData && !actorUserData.isAdmin ? actorUid : params.uid || actorUid;
  const clean = sanitizeExternalContributionPayload({
    ...params,
    id: contribId,
    staffId: resolvedStaffId,
    uid: resolvedUid,
  });

  const payload = {
    ...clean,
    createdBy: actorUid,
    updatedBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'external_contributions', contribId), payload);
    await logAudit({
      actionType: 'CREATE_EXTERNAL_CONTRIBUTION',
      targetType: 'external_contributions',
      targetId: contribId,
      staffId: clean.staffId,
      outcome: 'success',
      details: `Menambah rekod Sumbangan Luar "${clean.activityName}" (${clean.contributionType}, ${clean.level}).`,
    });
    return {
      ...clean,
      createdBy: actorUid,
      updatedBy: actorUid,
    };
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      const probeUpd = async (id: string) => {
        try {
          await updateDoc(doc(db, '_rules_health', id), payload);
          return 'ok';
        } catch (e: unknown) {
          const code = (e as { code?: string } | null)?.code;
          if (code === 'not-found') return 'nf';
          if (code === 'permission-denied') return 'pd';
          return code || 'err';
        }
      };
      const [c1, c2, c3, c4, c5] = await Promise.all([
        probeUpd('probe_ext_c1'),
        probeUpd('probe_ext_c2'),
        probeUpd('probe_ext_c3'),
        probeUpd('probe_ext_c4'),
        probeUpd('probe_ext_c5'),
      ]);
      const jsFail: string[] = [];
      if (!/^[a-zA-Z0-9_-]+$/.test(clean.id)) jsFail.push('id');
      if (!/^[a-zA-Z0-9_-]+$/.test(clean.staffId)) jsFail.push('staffId');
      if (!clean.staffName || clean.staffName.length > 160) jsFail.push('staffName');
      if (clean.centerId.length > 64) jsFail.push('centerId');
      if (clean.centerName.length > 160) jsFail.push('centerName');
      if (clean.departmentId.length > 64) jsFail.push('departmentId');
      if (clean.departmentName.length > 160) jsFail.push('departmentName');
      if (!clean.activityName || clean.activityName.length > 300) jsFail.push('activityName');
      if (!clean.contributionType || clean.contributionType.length > 160) jsFail.push('contributionType');
      if (!clean.role || clean.role.length > 160) jsFail.push('role');
      if (!clean.level || clean.level.length > 160) jsFail.push('level');
      if (clean.dateOrDuration.length < 1 || clean.dateOrDuration.length > 120) jsFail.push('dateOrDuration');
      if (clean.year.length < 4 || clean.year.length > 16) jsFail.push('year');
      if (clean.evidenceFileName.length > 500) jsFail.push('evidenceFileName');
      if (clean.evidenceMimeType.length > 160) jsFail.push('evidenceMimeType');

      const diag = {
        contribId,
        staffId: clean.staffId,
        userStaffId: actorUserData?.staffId ?? null,
        userStatus: actorUserData?.status ?? null,
        userIsAdmin: actorUserData?.isAdmin ?? null,
        uidMatch: clean.uid === actorUid,
        formsLen: clean.contributionForms.length,
        startLen: clean.startDate.length,
        endLen: clean.endDate.length,
        durationDays: clean.durationDays,
        year: clean.year,
        evUrlLen: clean.evidenceUrl.length,
        evDriveLen: clean.evidenceDriveFileId.length,
        evSize: clean.evidenceFileSize,
        jsFail,
        probes: `${c1}/${c2}/${c3}/${c4}/${c5}`,
      };
      handleFirestoreError(new Error(`${baseMsg} [extDiag:${JSON.stringify(diag)}]`), OperationType.CREATE, path);
    }
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

const ALLOWED_EXTERNAL_CONTRIBUTION_KEYS = new Set([
  'id',
  'staffId',
  'uid',
  'staffName',
  'centerId',
  'centerName',
  'departmentId',
  'departmentName',
  'activityName',
  'contributionType',
  'role',
  'level',
  'startDate',
  'endDate',
  'durationDays',
  'dateOrDuration',
  'year',
  'contributionForms',
  'notes',
  'evidenceUrl',
  'evidenceDriveFileId',
  'evidenceFileName',
  'evidenceMimeType',
  'evidenceFileSize',
  'status',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
]);

export async function updateExternalContribution(
  existing: ExternalContributionRecord,
  updates: {
    staffName?: string;
    centerId?: string;
    centerName?: string;
    departmentId?: string;
    departmentName?: string;
    activityName: string;
    contributionType: ExternalContributionCategory;
    role: ExternalContributionRole;
    level: ExternalContributionLevel;
    startDate: string;
    endDate: string;
    contributionForms: ExternalContributionFormType[];
    notes: string;
    evidenceUrl: string;
    evidenceDriveFileId: string;
    evidenceFileName: string;
    evidenceMimeType: string;
    evidenceFileSize: number;
  }
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const contribId = existing.id;
  const path = `external_contributions/${contribId}`;
  const contribRef = doc(db, 'external_contributions', contribId);

  const actorUserRef = doc(db, 'users', actorUid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  const actorIsAdmin = Boolean(actorUserData?.isAdmin || actorUserData?.role === 'L0');

  const existingSnap = await getDocFromServer(contribRef)
    .catch(() => getDoc(contribRef))
    .catch(() => null);
  const existingData =
    existingSnap && existingSnap.exists() ? (existingSnap.data() as Record<string, unknown>) : null;

  const existingId =
    existingData && typeof existingData.id === 'string' && existingData.id.trim()
      ? existingData.id.trim()
      : contribId;
  const serverStaffId =
    existingData && typeof existingData.staffId === 'string' && existingData.staffId.trim()
      ? existingData.staffId.trim()
      : existing.staffId;
  const existingUid =
    existingData && typeof existingData.uid === 'string' ? existingData.uid.trim() : existing.uid || '';
  const resolvedUid = actorIsAdmin ? existingUid || actorUid : actorUid;

  const clean = sanitizeExternalContributionPayload({
    id: existingId,
    staffId: serverStaffId,
    uid: resolvedUid,
    staffName: updates.staffName ?? existing.staffName,
    centerId: updates.centerId ?? existing.centerId,
    centerName: updates.centerName ?? existing.centerName,
    departmentId: updates.departmentId ?? existing.departmentId,
    departmentName: updates.departmentName ?? existing.departmentName,
    activityName: updates.activityName,
    contributionType: updates.contributionType,
    role: updates.role,
    level: updates.level,
    startDate: updates.startDate,
    endDate: updates.endDate,
    contributionForms: updates.contributionForms,
    notes: updates.notes,
    evidenceUrl: updates.evidenceUrl,
    evidenceDriveFileId: updates.evidenceDriveFileId,
    evidenceFileName: updates.evidenceFileName,
    evidenceMimeType: updates.evidenceMimeType,
    evidenceFileSize: updates.evidenceFileSize,
    status: existing.status || 'active',
  });

  const updatePayload: Record<string, unknown> = {
    ...clean,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };

  if (existingData) {
    const existingCreatedAt = existingData.createdAt as { toDate?: unknown } | undefined;
    if (!existingCreatedAt || typeof existingCreatedAt.toDate !== 'function') {
      updatePayload.createdAt = serverTimestamp();
    }
    if (typeof existingData.createdBy !== 'string' || !existingData.createdBy.trim()) {
      updatePayload.createdBy = existingUid || actorUid;
    }
    for (const extraKey of Object.keys(existingData)) {
      if (!ALLOWED_EXTERNAL_CONTRIBUTION_KEYS.has(extraKey)) {
        updatePayload[extraKey] = deleteField();
      }
    }
  }

  try {
    await updateDoc(contribRef, updatePayload);
    await logAudit({
      actionType: 'UPDATE_EXTERNAL_CONTRIBUTION',
      targetType: 'external_contributions',
      targetId: contribId,
      staffId: serverStaffId,
      outcome: 'success',
      details: `Mengemas kini rekod Sumbangan Luar "${clean.activityName}" (${contribId}).`,
    });
  } catch (err) {
    const baseMsg = err instanceof Error ? err.message : String(err);
    if (baseMsg.toLowerCase().includes('permission')) {
      const mergedProbeDoc: Record<string, unknown> = {
        createdAt: existingData?.createdAt ?? serverTimestamp(),
        createdBy:
          typeof existingData?.createdBy === 'string' && existingData.createdBy.trim()
            ? existingData.createdBy
            : existingUid || actorUid,
        ...clean,
        updatedBy: actorUid,
        updatedAt: serverTimestamp(),
      };
      const probeUpd = async (id: string) => {
        try {
          await updateDoc(doc(db, '_rules_health', id), mergedProbeDoc);
          return 'ok';
        } catch (e: unknown) {
          const code = (e as { code?: string } | null)?.code;
          if (code === 'not-found') return 'nf';
          if (code === 'permission-denied') return 'pd';
          return code || 'err';
        }
      };
      const [u1, u2, u3, u4] = await Promise.all([
        probeUpd('probe_ext_u1'),
        probeUpd('probe_ext_u2'),
        probeUpd('probe_ext_u3'),
        probeUpd('probe_ext_u4'),
      ]);
      const diag = JSON.stringify({
        contribId,
        exIdMatch: existingId === contribId,
        staffId: serverStaffId,
        userStaffId: actorUserData?.staffId ?? null,
        userStatus: actorUserData?.status ?? null,
        userIsAdmin: actorUserData?.isAdmin ?? null,
        uidMatch: clean.uid === actorUid,
        exUidMatch: existingUid === actorUid,
        exCreatedByLen: typeof existingData?.createdBy === 'string' ? existingData.createdBy.length : null,
        formsLen: clean.contributionForms.length,
        startLen: clean.startDate.length,
        endLen: clean.endDate.length,
        durationDays: clean.durationDays,
        evUrlLen: clean.evidenceUrl.length,
        evDriveLen: clean.evidenceDriveFileId.length,
        evSize: clean.evidenceFileSize,
        hasExDoc: Boolean(existingData),
        probes: `${u1}/${u2}/${u3}/${u4}`,
      });
      handleFirestoreError(new Error(`${baseMsg} [extDiag:${diag}]`), OperationType.UPDATE, path);
    }
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteExternalContribution(
  record: ExternalContributionRecord
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const path = `external_contributions/${record.id}`;
  try {
    await deleteDoc(doc(db, 'external_contributions', record.id));
    if (record.evidenceDriveFileId) {
      await deleteDriveFileApi(record.evidenceDriveFileId).catch(() => {});
    }
    await logAudit({
      actionType: 'DELETE_EXTERNAL_CONTRIBUTION',
      targetType: 'external_contributions',
      targetId: record.id,
      staffId: record.staffId,
      outcome: 'success',
      details: `Memadam rekod Sumbangan Luar "${record.activityName}" (${record.id}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// =========================================================
// KURSUS DIHADIRI (ATTENDED COURSES)
// =========================================================

function sortAttendedCoursesDesc(items: AttendedCourseRecord[]): AttendedCourseRecord[] {
  return [...items].sort((a, b) => {
    const yrDiff = (parseInt(b.year || '0', 10) || 0) - (parseInt(a.year || '0', 10) || 0);
    if (yrDiff !== 0) return yrDiff;
    const startDiff = (b.startDate || '').localeCompare(a.startDate || '');
    if (startDiff !== 0) return startDiff;
    const updDiff = toMillisValue(b.updatedAt) - toMillisValue(a.updatedAt);
    if (updDiff !== 0) return updDiff;
    return toMillisValue(b.createdAt) - toMillisValue(a.createdAt);
  });
}

function buildScopedAttendedCoursesQuery(viewer: UserAccount) {
  const col = collection(db, 'attended_courses');
  if (viewer.isAdmin) {
    return query(col, limit(500));
  }
  if (viewer.role === 'L1' && viewer.centerId) {
    return query(col, where('centerId', '==', viewer.centerId), limit(500));
  }
  if (viewer.role === 'L2' && viewer.departmentId) {
    return query(col, where('departmentId', '==', viewer.departmentId), limit(500));
  }
  if (viewer.staffId) {
    return query(col, where('staffId', '==', viewer.staffId), limit(300));
  }
  return query(col, where('uid', '==', viewer.uid), limit(300));
}

export function computeAttendedCourseDurationDays(
  startDateStr: string,
  endDateStr: string
): { valid: boolean; days: number; error?: string } {
  const s = (startDateStr || '').trim();
  const e = (endDateStr || '').trim();
  if (!s || !e) {
    return { valid: false, days: 0, error: 'Sila pilih Tarikh Mula dan Tarikh Akhir.' };
  }
  const sMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const eMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e);
  if (!sMatch || !eMatch) {
    return { valid: false, days: 0, error: 'Format tarikh tidak sah.' };
  }
  const sy = Number(sMatch[1]);
  const sm = Number(sMatch[2]);
  const sd = Number(sMatch[3]);
  const ey = Number(eMatch[1]);
  const em = Number(eMatch[2]);
  const ed = Number(eMatch[3]);
  const startUtc = Date.UTC(sy, sm - 1, sd);
  const endUtc = Date.UTC(ey, em - 1, ed);
  if (endUtc < startUtc) {
    return {
      valid: false,
      days: 0,
      error: 'Tarikh Akhir mestilah sama atau selepas Tarikh Mula.',
    };
  }
  const days = Math.round((endUtc - startUtc) / 86400000) + 1;
  if (days < 1 || days > 36500) {
    return { valid: false, days: 0, error: 'Tempoh program/kursus tidak sah.' };
  }
  return { valid: true, days };
}

function sanitizeAttendedCoursePayload(params: {
  id: string;
  staffId: string;
  uid: string;
  staffName: string;
  centerId: string;
  centerName: string;
  departmentId: string;
  departmentName: string;
  courseName: string;
  level: string;
  startDate: string;
  endDate: string;
  organizer: string;
  evidenceUrl: string;
  evidenceDriveFileId: string;
  evidenceFileName: string;
  evidenceMimeType: string;
  evidenceFileSize: number;
  status?: 'active' | 'archived';
}) {
  const cleanCourseName = clipUtf8(params.courseName, 300);
  if (!cleanCourseName) {
    throw new Error('Nama Program / Latihan / Kursus / Seminar wajib diisi.');
  }
  const cleanLevel = clipUtf8(params.level, 160) || ATTENDED_COURSE_LEVELS[0];
  if (!cleanLevel) {
    throw new Error('Peringkat wajib dipilih.');
  }
  const cleanOrganizer = clipUtf8(params.organizer, 240);
  if (!cleanOrganizer) {
    throw new Error('Nama Penganjur wajib diisi.');
  }

  const cleanStartDate = clipUtf8(params.startDate, 16);
  const cleanEndDate = clipUtf8(params.endDate, 16);
  const durationCalc = computeAttendedCourseDurationDays(cleanStartDate, cleanEndDate);
  if (!durationCalc.valid) {
    throw new Error(durationCalc.error || 'Tarikh Mula dan Tarikh Akhir tidak sah.');
  }
  const cleanDurationDays = durationCalc.days;
  const cleanYear = cleanStartDate.slice(0, 4);
  const cleanDateOrDuration = clipUtf8(
    formatExternalContributionDateRange(cleanStartDate, cleanEndDate, cleanDurationDays),
    120
  );

  const cleanUrl = clipUtf8(params.evidenceUrl, 2000);
  const cleanDriveId = clipUtf8(params.evidenceDriveFileId, 200);
  const rawSize = Number(params.evidenceFileSize || 0);
  const safeSize = Number.isFinite(rawSize) ? Math.max(0, Math.min(52428800, rawSize)) : 0;

  return {
    id: clipUtf8(params.id, 64),
    staffId: clipUtf8(params.staffId, 64),
    uid: clipUtf8(params.uid, 128),
    staffName: clipUtf8(params.staffName || params.staffId || 'Pegawai IAB', 160) || 'Pegawai IAB',
    centerId: clipUtf8(params.centerId, 64),
    centerName: clipUtf8(params.centerName, 160),
    departmentId: clipUtf8(params.departmentId, 64),
    departmentName: clipUtf8(params.departmentName, 160),
    courseName: cleanCourseName,
    level: cleanLevel,
    startDate: cleanStartDate,
    endDate: cleanEndDate,
    durationDays: cleanDurationDays,
    dateOrDuration: cleanDateOrDuration,
    year: cleanYear,
    organizer: cleanOrganizer,
    evidenceUrl: cleanUrl,
    evidenceDriveFileId: cleanDriveId,
    evidenceFileName: clipUtf8(params.evidenceFileName, 500),
    evidenceMimeType: clipUtf8(params.evidenceMimeType, 160),
    evidenceFileSize: safeSize,
    status: (params.status === 'archived' ? 'archived' : 'active') as 'active' | 'archived',
  };
}

export function subscribeScopedAttendedCourses(
  viewer: UserAccount,
  onData: (items: AttendedCourseRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const q = buildScopedAttendedCoursesQuery(viewer);
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as AttendedCourseRecord)
        .filter((item) => item.status !== 'archived');
      onData(sortAttendedCoursesDesc(items));
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'attended_courses');
    }
  );
}

export async function listScopedAttendedCourses(
  viewer: UserAccount
): Promise<AttendedCourseRecord[]> {
  try {
    const q = buildScopedAttendedCoursesQuery(viewer);
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => d.data() as AttendedCourseRecord)
      .filter((item) => item.status !== 'archived');
    return sortAttendedCoursesDesc(items);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'attended_courses');
  }
}

export async function createAttendedCourse(
  params: Omit<
    AttendedCourseRecord,
    'id' | 'dateOrDuration' | 'year' | 'durationDays' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'
  > & {
    id?: string;
    startDate: string;
    endDate: string;
  }
): Promise<AttendedCourseRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const courseId = (params.id || '').trim() || makeRecordId('KRS');
  const path = `attended_courses/${courseId}`;
  let resolvedStaffId = (params.staffId || '').trim();
  const actorUserRef = doc(db, 'users', actorUid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  if (actorUserData && !actorUserData.isAdmin && actorUserData.staffId) {
    resolvedStaffId = actorUserData.staffId.trim();
  }
  if (!resolvedStaffId) {
    throw new Error(
      'ID Staf bagi akaun anda belum ditetapkan. Sila hubungi Pentadbir Sistem untuk mengemas kini akaun anda.'
    );
  }
  const resolvedUid = actorUserData && !actorUserData.isAdmin ? actorUid : params.uid || actorUid;
  const clean = sanitizeAttendedCoursePayload({
    ...params,
    id: courseId,
    staffId: resolvedStaffId,
    uid: resolvedUid,
  });

  const payload = {
    ...clean,
    createdBy: actorUid,
    updatedBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'attended_courses', courseId), payload);
    await logAudit({
      actionType: 'CREATE_ATTENDED_COURSE',
      targetType: 'attended_courses',
      targetId: courseId,
      staffId: clean.staffId,
      outcome: 'success',
      details: `Menambah rekod Kursus Dihadiri "${clean.courseName}" (${clean.level}).`,
    });
    return {
      ...clean,
      createdBy: actorUid,
      updatedBy: actorUid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

const ALLOWED_ATTENDED_COURSE_KEYS = new Set([
  'id',
  'staffId',
  'uid',
  'staffName',
  'centerId',
  'centerName',
  'departmentId',
  'departmentName',
  'courseName',
  'level',
  'startDate',
  'endDate',
  'durationDays',
  'dateOrDuration',
  'year',
  'organizer',
  'evidenceUrl',
  'evidenceDriveFileId',
  'evidenceFileName',
  'evidenceMimeType',
  'evidenceFileSize',
  'status',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
]);

export async function updateAttendedCourse(
  existing: AttendedCourseRecord,
  updates: {
    staffName?: string;
    centerId?: string;
    centerName?: string;
    departmentId?: string;
    departmentName?: string;
    courseName: string;
    level: string;
    startDate: string;
    endDate: string;
    organizer: string;
    evidenceUrl: string;
    evidenceDriveFileId: string;
    evidenceFileName: string;
    evidenceMimeType: string;
    evidenceFileSize: number;
  }
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const courseId = existing.id;
  const path = `attended_courses/${courseId}`;
  const courseRef = doc(db, 'attended_courses', courseId);

  const actorUserRef = doc(db, 'users', actorUid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  const actorIsAdmin = Boolean(actorUserData?.isAdmin || actorUserData?.role === 'L0');

  const existingSnap = await getDocFromServer(courseRef)
    .catch(() => getDoc(courseRef))
    .catch(() => null);
  const existingData =
    existingSnap && existingSnap.exists() ? (existingSnap.data() as Record<string, unknown>) : null;

  const existingId =
    existingData && typeof existingData.id === 'string' && existingData.id.trim()
      ? existingData.id.trim()
      : courseId;
  const serverStaffId =
    existingData && typeof existingData.staffId === 'string' && existingData.staffId.trim()
      ? existingData.staffId.trim()
      : existing.staffId;
  const existingUid =
    existingData && typeof existingData.uid === 'string' ? existingData.uid.trim() : existing.uid || '';
  const resolvedUid = actorIsAdmin ? existingUid || actorUid : actorUid;

  const clean = sanitizeAttendedCoursePayload({
    id: existingId,
    staffId: serverStaffId,
    uid: resolvedUid,
    staffName: updates.staffName ?? existing.staffName,
    centerId: updates.centerId ?? existing.centerId,
    centerName: updates.centerName ?? existing.centerName,
    departmentId: updates.departmentId ?? existing.departmentId,
    departmentName: updates.departmentName ?? existing.departmentName,
    courseName: updates.courseName,
    level: updates.level,
    startDate: updates.startDate,
    endDate: updates.endDate,
    organizer: updates.organizer,
    evidenceUrl: updates.evidenceUrl,
    evidenceDriveFileId: updates.evidenceDriveFileId,
    evidenceFileName: updates.evidenceFileName,
    evidenceMimeType: updates.evidenceMimeType,
    evidenceFileSize: updates.evidenceFileSize,
    status: existing.status || 'active',
  });

  const updatePayload: Record<string, unknown> = {
    ...clean,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };

  if (existingData) {
    const existingCreatedAt = existingData.createdAt as { toDate?: unknown } | undefined;
    if (!existingCreatedAt || typeof existingCreatedAt.toDate !== 'function') {
      updatePayload.createdAt = serverTimestamp();
    }
    if (typeof existingData.createdBy !== 'string' || !existingData.createdBy.trim()) {
      updatePayload.createdBy = existingUid || actorUid;
    }
    for (const extraKey of Object.keys(existingData)) {
      if (!ALLOWED_ATTENDED_COURSE_KEYS.has(extraKey)) {
        updatePayload[extraKey] = deleteField();
      }
    }
  }

  try {
    await updateDoc(courseRef, updatePayload);
    await logAudit({
      actionType: 'UPDATE_ATTENDED_COURSE',
      targetType: 'attended_courses',
      targetId: courseId,
      staffId: serverStaffId,
      outcome: 'success',
      details: `Mengemas kini rekod Kursus Dihadiri "${clean.courseName}" (${courseId}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteAttendedCourse(record: AttendedCourseRecord): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const path = `attended_courses/${record.id}`;
  try {
    await deleteDoc(doc(db, 'attended_courses', record.id));
    if (record.evidenceDriveFileId) {
      await deleteDriveFileApi(record.evidenceDriveFileId).catch(() => {});
    }
    await logAudit({
      actionType: 'DELETE_ATTENDED_COURSE',
      targetType: 'attended_courses',
      targetId: record.id,
      staffId: record.staffId,
      outcome: 'success',
      details: `Memadam rekod Kursus Dihadiri "${record.courseName}" (${record.id}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// =========================================================
// SEJARAH PERKHIDMATAN (SERVICE HISTORY)
// =========================================================

function sortServiceHistoryDesc(items: ServiceHistoryRecord[]): ServiceHistoryRecord[] {
  return [...items].sort((a, b) => {
    const endDiff = (parseInt(b.endYear || '0', 10) || 0) - (parseInt(a.endYear || '0', 10) || 0);
    if (endDiff !== 0) return endDiff;
    const startDiff =
      (parseInt(b.startYear || '0', 10) || 0) - (parseInt(a.startYear || '0', 10) || 0);
    if (startDiff !== 0) return startDiff;
    const updDiff = toMillisValue(b.updatedAt) - toMillisValue(a.updatedAt);
    if (updDiff !== 0) return updDiff;
    return toMillisValue(b.createdAt) - toMillisValue(a.createdAt);
  });
}

function buildScopedServiceHistoryQuery(viewer: UserAccount) {
  const col = collection(db, 'service_history');
  if (viewer.isAdmin) {
    return query(col, limit(500));
  }
  if (viewer.role === 'L1' && viewer.centerId) {
    return query(col, where('centerId', '==', viewer.centerId), limit(500));
  }
  if (viewer.role === 'L2' && viewer.departmentId) {
    return query(col, where('departmentId', '==', viewer.departmentId), limit(500));
  }
  if (viewer.staffId) {
    return query(col, where('staffId', '==', viewer.staffId), limit(300));
  }
  return query(col, where('uid', '==', viewer.uid), limit(300));
}

export function computeServiceHistoryDuration(
  startYearStr: string,
  endYearStr: string
): { valid: boolean; years: number; display: string; error?: string } {
  const s = (startYearStr || '').trim();
  const e = (endYearStr || '').trim();
  if (!s || !e) {
    return {
      valid: false,
      years: 0,
      display: '',
      error: 'Sila pilih Tahun Mula dan Tahun Akhir.',
    };
  }
  if (!/^\d{4}$/.test(s) || !/^\d{4}$/.test(e)) {
    return {
      valid: false,
      years: 0,
      display: '',
      error: 'Format tahun mestilah 4 digit (contoh: 2020).',
    };
  }
  const sy = parseInt(s, 10);
  const ey = parseInt(e, 10);
  const maxAllowedYear = new Date().getFullYear() + 1;
  if (sy < 1950 || ey < 1950 || sy > maxAllowedYear || ey > maxAllowedYear) {
    return {
      valid: false,
      years: 0,
      display: '',
      error: `Tahun Mula dan Tahun Akhir mestilah di antara 1950 hingga ${maxAllowedYear}.`,
    };
  }
  if (ey < sy) {
    return {
      valid: false,
      years: 0,
      display: '',
      error: 'Tahun Akhir mestilah sama atau selepas Tahun Mula.',
    };
  }
  const diff = ey - sy;
  const display = diff === 0 ? '< 1 tahun' : `${diff} tahun`;
  return { valid: true, years: diff, display };
}

function sanitizeServiceHistoryPayload(params: {
  id: string;
  staffId: string;
  uid: string;
  staffName: string;
  centerId: string;
  centerName: string;
  departmentId: string;
  departmentName: string;
  positionTitle: string;
  organizationName: string;
  state?: string;
  startYear: string;
  endYear: string;
  evidenceUrl: string;
  evidenceDriveFileId: string;
  evidenceFileName: string;
  evidenceMimeType: string;
  evidenceFileSize: number;
  status?: 'active' | 'archived';
}) {
  const cleanPositionTitle = clipUtf8(params.positionTitle, 240);
  if (!cleanPositionTitle) {
    throw new Error('Nama Jawatan wajib diisi.');
  }
  const cleanOrganizationName = clipUtf8(params.organizationName, 240);
  if (!cleanOrganizationName) {
    throw new Error('Nama Organisasi wajib diisi.');
  }
  const cleanState = clipUtf8(params.state || '', 80);
  const cleanStartYear = clipUtf8(params.startYear, 8);
  const cleanEndYear = clipUtf8(params.endYear, 8);
  const durationCalc = computeServiceHistoryDuration(cleanStartYear, cleanEndYear);
  if (!durationCalc.valid) {
    throw new Error(durationCalc.error || 'Tahun Mula dan Tahun Akhir tidak sah.');
  }

  const cleanUrl = clipUtf8(params.evidenceUrl, 2000);
  const cleanDriveId = clipUtf8(params.evidenceDriveFileId, 200);
  const rawSize = Number(params.evidenceFileSize || 0);
  const safeSize = Number.isFinite(rawSize) ? Math.max(0, Math.min(52428800, rawSize)) : 0;

  return {
    id: clipUtf8(params.id, 64),
    staffId: clipUtf8(params.staffId, 64),
    uid: clipUtf8(params.uid, 128),
    staffName: clipUtf8(params.staffName || params.staffId || 'Pegawai IAB', 160) || 'Pegawai IAB',
    centerId: clipUtf8(params.centerId, 64),
    centerName: clipUtf8(params.centerName, 160),
    departmentId: clipUtf8(params.departmentId, 64),
    departmentName: clipUtf8(params.departmentName, 160),
    positionTitle: cleanPositionTitle,
    organizationName: cleanOrganizationName,
    state: cleanState,
    startYear: cleanStartYear,
    endYear: cleanEndYear,
    durationYears: durationCalc.years,
    durationDisplay: clipUtf8(durationCalc.display, 64),
    evidenceUrl: cleanUrl,
    evidenceDriveFileId: cleanDriveId,
    evidenceFileName: clipUtf8(params.evidenceFileName, 500),
    evidenceMimeType: clipUtf8(params.evidenceMimeType, 160),
    evidenceFileSize: safeSize,
    status: (params.status === 'archived' ? 'archived' : 'active') as 'active' | 'archived',
  };
}

export function subscribeScopedServiceHistory(
  viewer: UserAccount,
  onData: (items: ServiceHistoryRecord[]) => void,
  onError?: (err: unknown) => void
) {
  const q = buildScopedServiceHistoryQuery(viewer);
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as ServiceHistoryRecord)
        .filter((item) => item.status !== 'archived');
      onData(sortServiceHistoryDesc(items));
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'service_history');
    }
  );
}

export async function listScopedServiceHistory(
  viewer: UserAccount
): Promise<ServiceHistoryRecord[]> {
  try {
    const q = buildScopedServiceHistoryQuery(viewer);
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => d.data() as ServiceHistoryRecord)
      .filter((item) => item.status !== 'archived');
    return sortServiceHistoryDesc(items);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'service_history');
  }
}

export async function createServiceHistory(
  params: Omit<
    ServiceHistoryRecord,
    'id' | 'durationYears' | 'durationDisplay' | 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'
  > & {
    id?: string;
  }
): Promise<ServiceHistoryRecord> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const recordId = (params.id || '').trim() || makeRecordId('SJH');
  const path = `service_history/${recordId}`;
  let resolvedStaffId = (params.staffId || '').trim();
  const actorUserRef = doc(db, 'users', actorUid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  if (actorUserData && !actorUserData.isAdmin && actorUserData.staffId) {
    resolvedStaffId = actorUserData.staffId.trim();
  }
  if (!resolvedStaffId) {
    throw new Error(
      'ID Staf bagi akaun anda belum ditetapkan. Sila hubungi Pentadbir Sistem untuk mengemas kini akaun anda.'
    );
  }
  const resolvedUid = actorUserData && !actorUserData.isAdmin ? actorUid : params.uid || actorUid;
  const clean = sanitizeServiceHistoryPayload({
    ...params,
    id: recordId,
    staffId: resolvedStaffId,
    uid: resolvedUid,
  });

  const payload = {
    ...clean,
    createdBy: actorUid,
    updatedBy: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'service_history', recordId), payload);
    await logAudit({
      actionType: 'CREATE_SERVICE_HISTORY',
      targetType: 'service_history',
      targetId: recordId,
      staffId: clean.staffId,
      outcome: 'success',
      details: `Menambah rekod Sejarah Perkhidmatan "${clean.positionTitle}" di ${clean.organizationName} (${clean.startYear}–${clean.endYear}).`,
    });
    return {
      ...clean,
      createdBy: actorUid,
      updatedBy: actorUid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

const ALLOWED_SERVICE_HISTORY_KEYS = new Set([
  'id',
  'staffId',
  'uid',
  'staffName',
  'centerId',
  'centerName',
  'departmentId',
  'departmentName',
  'positionTitle',
  'organizationName',
  'state',
  'startYear',
  'endYear',
  'durationYears',
  'durationDisplay',
  'evidenceUrl',
  'evidenceDriveFileId',
  'evidenceFileName',
  'evidenceMimeType',
  'evidenceFileSize',
  'status',
  'createdAt',
  'updatedAt',
  'createdBy',
  'updatedBy',
]);

export async function updateServiceHistory(
  existing: ServiceHistoryRecord,
  updates: {
    staffName?: string;
    centerId?: string;
    centerName?: string;
    departmentId?: string;
    departmentName?: string;
    positionTitle: string;
    organizationName: string;
    state?: string;
    startYear: string;
    endYear: string;
    evidenceUrl: string;
    evidenceDriveFileId: string;
    evidenceFileName: string;
    evidenceMimeType: string;
    evidenceFileSize: number;
  }
): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const recordId = existing.id;
  const path = `service_history/${recordId}`;
  const recRef = doc(db, 'service_history', recordId);

  const actorUserRef = doc(db, 'users', actorUid);
  const actorUserSnap = await getDocFromServer(actorUserRef)
    .catch(() => getDoc(actorUserRef))
    .catch(() => null);
  const actorUserData =
    actorUserSnap && actorUserSnap.exists() ? (actorUserSnap.data() as Partial<UserAccount>) : null;
  const actorIsAdmin = Boolean(actorUserData?.isAdmin || actorUserData?.role === 'L0');

  const existingSnap = await getDocFromServer(recRef)
    .catch(() => getDoc(recRef))
    .catch(() => null);
  const existingData =
    existingSnap && existingSnap.exists() ? (existingSnap.data() as Record<string, unknown>) : null;

  const existingId =
    existingData && typeof existingData.id === 'string' && existingData.id.trim()
      ? existingData.id.trim()
      : recordId;
  const serverStaffId =
    existingData && typeof existingData.staffId === 'string' && existingData.staffId.trim()
      ? existingData.staffId.trim()
      : existing.staffId;
  const existingUid =
    existingData && typeof existingData.uid === 'string' ? existingData.uid.trim() : existing.uid || '';
  const resolvedUid = actorIsAdmin ? existingUid || actorUid : actorUid;

  const clean = sanitizeServiceHistoryPayload({
    id: existingId,
    staffId: serverStaffId,
    uid: resolvedUid,
    staffName: updates.staffName ?? existing.staffName,
    centerId: updates.centerId ?? existing.centerId,
    centerName: updates.centerName ?? existing.centerName,
    departmentId: updates.departmentId ?? existing.departmentId,
    departmentName: updates.departmentName ?? existing.departmentName,
    positionTitle: updates.positionTitle,
    organizationName: updates.organizationName,
    state: updates.state ?? existing.state ?? '',
    startYear: updates.startYear,
    endYear: updates.endYear,
    evidenceUrl: updates.evidenceUrl,
    evidenceDriveFileId: updates.evidenceDriveFileId,
    evidenceFileName: updates.evidenceFileName,
    evidenceMimeType: updates.evidenceMimeType,
    evidenceFileSize: updates.evidenceFileSize,
    status: existing.status || 'active',
  });

  const updatePayload: Record<string, unknown> = {
    ...clean,
    updatedBy: actorUid,
    updatedAt: serverTimestamp(),
  };

  if (existingData) {
    const existingCreatedAt = existingData.createdAt as { toDate?: unknown } | undefined;
    if (!existingCreatedAt || typeof existingCreatedAt.toDate !== 'function') {
      updatePayload.createdAt = serverTimestamp();
    }
    if (typeof existingData.createdBy !== 'string' || !existingData.createdBy.trim()) {
      updatePayload.createdBy = existingUid || actorUid;
    }
    for (const extraKey of Object.keys(existingData)) {
      if (!ALLOWED_SERVICE_HISTORY_KEYS.has(extraKey)) {
        updatePayload[extraKey] = deleteField();
      }
    }
  }

  try {
    await updateDoc(recRef, updatePayload);
    await logAudit({
      actionType: 'UPDATE_SERVICE_HISTORY',
      targetType: 'service_history',
      targetId: recordId,
      staffId: serverStaffId,
      outcome: 'success',
      details: `Mengemas kini rekod Sejarah Perkhidmatan "${clean.positionTitle}" (${recordId}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteServiceHistory(record: ServiceHistoryRecord): Promise<void> {
  const actorUid = auth.currentUser?.uid;
  if (!actorUid) {
    throw new Error('Sesi pengesahan telah tamat. Sila log masuk semula.');
  }
  const path = `service_history/${record.id}`;
  try {
    await deleteDoc(doc(db, 'service_history', record.id));
    if (record.evidenceDriveFileId) {
      await deleteDriveFileApi(record.evidenceDriveFileId).catch(() => {});
    }
    await logAudit({
      actionType: 'DELETE_SERVICE_HISTORY',
      targetType: 'service_history',
      targetId: record.id,
      staffId: record.staffId,
      outcome: 'success',
      details: `Memadam rekod Sejarah Perkhidmatan "${record.positionTitle}" (${record.id}).`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
