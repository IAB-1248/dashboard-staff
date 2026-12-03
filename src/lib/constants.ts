import type {
  CertificateCategory,
  CompetencyRecord,
  ExpertiseRecord,
  IabCertKey,
  Publication,
  PublicationType,
  Qualification,
  QualificationLevel,
  StaffAchievementsRecord,
  StaffPrivatePII,
  StaffProfile,
  TeachingExperienceRecord,
  UserRole,
} from '../types/iab';

export const BOOTSTRAP_ADMIN_EMAIL = 'iab-1248@moe-dl.edu.my';

export const ROLE_LABELS: Record<UserRole, string> = {
  L0: 'L0 — Admin',
  L1: 'L1 — Ketua Pusat',
  L2: 'L2 — Ketua Jabatan',
  L3: 'L3 — Pensyarah',
  L4: 'L4 — Bukan Pensyarah (Pegawai)',
  L5: 'L5 — Bukan Pensyarah (Bukan Pegawai)',
};

export const ROLE_SHORT_LABELS: Record<UserRole, string> = {
  L0: 'Admin (L0)',
  L1: 'Ketua Pusat (L1)',
  L2: 'Ketua Jabatan (L2)',
  L3: 'Pensyarah (L3)',
  L4: 'Pegawai Bukan Pensyarah (L4)',
  L5: 'Staf Sokongan (L5)',
};

export const DEFAULT_EXPERTISE_CATEGORIES: string[] = [
  'Kepimpinan Pendidikan',
  'Pengurusan Organisasi Pendidikan',
  'Dasar dan Perancangan Pendidikan',
  'Pengurusan Kurikulum dan Instruksional',
  'Teknologi Pendidikan & Pembelajaran Digital',
  'Kecerdasan Buatan (AI) & GenAI dalam Pendidikan',
  'Analitik Data & Pembuatan Keputusan',
  'Pengurusan Bakat & Pembangunan Profesional',
  'Pengurusan Kewangan & Pentadbiran Awam',
  'Penyelidikan Pendidikan & Inovasi',
  'Kaunseling, Bimbingan & Pementoran',
  'Keselamatan Siber & Tadbir Urus Digital',
];

export const DEFAULT_APPLICATION_SKILL_CATEGORIES: string[] = [
  'Canva AI',
  'Gemini Notebook',
  'Adobe Express',
  'Google Gemini',
  'NotebookLM',
  'ChatGPT / OpenAI',
  'Microsoft Copilot',
  'Google Workspace AI',
];

export const DEFAULT_KNOWLEDGE_SKILL_CATEGORIES: string[] = [
  'Digital Leadership',
  'Digital Citizenship',
  'Generative AI',
  'AI Governance',
  'AI Ethics and Safety',
  'Data Analytics',
  'Data-Driven Decision Making',
  'Digital Transformation',
  'Educational Technology',
  'Vibe Programming',
  'Digital Content Development',
  'Cybersecurity Awareness',
];

export const DEFAULT_COMPETENCY_CATEGORIES: string[] = [
  ...DEFAULT_APPLICATION_SKILL_CATEGORIES,
  ...DEFAULT_KNOWLEDGE_SKILL_CATEGORIES,
];

export const QUALIFICATION_LEVELS: QualificationLevel[] = [
  'PhD',
  'Sarjana',
  'Sarjana Muda',
  'Diploma',
  'Kelayakan Lain',
];

export const WRITING_PUBLICATION_TYPES: PublicationType[] = [
  'Buku',
  'Artikel Jurnal',
  'Prosiding',
  'Modul',
  'Sumber Rujukan',
];

export const RESEARCH_PUBLICATION_TYPES: PublicationType[] = [
  'Penyelidikan',
  'Inovasi',
  'Pengiktirafan',
];

export const PUBLICATION_TYPES: PublicationType[] = [
  ...WRITING_PUBLICATION_TYPES,
  ...RESEARCH_PUBLICATION_TYPES,
];

export const TRAINING_ROLES: string[] = [
  'Tenaga Pengajar',
  'Fasilitator',
  'Penceramah',
  'Penyelaras',
  'Pembimbing',
];

export const PROGRAM_MANAGEMENT_ROLES: string[] = [
  'Pengurus',
  'Pengurus Bersama',
  'Penyelaras',
  'Urusetia',
];

