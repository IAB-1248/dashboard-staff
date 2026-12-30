export type UserRole = 'L0' | 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export type AccountStatus = 'pending' | 'active' | 'suspended' | 'inactive';

export type QualificationLevel = string;

export type PublicationType = string;

export type CertificateCategory =
  | 'Sijil Akademik'
  | 'Sijil Profesional'
  | 'Sijil Kompetensi'
  | 'Sijil Latihan'
  | 'Sijil Pengiktirafan'
  | 'Dokumen Lain';

export interface UserAccount {
  uid: string;
  email: string;
  displayName: string;
  staffId: string;
  role: UserRole;
  isAdmin: boolean;
  status: AccountStatus;
  centerId: string;
  departmentId: string;
  emailVerified: boolean;
  providers: string[];
  invitationId: string;
  lastLoginAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface UserInvitation {
  id: string;
  email: string;
  fullName: string;
  staffId: string;
  role: UserRole;
  isAdmin: boolean;
  centerId: string;
  departmentId: string;
  status: 'invited' | 'claimed' | 'revoked';
  claimedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface StaffProfile {
  id: string;
  staffId: string;
  uid: string;
  role?: UserRole;
  fullName: string;
  officialEmail: string;
  position: string;
  grade: string;
  kupGrade?: string;
  scheme: string;
  isLecturer: boolean;
  centerId: string;
  centerName: string;
  departmentId: string;
  departmentName: string;
  unit: string;
  orgPosition: string;
  headOfCenter: string;
  headOfDepartment: string;
  highestQualification: string;
  primaryExpertise: string;
  secondaryExpertise: string;
  digitalCompetencies: string[];
  expertiseKeywords: string[];
  completionPercent: number;
  missingSections: string[];
  hasPhoto: boolean;
  photoDisplayUrl: string;
  certificateCount: number;
  publicationCount: number;
  status: 'active' | 'inactive' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface StaffPrivatePII {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  phone: string;
  gender: string;
  icNumber: string;
  altContact: string;
  appointmentDate: string;
  serviceStatus: string;
  yearsOfService: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface OrganizationCenter {
  id: string;
  code: string;
  name: string;
  headName: string;
  headUid: string;
  location: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Department {
  id: string;
  centerId: string;
  code: string;
  name: string;
  headName: string;
  headUid: string;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Qualification {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  level: QualificationLevel;
  institution: string;
  fieldOfStudy: string;
  graduationYear: string;
  notes: string;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface TeachingIabEntry {
  id: string;
  moduleOrField: string;
  teachingType: string;
  years: number;
  updatedAt?: string;
}

export interface TeachingSchoolEntry {
  id: string;
  subject: string;
  years: number;
  updatedAt?: string;
}

export interface TeachingExternalEntry {
  id: string;
  institution: string;
  moduleOrField: string;
  teachingType: string;
  years: number;
  updatedAt?: string;
}

export interface TeachingExperienceRecord {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  iabTeachingList: TeachingIabEntry[];
  schoolTeachingList: TeachingSchoolEntry[];
  externalTeachingList: TeachingExternalEntry[];
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface ExpertiseRecord {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  primaryExpertise: string;
  secondaryExpertise: string;
  specializations: string[];
  researchAreas: string[];
  teachingAreas: string[];
  trainingAreas: string[];
  keywords: string[];
  teachingExp: string;
  managementExp: string;
  facilitatorExp: string;
  speakerExp: string;
  coachExp: string;
  projectExp: string;
  professionalExp: string;
  iabTeachingList?: TeachingIabEntry[];
  schoolTeachingList?: TeachingSchoolEntry[];
  externalTeachingList?: TeachingExternalEntry[];
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export type CompetencySkillType = 'aplikasi' | 'pengetahuan';

export interface CompetencyItem {
  categoryId: string;
  categoryName: string;
  skillType?: CompetencySkillType;
  level: string;
  years: number;
  notes: string;
  hasCertificate?: boolean;
  certificateId?: string;
  certificateTitle?: string;
  certificateDriveFileId?: string;
  hasValidityPeriod?: boolean;
  certificateStartDate?: string;
  certificateEndDate?: string;
  certificateValidityDuration?: string;
  updatedAt?: string;
}

export interface CompetencyRecord {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  items: CompetencyItem[];
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export type IabCertKey =
  | 'certifiedCoach'
  | 'certifiedMasterCoach'
  | 'certifiedTrainer'
  | 'certifiedMasterTrainer'
  | 'certifiedAccessor'
  | 'konsultanIab';

export type IabCertStatus = 'Ada' | 'Tiada';

export interface IabCertItem {
  key: IabCertKey;
  label: string;
  status: IabCertStatus;
  passYear: string;
  driveFileId?: string;
  fileName?: string;
  mimeType?: string;
  certificateId?: string;
  updatedAt?: string;
}

export type IabModuleContributionRole = string;

export interface IabModuleContribution {
  id: string;
  moduleName: string;
  year: string;
  contribution: IabModuleContributionRole;
  activeStatus: 'Aktif' | 'Tidak Aktif';
  updatedAt?: string;
}

export interface IabCompetencyRecord {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  certifications: IabCertItem[];
  modules: IabModuleContribution[];
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Publication {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  type: PublicationType;
  title: string;
  publisherOrVenue: string;
  year: string;
  level?: string;
  achievement?: string;
  url: string;
  evidenceDriveFileId?: string;
  evidenceFileName?: string;
  evidenceMimeType?: string;
  evidenceFileSize?: number;
  description: string;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface Certificate {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  title: string;
  category: CertificateCategory;
  certificateDate: string;
  driveFileId: string;
  driveFolderId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  uploadedBy: string;
  status: 'active' | 'replaced' | 'deleted' | 'orphan_pending';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface ProfilePhoto {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  originalDriveFileId: string;
  displayDriveFileId: string;
  originalFileName: string;
  displayFileName: string;
  cropX: number;
  cropY: number;
  zoom: number;
  alignX: 'left' | 'center' | 'right';
  alignY: 'top' | 'center' | 'bottom';
  aspectRatio: '1:1';
  mimeType: string;
  fileSize: number;
  status: 'active' | 'replaced' | 'deleted';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface DriveSetting {
  id: string;
  status: 'connected' | 'disconnected' | 'error' | 'pending_configuration';
  connectedEmail: string;
  rootFolderId: string;
  folderIds: Record<string, string>;
  lastConnectedAt: string;
  lastUploadAt: string;
  uploadedDocumentsCount: number;
  uploadedPhotosCount: number;
  maxPhotoSizeMb: number;
  maxCertSizeMb: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorEmail: string;
  staffId: string;
  actionType: string;
  targetType: string;
  targetId: string;
  outcome: 'success' | 'failure';
  details: string;
  createdAt?: unknown;
}

export interface GeneratedProfile {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  templateType: 'ringkas' | 'lengkap';
  dataVersion: string;
  driveFileId: string;
  fileName: string;
  status: 'generated' | 'stored_in_drive';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface DigitalExpertiseDomainConfig {
  code: string;
  name: string;
  subExpertise: string[];
}

export interface DigitalExpertiseCategoryConfig {
  code: string;
  name: string;
  domains: DigitalExpertiseDomainConfig[];
}

export interface SystemSetting {
  id: string;
  systemName: string;
  institutionName: string;
  expertiseCategories: string[];
  competencyCategories: string[];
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
  status: 'active';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface TrainingRecord {
  id: string;
  moduleName: string;
  role: string;
  year: string;
  updatedAt?: string;
}

export interface ProgramManagementRecord {
  id: string;
  programName: string;
  centerId: string;
  centerName: string;
  departmentId: string;
  departmentName: string;
  role: string;
  year: string;
  updatedAt?: string;
}

export interface ConsultationRecord {
  id: string;
  title: string;
  organization: string;
  consultationType: string;
  role: string;
  level?: string;
  year: string;
  impact: string;
  updatedAt?: string;
}

export interface NpqelSupervisionRecord {
  id: string;
  participantName: string;
  participantClass: string;
  year: string;
  updatedAt?: string;
}

export interface ProgramEvaluationRecord {
  id: string;
  programName: string;
  centerName: string;
  role: string;
  year: string;
  score: number;
  updatedAt?: string;
}

export interface ThinkTankRecord {
  id: string;
  committeeName: string;
  level: string;
  role: string;
  focusArea: string;
  year: string;
  activeStatus: string;
  updatedAt?: string;
}

export interface StaffFunctionsRecord {
  id: string;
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
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface ApcAwardRecord {
  id: string;
  awardName: string;
  year: string;
  certificateId?: string;
  certificateTitle?: string;
  certificateDriveFileId?: string;
  fileName?: string;
  updatedAt?: string;
}

export interface InnovationRecord {
  id: string;
  projectName: string;
  innovationType: string;
  role: string;
  level: string;
  recognition: string;
  year: string;
  evidenceUrl?: string;
  evidenceDriveFileId?: string;
  evidenceFileName?: string;
  updatedAt?: string;
}

export interface AchievementResearchRecord {
  id: string;
  outputType: string;
  title: string;
  role: string;
  publisherOrJournal: string;
  identifier: string;
  year: string;
  indexing: string;
  field: string;
  url: string;
  evidenceDriveFileId?: string;
  evidenceFileName?: string;
  updatedAt?: string;
}

export interface OtherAchievementRecord {
  id: string;
  title: string;
  achievementType: string;
  description: string;
  role: string;
  organization: string;
  level: string;
  dateOrYear: string;
  impact: string;
  evidenceUrl?: string;
  evidenceDriveFileId?: string;
  evidenceFileName?: string;
  notes: string;
  updatedAt?: string;
}

export interface StaffAchievementsRecord {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  apcAwards: ApcAwardRecord[];
  innovations: InnovationRecord[];
  researchOutputs: AchievementResearchRecord[];
  otherAchievements: OtherAchievementRecord[];
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface DigitalEvidenceItem {
  id: string;
  evidenceTypeCode: string;
  evidenceTypeLabel: string;
  url: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  certificateId: string;
}

export interface DigitalExpertiseEntry {
  id: string;
  categoryCode: string;
  categoryName: string;
  domainCode: string;
  domainName: string;
  subExpertise: string;
  isCustomSubExpertise: boolean;
  customProposalId: string;
  details: string;
  evidences: DigitalEvidenceItem[];
  updatedAt?: string;
}

export interface DigitalExpertiseRecord {
  id: string;
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  entries: DigitalExpertiseEntry[];
  status: 'active' | 'draft';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface DigitalExpertiseEntryRecord extends Omit<DigitalExpertiseEntry, 'updatedAt'> {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  status: 'active' | 'deleted';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface SubkepakaranProposal {
  id: string;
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
  status: 'pending' | 'approved' | 'rejected';
  reviewNotes: string;
  reviewedBy: string;
  reviewedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export type ExternalContributionCategory = string;

export type ExternalContributionRole = string;

export type ExternalContributionLevel = string;

export type ExternalContributionFormType =
  | 'Kepakaran'
  | 'Tenaga dan Masa'
  | 'Idea dan Kreativiti'
  | 'Kepimpinan'
  | 'Bimbingan dan Khidmat Nasihat'
  | 'Khidmat Sukarela'
  | 'Sumber atau Bahan'
  | 'Teknologi dan Inovasi';

export interface ExternalContributionRecord {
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
  startDate?: string;
  endDate?: string;
  durationDays?: number;
  dateOrDuration: string;
  year: string;
  contributionForms: ExternalContributionFormType[];
  notes: string;
  evidenceUrl: string;
  evidenceDriveFileId: string;
  evidenceFileName: string;
  evidenceMimeType: string;
  evidenceFileSize: number;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface AttendedCourseRecord {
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
  durationDays: number;
  dateOrDuration: string;
  year: string;
  organizer: string;
  evidenceUrl: string;
  evidenceDriveFileId: string;
  evidenceFileName: string;
  evidenceMimeType: string;
  evidenceFileSize: number;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export interface ServiceHistoryRecord {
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
  durationYears: number;
  durationDisplay: string;
  evidenceUrl: string;
  evidenceDriveFileId: string;
  evidenceFileName: string;
  evidenceMimeType: string;
  evidenceFileSize: number;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
  createdBy: string;
  updatedBy: string;
}

export type AppRoute =
  | 'welcome'
  | 'login'
  | 'profile'
  | 'academic-qualifications'
  | 'teaching-experience'
  | 'fungsi-latihan'
  | 'fungsi-konsultasi'
  | 'fungsi-penyelidikan'
  | 'fungsi-penerbitan'
  | 'fungsi-pentaksiran'
  | 'fungsi-pemikir'
  | 'kursus-dihadiri'
  | 'sumbangan-luar'
  | 'sejarah-perkhidmatan'
  | 'pencapaian'
  | 'kompetensi-iab'
  | 'digital-competencies'
  | 'center-dashboard'
  | 'department-dashboard'
  | 'expertise-directory'
  | 'professional-pdf'
  | 'capacity-analysis'
  | 'user-manual'
  | 'admin';