export const PROGRAM_EVALUATION_CENTERS: string[] = [
  'Pusat Pengurusan Dasar dan Inovasi',
  'Pusat Pentaksiran dan Pembangunan Bakat',
  'Pusat Pembangunan dan Pengurusan Teknologi',
  'Pusat Dokumentasi dan Sumber Pendidikan',
  'Pusat Penyelidikan dan Penilaian',
  'Pusat Pengurusan dan Pentadbiran Pendidikan',
  'Pusat Pembangunan Kepimpinan Pendidikan',
  'Pusat Konsultasi dan Pembangunan Organisasi Pendidikan',
  'Pusat Pembangunan Komuniti',
];

export const CONSULTATION_TYPES: string[] = [
  'Khidmat Nasihat',
  'Bimbingan & Pementoran',
  'Sokongan Transformasi',
  'Penilaian & Audit Organisasi',
  'Intervensi Kepimpinan',
];

export const THINK_TANK_LEVELS: string[] = [
  'IAB / Institut',
  'Kementerian Pendidikan Malaysia (KPM)',
  'Kebangsaan',
  'Antarabangsa',
];

export const THINK_TANK_ROLES: string[] = [
  'Pengerusi',
  'Ketua Kumpulan',
  'Ahli Teras',
  'Ahli',
  'Pakar Rujuk',
];

export const IAB_TEACHING_TYPES: string[] = [
  'NPQEL',
  'CPD',
  'Latihan',
  'Kursus',
  'Bengkel',
  'Seminar',
  'Webinar',
  'Coaching',
];

export const EXTERNAL_TEACHING_TYPES: string[] = [
  'Latihan',
  'Kursus',
  'Bengkel',
  'Seminar',
  'Webinar',
  'Coaching',
];

export const APC_AWARD_PRESETS: string[] = [
  'APC Kali Pertama',
  'APC Kali Kedua',
  'APC Kali Ketiga',
  'APC Kali Keempat',
];

export const INNOVATION_TYPES: string[] = [
  'Produk',
  'Sistem',
  'Proses',
  'Digital',
  'Sosial',
];

export const INNOVATION_ROLES: string[] = [
  'Ketua',
  'Ahli',
  'Pengasas',
  'Pereka',
];

export const INNOVATION_LEVELS: string[] = [
  'Sekolah',
  'Daerah',
  'Negeri',
  'Bahagian',
  'Kebangsaan',
  'Antarabangsa',
];

export const ACHIEVEMENT_RESEARCH_TYPES: string[] = [
  'Buku',
  'Artikel',
  'Jurnal',
  'Kertas Kerja',
  'Kajian',
  'Laporan',
];

export const ACHIEVEMENT_RESEARCH_ROLES: string[] = [
  'Penulis',
  'Penulis bersama',
  'Editor',
  'Penyelidik',
];

export const ACHIEVEMENT_INDEXING_OPTIONS: string[] = [
  'Scopus',
  'WoS',
  'MyCite',
  'Lain-lain',
  'Tidak berindeks',
];

export const OTHER_ACHIEVEMENT_TYPES: string[] = [
  'Pencapaian peribadi profesional',
  'Pencapaian dalam bidang sukan',
  'Pencapaian dalam bidang seni dan budaya',
  'Pencapaian dalam bidang teknologi',
  'Pencapaian keusahawanan',
  'Pencapaian kesukarelawanan',
  'Pencapaian luar bidang tugas rasmi',
  'Pencapaian khas',
];

export const OTHER_ACHIEVEMENT_ROLES: string[] = [
  'Individu',
  'Ketua',
  'Ahli',
  'Penyumbang',
  'Lain-lain',
];

export const OTHER_ACHIEVEMENT_LEVELS: string[] = [
  'Organisasi',
  'Daerah',
  'Negeri',
  'Kebangsaan',
  'Antarabangsa',
];

export const CERTIFICATE_CATEGORIES: CertificateCategory[] = [
  'Sijil Akademik',
  'Sijil Profesional',
  'Sijil Kompetensi',
  'Sijil Latihan',
  'Sijil Pengiktirafan',
  'Dokumen Lain',
];

export const COMPETENCY_LEVELS = ['Asas', 'Pertengahan', 'Lanjutan', 'Pakar'] as const;

export const SERVICE_POSITIONS: string[] = [
  'Ketua Pusat',
  'Ketua Jabatan',
  'Pensyarah Kanan',
  'Pegawai Teknologi Maklumat Kanan',
  'Pegawai Teknologi Maklumat',
  'Pen. Peg. Teknologi Maklumat Kanan',
  'Pen. Peg. Teknologi Maklumat',
  'Juruteknik',
  'Pembantu Tadbir',
  'Lain-lain',
];

export const SERVICE_GRADES_HAKIKI: string[] = [
  'JUSA B',
  'JUSA C',
  'DG14',
  'DG13',
  'DG12',
  'DG10',
  'DG9',
  'F13',
  'F12',
  'F10',
  'F9',
  'F6',
  'F5',
  'N5',
  'N4',
  'N3',
  'N2',
  'N1',
];

export const SERVICE_GRADES_KUP: string[] = [
  ...SERVICE_GRADES_HAKIKI,
  'TIDAK BERKENAAN',
];

export const COMMON_GRADES = SERVICE_GRADES_HAKIKI;

export const DEFAULT_SERVICE_SCHEMES: string[] = [
  'Pegawai Perkhidmatan Pendidikan',
  'Pegawai Teknologi Maklumat',
  'Penolong Pegawai Teknologi Maklumat',
  'Pegawai Tadbir dan Diplomatik',
  'Pembantu Tadbir (Perkeranian/Operasi)',
  'Pembantu Khidmat Am',
  'Juruteknik Komputer',
  'Lain-lain',
];

export const DEFAULT_SERVICE_STATUSES: string[] = [
  'Tetap',
  'Kontrak',
  'Pinjaman / Kader',
  'Cuti Belajar',
];

export const DEFAULT_SCHOOL_SUBJECTS: string[] = [
  'Bahasa Melayu',
  'Bahasa Inggeris',
  'Matematik',
  'Sains',
  'Sejarah',
  'Geografi',
  'Pendidikan Islam',
  'Pendidikan Moral',
  'Matematik Tambahan',
  'Fizik',
  'Kimia',
  'Biologi',
  'Prinsip Perakaunan',
  'Ekonomi',
  'Perniagaan',
  'Reka Bentuk dan Teknologi (RBT)',
  'Asas Sains Komputer',
  'Sains Komputer',
  'Pendidikan Jasmani dan Kesihatan',
  'Pendidikan Seni Visual',
  'Lain-lain',
];

export const DEFAULT_INSTITUTION_CATEGORIES: string[] = [
  'UM',
  'UKM',
  'UPM',
  'USM',
  'UTM',
  'UIAM',
  'UPSI',
  'UUM',
  'UiTM',
  'UNIMAS',
  'UMS',
  'UMT',
  'UTHM',
  'UMP',
  'UniMAP',
  'UTeM',
  'UPNM',
  'OUM',
  'UTAR',
  'MMU',
  'Lain-lain',
];

export const DEFAULT_PUBLICATION_YEARS: string[] = Array.from(
  { length: 2030 - 2015 + 1 },
  (_, i) => String(2015 + i)
);

export const DEFAULT_IAB_MODULES: string[] = [
  'Modul AI',
  'NPQEL',
  'Modul Kepimpinan Instruksional',
  'Modul Pengurusan Organisasi',
  'Modul Analitik Data',
];

export const IAB_MODULE_CONTRIBUTIONS = [
  'KETUA PAKAR RUJUK (KPR)',
  'PAKAR RUJUK UTAMA (PRU)',
  'Ahli',
] as const;

export interface IabCertDefinition {
  key: IabCertKey;
  group: 'Coach' | 'Trainer' | 'Assessor' | 'Konsultan';
  label: string;
  prerequisiteLabel?: string;
  requires?: IabCertKey[];
}

export const IAB_CERT_DEFINITIONS: IabCertDefinition[] = [
  {
    key: 'certifiedCoach',
    group: 'Coach',
    label: 'Certified Coach (CC)',
  },
  {
    key: 'certifiedMasterCoach',
    group: 'Coach',
    label: 'Certified Master Coach (CMC)',
    prerequisiteLabel: 'prasyarat: Certified Coach (CC)',
    requires: ['certifiedCoach'],
  },
  {
    key: 'certifiedTrainer',
    group: 'Trainer',
    label: 'Certified Trainer (CT)',
  },
  {
    key: 'certifiedMasterTrainer',
    group: 'Trainer',
    label: 'Certified Master Trainer (CMT)',
    prerequisiteLabel: 'prasyarat: Certified Trainer (CT)',
    requires: ['certifiedTrainer'],
  },
  {
    key: 'certifiedAccessor',
    group: 'Assessor',
    label: 'Certified Accessor',
  },
  {
    key: 'konsultanIab',
    group: 'Konsultan',
    label: 'Konsultan IAB',
    prerequisiteLabel: 'Prasyarat: Semua 5 certified di atas',
    requires: [
      'certifiedCoach',
      'certifiedMasterCoach',
      'certifiedTrainer',
      'certifiedMasterTrainer',
      'certifiedAccessor',
    ],
  },
];

export const IAB_CERT_SHORT_CODES: Record<IabCertKey, string> = {
  certifiedCoach: 'CC',
  certifiedMasterCoach: 'CMC',
  certifiedTrainer: 'CT',
  certifiedMasterTrainer: 'CMT',
  certifiedAccessor: 'CA',
  konsultanIab: 'Konsultan IAB',
};

export function getIabCertDisplayLabel(key: IabCertKey, fallbackLabel?: string): string {
  return IAB_CERT_DEFINITIONS.find((d) => d.key === key)?.label || fallbackLabel || key;
}

export function buildSafeDriveFilePrefix(
  staffName?: string,
  staffEmail?: string,
  fallbackId?: string
): string {
  const raw = (staffName || '').trim() || (staffEmail || '').trim() || (fallbackId || 'Pegawai').trim();
  const cleaned = raw
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || 'Pegawai';
}

export function normalizeGenderShort(raw?: string): 'L' | 'P' | '' {
  const val = String(raw || '').trim().toLowerCase();
  if (!val) return '';
  if (val === 'l' || val.startsWith('lelaki') || val === 'male' || val === 'm') return 'L';
  if (val === 'p' || val.startsWith('perempuan') || val === 'wanita' || val === 'female' || val === 'f') {
    return 'P';
  }
  return '';
}

export function isCountableStaff(p: Partial<StaffProfile> | null | undefined): boolean {
  if (!p) return false;
  if (p.role === 'L0') return false;
  return !p.status || p.status === 'active';
}

export function computeProfileCompletion(params: {
  profile: Partial<StaffProfile>;
  pii?: Partial<StaffPrivatePII> | null;
  qualificationsCount: number;
  expertise?: Partial<ExpertiseRecord> | null;
  teachingExperience?: Partial<TeachingExperienceRecord> | null;
  staffAchievements?: Partial<StaffAchievementsRecord> | null;
  competencies?: Partial<CompetencyRecord> | null;
  publicationsCount?: number;
  certificatesCount?: number;
  role?: UserRole;
}): { completionPercent: number; missingSections: string[] } {
  const effectiveRole = params.role || params.profile.role;
  const isTeachingExempt = effectiveRole === 'L4' || effectiveRole === 'L5';

  // 1. Profil Pegawai
  const hasProfile =
    Boolean(params.profile.fullName?.trim()) &&
    Boolean(params.profile.officialEmail?.trim()) &&
    Boolean(params.profile.position?.trim()) &&
    Boolean(params.profile.centerId?.trim()) &&
    Boolean(params.profile.departmentId?.trim());

  // 2. Kelulusan Akademik
  const hasAcademic =
    params.qualificationsCount > 0 || Boolean(params.profile.highestQualification?.trim());

  // 3. Pengalaman Mengajar (dikecualikan bagi L4 dan L5)
  const te = params.teachingExperience;
  const exp = params.expertise;
  const hasTeaching = Boolean(
    (te?.iabTeachingList && te.iabTeachingList.length > 0) ||
      (te?.schoolTeachingList && te.schoolTeachingList.length > 0) ||
      (te?.externalTeachingList && te.externalTeachingList.length > 0) ||
      exp?.teachingExp?.trim() ||
      (exp?.iabTeachingList && exp.iabTeachingList.length > 0) ||
      (exp?.schoolTeachingList && exp.schoolTeachingList.length > 0) ||
      (exp?.externalTeachingList && exp.externalTeachingList.length > 0)
  );

  // 4. Pencapaian (APC, Inovasi, Lain-lain Pencapaian / Pengiktirafan)
  const ach = params.staffAchievements;
  const hasAchievements = Boolean(
    (ach?.apcAwards && ach.apcAwards.length > 0) ||
      (ach?.innovations && ach.innovations.length > 0) ||
      (ach?.otherAchievements && ach.otherAchievements.length > 0)
  );

  const missing: string[] = [];
  let score = 0;

  if (isTeachingExempt) {
    if (hasProfile) score += 34;
    else missing.push('1. Profil Pegawai');

    if (hasAcademic) score += 33;
    else missing.push('2. Kelulusan Akademik');

    if (hasAchievements) score += 33;
    else missing.push('4. Pencapaian');
  } else {
    if (hasProfile) score += 25;
    else missing.push('1. Profil Pegawai');

    if (hasAcademic) score += 25;
    else missing.push('2. Kelulusan Akademik');

    if (hasTeaching) score += 25;
    else missing.push('3. Pengalaman Mengajar');

    if (hasAchievements) score += 25;
    else missing.push('4. Pencapaian');
  }

  return {
    completionPercent: Math.min(100, score),
    missingSections: missing,
  };
}

export const QUALIFICATION_LEVEL_RANK: Record<QualificationLevel, number> = {
  PhD: 5,
  Sarjana: 4,
  'Sarjana Muda': 3,
  Diploma: 2,
  'Kelayakan Lain': 1,
};

export function getHighestQualificationFromList(list: Qualification[]): string {
  let best = '';
  let bestRank = 0;
  for (const q of list) {
    if (q.status !== 'active') continue;
    const r = QUALIFICATION_LEVEL_RANK[q.level] || 0;
    if (r > bestRank) {
      bestRank = r;
      best = q.level;
    }
  }
  return best;
}

export function sortQualificationsHighestFirst(list: Qualification[]): Qualification[] {
  return [...list].sort((a, b) => {
    const rankDiff = (QUALIFICATION_LEVEL_RANK[b.level] || 0) - (QUALIFICATION_LEVEL_RANK[a.level] || 0);
    if (rankDiff !== 0) return rankDiff;
    const yrB = parseInt(String(b.graduationYear || '0'), 10) || 0;
    const yrA = parseInt(String(a.graduationYear || '0'), 10) || 0;
    return yrB - yrA;
  });
}

export function hasValidAchievement(val?: string): boolean {
  const cleaned = String(val || '').trim();
  return cleaned !== '' && cleaned.toLowerCase() !== 'tidak berkenaan';
}

export function sortPublicationsDefault(list: Publication[]): Publication[] {
  return [...list].sort((a, b) => {
    const aHas = hasValidAchievement(a.achievement) ? 1 : 0;
    const bHas = hasValidAchievement(b.achievement) ? 1 : 0;
    if (bHas !== aHas) return bHas - aHas;
    const yrB = parseInt(String(b.year || '0'), 10) || 0;
    const yrA = parseInt(String(a.year || '0'), 10) || 0;
    if (yrB !== yrA) return yrB - yrA;
    return a.title.localeCompare(b.title);
  });
}

export function computeYearsOfService(appointmentDate?: string): number {
  const raw = String(appointmentDate || '').trim();
  if (!raw) return 0;
  const parts = raw.split('-').map((n) => Number(n));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 0;
  const [y, m, d] = parts;
  if (y < 1940 || m < 1 || m > 12 || d < 1 || d > 31) return 0;
  const now = new Date();
  let years = now.getFullYear() - y;
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  if (currentMonth < m || (currentMonth === m && currentDay < d)) {
    years -= 1;
  }
  return Math.max(0, Math.min(80, years));
}

export function getProgramEvaluationRating(score: number): string {
  const val = Number(score);
  if (!Number.isFinite(val)) return '-';
  if (val >= 90) return 'Cemerlang';
  if (val >= 80) return 'Sangat Baik';
  if (val >= 70) return 'Baik';
  if (val >= 60) return 'Memuaskan';
  return 'Perlu Penambahbaikan';
}

export function computePercentage(part: number, total: number): number {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(part) || part <= 0) return 0;
  return Math.round((part / total) * 100);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}
