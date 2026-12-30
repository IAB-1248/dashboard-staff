import React, { useEffect, useMemo, useState } from 'react';
import { Award, Briefcase, CalendarDays, ChevronDown, ChevronUp, Cpu, FileText, History, RotateCcw, Search, UserCheck } from 'lucide-react';
import { DriveImage } from '../components/DriveImage';
import { useAuth } from '../contexts/AuthContext';
import {
  ATTENDED_COURSE_LEVELS,
  COMPETENCY_LEVELS,
  DEFAULT_APPLICATION_SKILL_CATEGORIES,
  DEFAULT_EXPERTISE_CATEGORIES,
  DEFAULT_IAB_MODULES,
  DEFAULT_KNOWLEDGE_SKILL_CATEGORIES,
  DIGITAL_EXPERTISE_TAXONOMY,
  IAB_CERT_DEFINITIONS,
  IAB_CERT_SHORT_CODES,
  IAB_MODULE_CONTRIBUTIONS,
  RESEARCH_PUBLICATION_TYPES,
  WRITING_PUBLICATION_TYPES,
  formatOrganizationWithState,
  isCountableStaff,
} from '../lib/constants';
import {
  getAllAchievementsForScope,
  getAllExpertiseForScope,
  getAllPublicationsForScope,
  getAllStaffFunctionsForScope,
  getAllTeachingExperiencesForScope,
  getSystemSettings,
} from '../services/firestoreService';
import type {
  AttendedCourseRecord,
  CompetencyItem,
  CompetencyRecord,
  Department,
  DigitalExpertiseEntry,
  DigitalExpertiseRecord,
  ExpertiseRecord,
  IabCertKey,
  IabCompetencyRecord,
  IabModuleContributionRole,
  Publication,
  ServiceHistoryRecord,
  StaffAchievementsRecord,
  StaffFunctionsRecord,
  StaffProfile,
  SystemSetting,
  TeachingExperienceRecord,
} from '../types/iab';

interface ExpertiseDirectoryPageProps {
  profiles: StaffProfile[];
  competencyRecords?: CompetencyRecord[];
  digitalExpertiseRecords?: DigitalExpertiseRecord[];
  iabCompetencyRecords?: IabCompetencyRecord[];
  attendedCourseRecords?: AttendedCourseRecord[];
  serviceHistoryRecords?: ServiceHistoryRecord[];
  sysSettings?: SystemSetting | null;
  departments: Department[];
  onInspectProfile: (staffId: string) => void;
  onGeneratePdfFor: (staffId: string) => void;
}

type FunctionFilterKey =
  | 'ALL'
  | 'fungsi-latihan'
  | 'fungsi-konsultasi'
  | 'fungsi-penyelidikan'
  | 'fungsi-penerbitan'
  | 'fungsi-pentaksiran'
  | 'fungsi-pemikir';

const FUNCTION_OPTIONS: Array<{ key: FunctionFilterKey; label: string; shortLabel: string }> = [
  { key: 'fungsi-latihan', label: 'Fungsi 1: Latihan dan Pembangunan', shortLabel: 'Latihan & Pembangunan' },
  {
    key: 'fungsi-konsultasi',
    label: 'Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)',
    shortLabel: 'Konsultasi',
  },
  { key: 'fungsi-penyelidikan', label: 'Fungsi 3: Penyelidikan', shortLabel: 'Penyelidikan' },
  { key: 'fungsi-penerbitan', label: 'Fungsi 4: Penerbitan', shortLabel: 'Penerbitan' },
  { key: 'fungsi-pentaksiran', label: 'Fungsi 5: Pentaksiran', shortLabel: 'Pentaksiran' },
  { key: 'fungsi-pemikir', label: 'Fungsi 6: Pasukan Pemikir', shortLabel: 'Pasukan Pemikir' },
];

export const ExpertiseDirectoryPage: React.FC<ExpertiseDirectoryPageProps> = ({
  profiles,
  competencyRecords = [],
  digitalExpertiseRecords = [],
  iabCompetencyRecords = [],
  attendedCourseRecords = [],
  serviceHistoryRecords = [],
  sysSettings: propSysSettings,
  departments,
  onInspectProfile,
  onGeneratePdfFor,
}) => {
  const { userAccount } = useAuth();
  const [expertiseMap, setExpertiseMap] = useState<Map<string, ExpertiseRecord>>(new Map());
  const [teachingMap, setTeachingMap] = useState<Map<string, TeachingExperienceRecord>>(new Map());
  const [achievementsMap, setAchievementsMap] = useState<Map<string, StaffAchievementsRecord>>(new Map());
  const [functionsMap, setFunctionsMap] = useState<Map<string, StaffFunctionsRecord>>(new Map());
  const [publicationsMap, setPublicationsMap] = useState<Map<string, Publication[]>>(new Map());
  const [localSettings, setLocalSettings] = useState<SystemSetting | null>(null);

  // Top / Jabatan filters
  const [queryText, setQueryText] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');

  // Bahagian 1: Kompetensi IAB
  const [iabCertFilter, setIabCertFilter] = useState<'ALL' | 'ANY' | IabCertKey>('ALL');
  const [iabModuleFilter, setIabModuleFilter] = useState<string>('ALL');
  const [iabModuleRoleFilter, setIabModuleRoleFilter] = useState<'ALL' | IabModuleContributionRole>('ALL');

  // Bahagian 2: Kompetensi Digital & AI (Kepakaran Utama + Kemahiran)
  const [digitalCatFilter, setDigitalCatFilter] = useState('ALL');
  const [digitalDomainFilter, setDigitalDomainFilter] = useState('ALL');
  const [skillTypeFilter, setSkillTypeFilter] = useState<'ALL' | 'aplikasi' | 'pengetahuan'>('ALL');
  const [competencyFilter, setCompetencyFilter] = useState('ALL');
  const [skillLevelFilter, setSkillLevelFilter] = useState<'ALL' | CompetencyItem['level']>('ALL');

  // Bahagian 3: Kepakaran Mengikut Fungsi
  const [functionFilter, setFunctionFilter] = useState<FunctionFilterKey>('ALL');
  const [expertiseFilter, setExpertiseFilter] = useState('ALL');
  const [roleExpFilter, setRoleExpFilter] = useState<'ALL' | 'facilitator' | 'speaker' | 'coach'>('ALL');

  // Kursus Dihadiri & Sejarah Perkhidmatan
  const [attendedLevelFilter, setAttendedLevelFilter] = useState('ALL');
  const [attendedYearFilter, setAttendedYearFilter] = useState('ALL');
  const [serviceHistoryFilter, setServiceHistoryFilter] = useState<'ALL' | 'ANY' | 'NONE' | 'GTE_5'>('ALL');

  const [openSections, setOpenSections] = useState<Record<'b1' | 'b2' | 'b3' | 'b4' | 'b5', boolean>>({
    b1: false,
    b2: false,
    b3: false,
    b4: false,
    b5: false,
  });
  const toggleSection = (key: 'b1' | 'b2' | 'b3' | 'b4' | 'b5') => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const sysSettings = propSysSettings || localSettings;
  const activeDigitalTaxonomy = useMemo(
    () =>
      sysSettings?.digitalExpertiseTaxonomy?.length
        ? sysSettings.digitalExpertiseTaxonomy
        : DIGITAL_EXPERTISE_TAXONOMY,
    [sysSettings?.digitalExpertiseTaxonomy]
  );

  useEffect(() => {
    if (!userAccount) return;
    let cancelled = false;

    getAllExpertiseForScope(userAccount)
      .then((list) => {
        if (cancelled) return;
        const m = new Map<string, ExpertiseRecord>();
        for (const item of list) m.set(item.staffId, item);
        setExpertiseMap(m);
      })
      .catch(() => {});

    getAllStaffFunctionsForScope(userAccount)
      .then((list) => {
        if (cancelled) return;
        const m = new Map<string, StaffFunctionsRecord>();
        for (const item of list) m.set(item.staffId, item);
        setFunctionsMap(m);
      })
      .catch(() => {});

    getAllPublicationsForScope(userAccount)
      .then((list) => {
        if (cancelled) return;
        const m = new Map<string, Publication[]>();
        for (const pub of list) {
          const arr = m.get(pub.staffId) || [];
          arr.push(pub);
          m.set(pub.staffId, arr);
        }
        setPublicationsMap(m);
      })
      .catch(() => {});

    getAllTeachingExperiencesForScope(userAccount)
      .then((list) => {
        if (cancelled) return;
        const m = new Map<string, TeachingExperienceRecord>();
        for (const item of list) m.set(item.staffId, item);
        setTeachingMap(m);
      })
      .catch(() => {});

    getAllAchievementsForScope(userAccount)
      .then((list) => {
        if (cancelled) return;
        const m = new Map<string, StaffAchievementsRecord>();
        for (const item of list) m.set(item.staffId, item);
        setAchievementsMap(m);
      })
      .catch(() => {});

    if (!propSysSettings) {
      getSystemSettings().then(setLocalSettings).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [userAccount?.uid, propSysSettings]);

  const compMap = useMemo(() => {
    const m = new Map<string, CompetencyItem[]>();
    for (const rec of competencyRecords) {
      m.set(rec.staffId, rec.items || []);
    }
    return m;
  }, [competencyRecords]);

  const digitalExpMap = useMemo(() => {
    const m = new Map<string, DigitalExpertiseEntry[]>();
    for (const rec of digitalExpertiseRecords) {
      m.set(rec.staffId, rec.entries || []);
    }
    return m;
  }, [digitalExpertiseRecords]);

  const digitalDomainFilterOptions = useMemo(() => {
    if (digitalCatFilter !== 'ALL' && digitalCatFilter !== 'ANY') {
      const cat = activeDigitalTaxonomy.find((c) => c.code === digitalCatFilter);
      return cat ? cat.domains : [];
    }
    return activeDigitalTaxonomy.flatMap((c) => c.domains);
  }, [digitalCatFilter, activeDigitalTaxonomy]);

  const iabMap = useMemo(() => {
    const m = new Map<string, IabCompetencyRecord>();
    for (const rec of iabCompetencyRecords) {
      m.set(rec.staffId, rec);
    }
    return m;
  }, [iabCompetencyRecords]);

  const attendedCourseMap = useMemo(() => {
    const m = new Map<string, AttendedCourseRecord[]>();
    for (const rec of attendedCourseRecords) {
      if (rec.status === 'archived') continue;
      const list = m.get(rec.staffId) || [];
      list.push(rec);
      m.set(rec.staffId, list);
    }
    return m;
  }, [attendedCourseRecords]);

  const serviceHistoryMap = useMemo(() => {
    const m = new Map<string, ServiceHistoryRecord[]>();
    for (const rec of serviceHistoryRecords) {
      if (rec.status === 'archived') continue;
      const list = m.get(rec.staffId) || [];
      list.push(rec);
      m.set(rec.staffId, list);
    }
    return m;
  }, [serviceHistoryRecords]);

  const attendedCourseLevelsAvailable = useMemo(() => {
    const base = sysSettings?.attendedCourseLevels?.length
      ? sysSettings.attendedCourseLevels
      : ATTENDED_COURSE_LEVELS;
    const extra = attendedCourseRecords
      .filter((c) => c.status !== 'archived' && c.level)
      .map((c) => c.level);
    return Array.from(new Set([...base, ...extra]));
  }, [sysSettings?.attendedCourseLevels, attendedCourseRecords]);

  const attendedCourseYearsAvailable = useMemo(() => {
    const years = attendedCourseRecords
      .filter((c) => c.status !== 'archived' && /^\d{4}$/.test(String(c.year || '').trim()))
      .map((c) => String(c.year).trim());
    return Array.from(new Set(years)).sort((a, b) => Number(b) - Number(a));
  }, [attendedCourseRecords]);

  const isL2Locked = userAccount?.role === 'L2' && !userAccount?.isAdmin;
  const isL1Center = userAccount?.role === 'L1' && !userAccount?.isAdmin;

  const accessibleDepts = useMemo(() => {
    let list = departments;
    if (isL2Locked) {
      list = departments.filter((d) => d.id === userAccount?.departmentId);
    } else if (isL1Center) {
      list = departments.filter((d) => d.centerId === userAccount?.centerId);
    }
    return [...list].sort((a, b) => a.name.localeCompare(b.name));
  }, [
    departments,
    isL2Locked,
    isL1Center,
    userAccount?.departmentId,
    userAccount?.centerId,
  ]);

  const countableProfiles = useMemo(
    () =>
      profiles.filter((p) => {
        if (!isCountableStaff(p)) return false;
        if (isL2Locked && userAccount?.departmentId && p.departmentId !== userAccount.departmentId) {
          return false;
        }
        if (isL1Center && userAccount?.centerId && p.centerId !== userAccount.centerId) {
          return false;
        }
        return true;
      }),
    [profiles, isL2Locked, isL1Center, userAccount?.departmentId, userAccount?.centerId]
  );

  const iabModuleOptions = useMemo(() => {
    const base = sysSettings?.iabModules?.length ? sysSettings.iabModules : DEFAULT_IAB_MODULES;
    const fromRecords = iabCompetencyRecords.flatMap((r) =>
      (r.modules || []).map((m) => m.moduleName).filter(Boolean)
    );
    return Array.from(new Set([...base, ...fromRecords]));
  }, [sysSettings?.iabModules, iabCompetencyRecords]);

  const iabModuleRoleOptions = useMemo(() => {
    const base = sysSettings?.iabModuleContributions?.length
      ? sysSettings.iabModuleContributions
      : IAB_MODULE_CONTRIBUTIONS;
    const fromRecords = iabCompetencyRecords.flatMap((r) =>
      (r.modules || []).map((m) => m.contribution).filter(Boolean)
    );
    return Array.from(new Set([...base, ...fromRecords]));
  }, [sysSettings?.iabModuleContributions, iabCompetencyRecords]);

  const expertiseCategories = sysSettings?.expertiseCategories?.length
    ? sysSettings.expertiseCategories
    : DEFAULT_EXPERTISE_CATEGORIES;

  const appSkillCategories = sysSettings?.applicationSkillCategories?.length
    ? sysSettings.applicationSkillCategories
    : DEFAULT_APPLICATION_SKILL_CATEGORIES;
  const knowSkillCategories = sysSettings?.knowledgeSkillCategories?.length
    ? sysSettings.knowledgeSkillCategories
    : DEFAULT_KNOWLEDGE_SKILL_CATEGORIES;

  const competencyCategories = useMemo(() => {
    if (skillTypeFilter === 'aplikasi') return appSkillCategories;
    if (skillTypeFilter === 'pengetahuan') return knowSkillCategories;
    return Array.from(new Set([...appSkillCategories, ...knowSkillCategories]));
  }, [skillTypeFilter, appSkillCategories, knowSkillCategories]);

  const researchTypesSet = useMemo(() => new Set(RESEARCH_PUBLICATION_TYPES), []);
  const writingTypesSet = useMemo(() => new Set(WRITING_PUBLICATION_TYPES), []);

  const getStaffActiveFunctions = (staffId: string): FunctionFilterKey[] => {
    const fn = functionsMap.get(staffId);
    const exp = expertiseMap.get(staffId);
    const pubs = publicationsMap.get(staffId) || [];
    const active: FunctionFilterKey[] = [];

    if (
      (fn?.trainings && fn.trainings.length > 0) ||
      (fn?.programManagements && fn.programManagements.length > 0)
    ) {
      active.push('fungsi-latihan');
    }
    if (fn?.consultations && fn.consultations.length > 0) {
      active.push('fungsi-konsultasi');
    }
    if (
      pubs.some((pub) => researchTypesSet.has(pub.type)) ||
      (exp?.researchAreas && exp.researchAreas.length > 0)
    ) {
      active.push('fungsi-penyelidikan');
    }
    if (pubs.some((pub) => writingTypesSet.has(pub.type))) {
      active.push('fungsi-penerbitan');
    }
    if (
      (fn?.npqelSupervisions && fn.npqelSupervisions.length > 0) ||
      (fn?.programEvaluations && fn.programEvaluations.length > 0)
    ) {
      active.push('fungsi-pentaksiran');
    }
    if (fn?.thinkTankEntries && fn.thinkTankEntries.length > 0) {
      active.push('fungsi-pemikir');
    }
    return active;
  };

  const hasActiveFilters =
    Boolean(queryText.trim()) ||
    (!isL2Locked && deptFilter !== 'ALL') ||
    iabCertFilter !== 'ALL' ||
    iabModuleFilter !== 'ALL' ||
    iabModuleRoleFilter !== 'ALL' ||
    digitalCatFilter !== 'ALL' ||
    digitalDomainFilter !== 'ALL' ||
    skillTypeFilter !== 'ALL' ||
    competencyFilter !== 'ALL' ||
    skillLevelFilter !== 'ALL' ||
    functionFilter !== 'ALL' ||
    expertiseFilter !== 'ALL' ||
    roleExpFilter !== 'ALL' ||
    attendedLevelFilter !== 'ALL' ||
    attendedYearFilter !== 'ALL' ||
    serviceHistoryFilter !== 'ALL';

  const resetAllFilters = () => {
    setQueryText('');
    if (!isL2Locked) setDeptFilter('ALL');
    setIabCertFilter('ALL');
    setIabModuleFilter('ALL');
    setIabModuleRoleFilter('ALL');
    setDigitalCatFilter('ALL');
    setDigitalDomainFilter('ALL');
    setSkillTypeFilter('ALL');
    setCompetencyFilter('ALL');
    setSkillLevelFilter('ALL');
    setFunctionFilter('ALL');
    setExpertiseFilter('ALL');
    setRoleExpFilter('ALL');
    setAttendedLevelFilter('ALL');
    setAttendedYearFilter('ALL');
    setServiceHistoryFilter('ALL');
  };

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const countableProfilesFiltered = countableProfiles.filter((p) => {
      const exp = expertiseMap.get(p.staffId);
      const teachRec = teachingMap.get(p.staffId);
      const achRec = achievementsMap.get(p.staffId);
      const items = compMap.get(p.staffId) || [];
      const digitalEntries = digitalExpMap.get(p.staffId) || [];
      const iabRec = iabMap.get(p.staffId);
      const iabCerts = (iabRec?.certifications || []).filter((c) => c.status === 'Ada');
      const iabModules = iabRec?.modules || [];
      const fn = functionsMap.get(p.staffId);
      const pubs = publicationsMap.get(p.staffId) || [];
      const courses = attendedCourseMap.get(p.staffId) || [];
      const historyList = serviceHistoryMap.get(p.staffId) || [];

      // JABATAN
      if (!isL2Locked && deptFilter !== 'ALL' && p.departmentId !== deptFilter) return false;

      // BAHAGIAN 1: KOMPETENSI IAB
      if (iabCertFilter === 'ANY') {
        if (iabCerts.length === 0) return false;
      } else if (iabCertFilter !== 'ALL') {
        if (!iabCerts.some((c) => c.key === iabCertFilter)) return false;
      }

      if (iabModuleFilter !== 'ALL' || iabModuleRoleFilter !== 'ALL') {
        const matchedModule = iabModules.some((m) => {
          const matchName =
            iabModuleFilter === 'ALL' ||
            iabModuleFilter === 'ANY' ||
            m.moduleName === iabModuleFilter;
          const matchRole =
            iabModuleRoleFilter === 'ALL' || m.contribution === iabModuleRoleFilter;
          return matchName && matchRole;
        });
        if (!matchedModule) return false;
      }

      // BAHAGIAN 2: KOMPETENSI DIGITAL & AI (Kepakaran Utama + Kemahiran)
      if (digitalCatFilter === 'ANY') {
        if (digitalEntries.length === 0) return false;
      } else if (digitalCatFilter !== 'ALL') {
        if (!digitalEntries.some((de) => de.categoryCode === digitalCatFilter)) return false;
      }

      if (digitalDomainFilter !== 'ALL') {
        if (!digitalEntries.some((de) => de.domainCode === digitalDomainFilter)) return false;
      }

      if (skillTypeFilter !== 'ALL' || competencyFilter !== 'ALL' || skillLevelFilter !== 'ALL') {
        const matchedDigital = items.some((i) => {
          const matchType = skillTypeFilter === 'ALL' || i.skillType === skillTypeFilter;
          const matchCat = competencyFilter === 'ALL' || i.categoryName === competencyFilter;
          const matchLevel = skillLevelFilter === 'ALL' || i.level === skillLevelFilter;
          return matchType && matchCat && matchLevel;
        });
        const fallbackMatch =
          skillTypeFilter === 'ALL' &&
          skillLevelFilter === 'ALL' &&
          competencyFilter !== 'ALL' &&
          Boolean(p.digitalCompetencies?.includes(competencyFilter));
        if (!matchedDigital && !fallbackMatch) return false;
      }

      // BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI
      if (functionFilter !== 'ALL') {
        const activeFns = getStaffActiveFunctions(p.staffId);
        if (!activeFns.includes(functionFilter)) return false;
      }

      if (
        expertiseFilter !== 'ALL' &&
        p.primaryExpertise !== expertiseFilter &&
        p.secondaryExpertise !== expertiseFilter
      ) {
        return false;
      }

      if (roleExpFilter === 'facilitator') {
        const ok =
          Boolean(exp?.facilitatorExp?.trim()) ||
          Boolean(fn?.trainings?.some((t) => t.role.toLowerCase().includes('fasilitator'))) ||
          Boolean(
            teachRec?.iabTeachingList?.some((t) =>
              t.teachingType.toLowerCase().includes('fasilitator')
            )
          ) ||
          Boolean(
            teachRec?.externalTeachingList?.some((t) =>
              t.teachingType.toLowerCase().includes('fasilitator')
            )
          );
        if (!ok) return false;
      }
      if (roleExpFilter === 'speaker') {
        const ok =
          Boolean(exp?.speakerExp?.trim()) ||
          Boolean(fn?.trainings?.some((t) => t.role.toLowerCase().includes('penceramah'))) ||
          Boolean(
            teachRec?.iabTeachingList?.some((t) =>
              t.teachingType.toLowerCase().includes('penceramah')
            )
          ) ||
          Boolean(
            teachRec?.externalTeachingList?.some((t) =>
              t.teachingType.toLowerCase().includes('penceramah')
            )
          );
        if (!ok) return false;
      }
      if (roleExpFilter === 'coach') {
        const ok =
          Boolean(exp?.coachExp?.trim()) ||
          Boolean(fn?.trainings?.some((t) => /coach|pembimbing/i.test(t.role))) ||
          Boolean(
            teachRec?.iabTeachingList?.some((t) => /coach|pembimbing/i.test(t.teachingType))
          ) ||
          iabCerts.some((c) => c.key === 'certifiedCoach' || c.key === 'certifiedMasterCoach');
        if (!ok) return false;
      }

      // KURSUS DIHADIRI
      if (attendedLevelFilter === 'ANY') {
        if (courses.length === 0) return false;
      } else if (attendedLevelFilter === 'NONE') {
        if (courses.length > 0) return false;
      } else if (attendedLevelFilter !== 'ALL') {
        if (!courses.some((c) => c.level === attendedLevelFilter)) return false;
      }
      if (attendedYearFilter !== 'ALL') {
        if (!courses.some((c) => String(c.year || '').trim() === attendedYearFilter)) return false;
      }

      // SEJARAH PERKHIDMATAN
      if (serviceHistoryFilter === 'ANY') {
        if (historyList.length === 0) return false;
      } else if (serviceHistoryFilter === 'NONE') {
        if (historyList.length > 0) return false;
      } else if (serviceHistoryFilter === 'GTE_5') {
        const totalHistoryYears = historyList.reduce((s, sh) => s + (Number(sh.durationYears) || 0), 0);
        if (totalHistoryYears < 5) return false;
      }

      if (!q) return true;
      const haystack = [
        p.fullName,
        p.staffId,
        p.position,
        p.departmentName,
        p.highestQualification,
        p.primaryExpertise,
        p.secondaryExpertise,
        ...(p.expertiseKeywords || []),
        ...(p.digitalCompetencies || []),
        ...digitalEntries.map(
          (de) =>
            `${de.categoryCode} ${de.categoryName} ${de.domainCode} ${de.domainName} ${de.subExpertise} ${de.details} ${de.evidences
              .map((ev) => ev.evidenceTypeLabel)
              .join(' ')}`
        ),
        ...items.map((i) => `${i.categoryName} ${i.level} ${i.skillType}`),
        ...iabCerts.map((c) => `${c.label} ${IAB_CERT_SHORT_CODES[c.key]}`),
        ...iabModules.map((m) => `${m.moduleName} ${m.contribution}`),
        ...(teachRec?.iabTeachingList || []).map((t) => `${t.moduleOrField} ${t.teachingType}`),
        ...(teachRec?.schoolTeachingList || []).map((s) => s.subject),
        ...(teachRec?.externalTeachingList || []).map(
          (e) => `${e.institution} ${e.moduleOrField} ${e.teachingType}`
        ),
        ...(achRec?.apcAwards || []).map((a) => `${a.awardName} ${a.year}`),
        ...(achRec?.innovations || []).map((inv) => `${inv.projectName} ${inv.recognition}`),
        ...(achRec?.otherAchievements || []).map((o) => `${o.title} ${o.organization}`),
        ...(fn?.trainings || []).map((t) => `${t.moduleName} ${t.role}`),
        ...(fn?.programManagements || []).map((pm) => `${pm.programName} ${pm.role}`),
        ...(fn?.consultations || []).map((c) => `${c.title} ${c.organization} ${c.consultationType}`),
        ...(fn?.thinkTankEntries || []).map((tt) => `${tt.committeeName} ${tt.focusArea} ${tt.role}`),
        ...pubs.map((pub) => `${pub.type} ${pub.title}`),
        ...courses.map((c) => `${c.courseName} ${c.level} ${c.organizer} ${c.year}`),
        ...historyList.map(
          (sh) =>
            `${sh.positionTitle} ${formatOrganizationWithState(sh.organizationName, sh.state)} ${sh.startYear} ${sh.endYear}`
        ),
        ...(exp?.researchAreas || []),
        ...(exp?.specializations || []),
        exp?.facilitatorExp || '',
        exp?.speakerExp || '',
        exp?.coachExp || '',
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });
    return countableProfilesFiltered;
  }, [
    countableProfiles,
    expertiseMap,
    teachingMap,
    achievementsMap,
    compMap,
    digitalExpMap,
    iabMap,
    functionsMap,
    publicationsMap,
    attendedCourseMap,
    serviceHistoryMap,
    queryText,
    isL2Locked,
    deptFilter,
    iabCertFilter,
    iabModuleFilter,
    iabModuleRoleFilter,
    digitalCatFilter,
    digitalDomainFilter,
    skillTypeFilter,
    competencyFilter,
    skillLevelFilter,
    functionFilter,
    expertiseFilter,
    roleExpFilter,
    attendedLevelFilter,
    attendedYearFilter,
    serviceHistoryFilter,
  ]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#0B1F3B]">Direktori Kepakaran Organisasi IAB</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Carian pakar IAB mengikut Jabatan, Kompetensi IAB, Kompetensi Digital &amp; AI, Kepakaran Mengikut Fungsi, Kursus Dihadiri serta Sejarah Perkhidmatan.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Set Semula Penapis
              </button>
            )}
            <span className="text-xs text-slate-600 font-mono-tabular">
              Menunjukkan {filtered.length} daripada {countableProfiles.length} pegawai
            </span>
          </div>
        </div>

        {/* JABATAN & Carian */}
        <div className="p-4 bg-slate-50/80 border border-slate-200 rounded-xl space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[#0B1F3B]">
            JABATAN
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <select
              value={isL2Locked ? userAccount?.departmentId || '' : deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              disabled={isL2Locked}
              aria-label="JABATAN"
              className="w-full px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600"
            >
              {!isL2Locked && (
                <option value="ALL">
                  {isL1Center ? 'Semua Jabatan (Bawah Pusat)' : 'Semua Jabatan'}
                </option>
              )}
              {accessibleDepts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Cari nama, modul, kepakaran, kemahiran AI, kursus, jawatan terdahulu..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1F3B]"
              />
            </div>
          </div>
        </div>

        {/* 3 BAHAGIAN FILTER */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          {/* BAHAGIAN 1: KOMPETENSI IAB */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <button
              type="button"
              onClick={() => toggleSection('b1')}
              aria-expanded={openSections.b1}
              className={`w-full flex items-center justify-between gap-2 text-left ${
                openSections.b1 ? 'border-b border-slate-100 pb-2.5 mb-3' : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Award className="w-4 h-4 text-[#C69738] shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wide text-[#0B1F3B]">
                  BAHAGIAN 1: KOMPETENSI IAB
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-slate-500">
                {(iabCertFilter !== 'ALL' || iabModuleFilter !== 'ALL' || iabModuleRoleFilter !== 'ALL') && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Aktif
                  </span>
                )}
                <span>{openSections.b1 ? 'Sembunyi' : 'Papar'}</span>
                {openSections.b1 ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </span>
            </button>

            {openSections.b1 && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pensijilan IAB
                </label>
                <select
                  value={iabCertFilter}
                  onChange={(e) => setIabCertFilter(e.target.value as 'ALL' | 'ANY' | IabCertKey)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Pensijilan IAB</option>
                  <option value="ANY">Memiliki Mana-mana Pensijilan IAB</option>
                  {IAB_CERT_DEFINITIONS.map((def) => (
                    <option key={def.key} value={def.key}>
                      {def.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Penggubal / Pembangun Modul / CPD
                </label>
                <select
                  value={iabModuleFilter}
                  onChange={(e) => setIabModuleFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Modul IAB</option>
                  <option value="ANY">Mana-mana Penggubal Modul</option>
                  {iabModuleOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Sumbangan Modul
                </label>
                <select
                  value={iabModuleRoleFilter}
                  onChange={(e) =>
                    setIabModuleRoleFilter(e.target.value as 'ALL' | IabModuleContributionRole)
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Sumbangan Modul</option>
                  {iabModuleRoleOptions.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            )}
          </div>

          {/* BAHAGIAN 2: KOMPETENSI DIGITAL & AI */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <button
              type="button"
              onClick={() => toggleSection('b2')}
              aria-expanded={openSections.b2}
              className={`w-full flex items-center justify-between gap-2 text-left ${
                openSections.b2 ? 'border-b border-slate-100 pb-2.5 mb-3' : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Cpu className="w-4 h-4 text-[#C69738] shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wide text-[#0B1F3B]">
                  BAHAGIAN 2: KOMPETENSI DIGITAL &amp; AI
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-slate-500">
                {(digitalCatFilter !== 'ALL' ||
                  digitalDomainFilter !== 'ALL' ||
                  skillTypeFilter !== 'ALL' ||
                  competencyFilter !== 'ALL' ||
                  skillLevelFilter !== 'ALL') && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Aktif
                  </span>
                )}
                <span>{openSections.b2 ? 'Sembunyi' : 'Papar'}</span>
                {openSections.b2 ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </span>
            </button>

            {openSections.b2 && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kepakaran Utama Digital &amp; AI (K01–K08)
                </label>
                <select
                  value={digitalCatFilter}
                  onChange={(e) => {
                    setDigitalCatFilter(e.target.value);
                    setDigitalDomainFilter('ALL');
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Kategori Kepakaran Utama</option>
                  <option value="ANY">Memiliki Rekod Kepakaran Utama Digital &amp; AI</option>
                  {activeDigitalTaxonomy.map((cat) => (
                    <option key={cat.code} value={cat.code}>
                      {cat.code} – {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Domain Kepakaran Utama
                </label>
                <select
                  value={digitalDomainFilter}
                  onChange={(e) => setDigitalDomainFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Domain Kepakaran</option>
                  {digitalDomainFilterOptions.map((dom) => (
                    <option key={dom.code} value={dom.code}>
                      {dom.code} – {dom.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Jenis Kemahiran
                </label>
                <select
                  value={skillTypeFilter}
                  onChange={(e) => {
                    setSkillTypeFilter(e.target.value as 'ALL' | 'aplikasi' | 'pengetahuan');
                    setCompetencyFilter('ALL');
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Jenis Kemahiran</option>
                  <option value="aplikasi">Kemahiran Aplikasi</option>
                  <option value="pengetahuan">Kemahiran Pengetahuan</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kompetensi AI / Digital
                </label>
                <select
                  value={competencyFilter}
                  onChange={(e) => setCompetencyFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Kompetensi AI/Digital</option>
                  {competencyCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tahap Penguasaan
                </label>
                <select
                  value={skillLevelFilter}
                  onChange={(e) =>
                    setSkillLevelFilter(e.target.value as 'ALL' | CompetencyItem['level'])
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Tahap Penguasaan</option>
                  {Array.from(
                    new Set([
                      ...COMPETENCY_LEVELS,
                      ...(sysSettings?.applicationCompetencyLevels || []),
                      ...(sysSettings?.knowledgeCompetencyLevels || []),
                    ])
                  ).map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            )}
          </div>

          {/* BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI */}
          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <button
              type="button"
              onClick={() => toggleSection('b3')}
              aria-expanded={openSections.b3}
              className={`w-full flex items-center justify-between gap-2 text-left ${
                openSections.b3 ? 'border-b border-slate-100 pb-2.5 mb-3' : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <Briefcase className="w-4 h-4 text-[#C69738] shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wide text-[#0B1F3B]">
                  BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-slate-500">
                {(functionFilter !== 'ALL' || expertiseFilter !== 'ALL' || roleExpFilter !== 'ALL') && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Aktif
                  </span>
                )}
                <span>{openSections.b3 ? 'Sembunyi' : 'Papar'}</span>
                {openSections.b3 ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </span>
            </button>

            {openSections.b3 && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Fungsi Utama IAB
                </label>
                <select
                  value={functionFilter}
                  onChange={(e) => setFunctionFilter(e.target.value as FunctionFilterKey)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Fungsi (Fungsi 1–6)</option>
                  {FUNCTION_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Bidang Kepakaran
                </label>
                <select
                  value={expertiseFilter}
                  onChange={(e) => setExpertiseFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Bidang Kepakaran</option>
                  {expertiseCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Peranan Pengalaman
                </label>
                <select
                  value={roleExpFilter}
                  onChange={(e) =>
                    setRoleExpFilter(
                      e.target.value as 'ALL' | 'facilitator' | 'speaker' | 'coach'
                    )
                  }
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Peranan</option>
                  <option value="facilitator">Fasilitator</option>
                  <option value="speaker">Penceramah</option>
                  <option value="coach">Jurulatih / Coach</option>
                </select>
              </div>
            </div>
            )}
          </div>
        </div>

        {/* BAHAGIAN 4: KURSUS DIHADIRI & SEJARAH PERKHIDMATAN */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
          <div className="lg:col-span-2 border border-slate-200 rounded-xl p-4 bg-white">
            <button
              type="button"
              onClick={() => toggleSection('b4')}
              aria-expanded={openSections.b4}
              className={`w-full flex items-center justify-between gap-2 text-left ${
                openSections.b4 ? 'border-b border-slate-100 pb-2.5 mb-3' : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <CalendarDays className="w-4 h-4 text-[#C69738] shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wide text-[#0B1F3B]">
                  KURSUS DIHADIRI (PROGRAM / LATIHAN / KURSUS / SEMINAR)
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-slate-500">
                {(attendedLevelFilter !== 'ALL' || attendedYearFilter !== 'ALL') && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Aktif
                  </span>
                )}
                <span>{openSections.b4 ? 'Sembunyi' : 'Papar'}</span>
                {openSections.b4 ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </span>
            </button>
            {openSections.b4 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Status / Peringkat Kursus Dihadiri
                </label>
                <select
                  value={attendedLevelFilter}
                  onChange={(e) => setAttendedLevelFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Rekod Kursus Dihadiri</option>
                  <option value="ANY">Mempunyai Rekod Kursus Dihadiri</option>
                  <option value="NONE">Tiada Rekod Kursus Dihadiri</option>
                  {attendedCourseLevelsAvailable.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      Peringkat {lvl}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tahun Kursus Dihadiri
                </label>
                <select
                  value={attendedYearFilter}
                  onChange={(e) => setAttendedYearFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="ALL">Semua Tahun</option>
                  {attendedCourseYearsAvailable.map((yr) => (
                    <option key={yr} value={yr}>
                      Tahun {yr}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            )}
          </div>

          <div className="border border-slate-200 rounded-xl p-4 bg-white">
            <button
              type="button"
              onClick={() => toggleSection('b5')}
              aria-expanded={openSections.b5}
              className={`w-full flex items-center justify-between gap-2 text-left ${
                openSections.b5 ? 'border-b border-slate-100 pb-2.5 mb-3' : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <History className="w-4 h-4 text-[#C69738] shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wide text-[#0B1F3B]">
                  SEJARAH PERKHIDMATAN
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-slate-500">
                {serviceHistoryFilter !== 'ALL' && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                    Aktif
                  </span>
                )}
                <span>{openSections.b5 ? 'Sembunyi' : 'Papar'}</span>
                {openSections.b5 ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" />
                )}
              </span>
            </button>
            {openSections.b5 && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Status Rekod Jawatan Terdahulu
              </label>
              <select
                value={serviceHistoryFilter}
                onChange={(e) =>
                  setServiceHistoryFilter(e.target.value as 'ALL' | 'ANY' | 'NONE' | 'GTE_5')
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Rekod Sejarah Perkhidmatan</option>
                <option value="ANY">Mempunyai Rekod Sejarah Perkhidmatan</option>
                <option value="GTE_5">Tempoh Terkumpul &ge; 5 Tahun</option>
                <option value="NONE">Tiada Rekod Sejarah Perkhidmatan</option>
              </select>
            </div>
            )}
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <UserCheck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#0B1F3B]">Tiada pakar menepati kriteria carian</p>
          <p className="text-xs text-slate-500 mt-1">
            Cuba ubah atau kosongkan penapis carian anda.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const exp = expertiseMap.get(p.staffId);
            const teachRec = teachingMap.get(p.staffId);
            const achRec = achievementsMap.get(p.staffId);
            const items = compMap.get(p.staffId) || [];
            const digitalEntries = digitalExpMap.get(p.staffId) || [];
            const appItems = items.filter((i) => i.skillType === 'aplikasi');
            const knowItems = items.filter((i) => i.skillType === 'pengetahuan');
            const iabRec = iabMap.get(p.staffId);
            const iabCertCodes = (iabRec?.certifications || [])
              .filter((c) => c.status === 'Ada')
              .map((c) => IAB_CERT_SHORT_CODES[c.key]);
            const iabModules = iabRec?.modules || [];
            const activeFns = getStaffActiveFunctions(p.staffId);
            const activeFnLabels = FUNCTION_OPTIONS.filter((f) => activeFns.includes(f.key)).map(
              (f) => f.shortLabel
            );
            const teachCount =
              (teachRec?.iabTeachingList?.length || 0) +
              (teachRec?.schoolTeachingList?.length || 0) +
              (teachRec?.externalTeachingList?.length || 0);
            const achCount =
              (achRec?.apcAwards?.length || 0) +
              (achRec?.innovations?.length || 0) +
              (achRec?.otherAchievements?.length || 0);
            const courses = attendedCourseMap.get(p.staffId) || [];
            const totalCourseDays = courses.reduce((sum, c) => sum + (c.durationDays || 0), 0);
            const historyList = serviceHistoryMap.get(p.staffId) || [];
            const totalHistoryYears = historyList.reduce(
              (sum, sh) => sum + (Number(sh.durationYears) || 0),
              0
            );
            const expSummary =
              exp?.facilitatorExp || exp?.speakerExp || exp?.coachExp || exp?.professionalExp || '';

            return (
              <div
                key={p.staffId}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3.5">
                    <DriveImage
                      driveFileId={p.photoDisplayUrl}
                      fullName={p.fullName}
                      className="w-14 h-14 rounded-xl"
                    />
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-[#0B1F3B] truncate">{p.fullName}</h3>
                      <p className="text-xs text-slate-600 truncate">
                        {p.position || 'Jawatan belum diisi'}
                        {p.grade ? ` · ${p.grade}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">
                        {p.departmentName || 'Jabatan belum ditetapkan'}
                      </p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-100 space-y-1.5 text-xs">
                    <div className="text-slate-800">
                      <span className="font-semibold text-[#0B1F3B]">
                        Kepakaran Utama (Digital &amp; AI):
                      </span>{' '}
                      {digitalEntries.length > 0 ? (
                        <ul className="mt-1 space-y-1">
                          {digitalEntries.slice(0, 3).map((de) => (
                            <li key={de.id} className="text-xs text-slate-700 leading-snug">
                              <span className="font-semibold text-[#0B1F3B]">
                                {de.categoryCode} · {de.subExpertise}
                              </span>{' '}
                              <span className="text-slate-500">
                                ({de.domainCode} {de.domainName})
                              </span>
                            </li>
                          ))}
                          {digitalEntries.length > 3 && (
                            <li className="text-[11px] font-medium text-blue-700">
                              +{digitalEntries.length - 3} kepakaran utama lagi
                            </li>
                          )}
                        </ul>
                      ) : (
                        <span className="text-slate-500">Belum diisi</span>
                      )}
                    </div>
                    {p.primaryExpertise && (
                      <p className="text-slate-700">
                        <span className="font-semibold text-[#0B1F3B]">
                          Bidang Kepakaran (Profil):
                        </span>{' '}
                        {p.primaryExpertise}
                      </p>
                    )}
                    {(iabCertCodes.length > 0 || iabModules.length > 0) && (
                      <p className="text-slate-700">
                        <span className="font-semibold text-[#0B1F3B]">Kompetensi IAB:</span>{' '}
                        {iabCertCodes.length > 0 ? iabCertCodes.join(', ') : 'Tiada pensijilan'}
                        {iabModules.length > 0
                          ? ` · Modul: ${iabModules
                              .slice(0, 2)
                              .map((m) => m.moduleName)
                              .join(', ')}${iabModules.length > 2 ? ` +${iabModules.length - 2}` : ''}`
                          : ''}
                      </p>
                    )}
                    {appItems.length > 0 && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Aplikasi AI:</span>{' '}
                        {appItems
                          .slice(0, 3)
                          .map((i) => `${i.categoryName} (${i.level})`)
                          .join(' · ')}
                        {appItems.length > 3 ? ` +${appItems.length - 3}` : ''}
                      </p>
                    )}
                    {knowItems.length > 0 && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Pengetahuan AI:</span>{' '}
                        {knowItems
                          .slice(0, 3)
                          .map((i) => `${i.categoryName} (${i.level})`)
                          .join(' · ')}
                        {knowItems.length > 3 ? ` +${knowItems.length - 3}` : ''}
                      </p>
                    )}
                    {items.length === 0 && p.digitalCompetencies?.length > 0 && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Kompetensi AI/Digital:</span>{' '}
                        {p.digitalCompetencies.slice(0, 3).join(' · ')}
                      </p>
                    )}
                    {activeFnLabels.length > 0 && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Fungsi Aktif:</span>{' '}
                        {activeFnLabels.join(' · ')}
                      </p>
                    )}
                    {(p.highestQualification || teachCount > 0 || achCount > 0) && (
                      <p className="text-slate-600">
                        {p.highestQualification ? `Kelulusan: ${p.highestQualification}` : ''}
                        {teachCount > 0
                          ? `${p.highestQualification ? ' · ' : ''}Mengajar: ${teachCount} rekod`
                          : ''}
                        {achCount > 0
                          ? `${p.highestQualification || teachCount > 0 ? ' · ' : ''}Pencapaian: ${achCount} rekod`
                          : ''}
                      </p>
                    )}
                    {courses.length > 0 && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Kursus Dihadiri:</span>{' '}
                        {courses.length} rekod ({totalCourseDays} hari) ·{' '}
                        {courses
                          .slice(0, 2)
                          .map((c) => `${c.courseName} (${c.level})`)
                          .join(', ')}
                        {courses.length > 2 ? ` +${courses.length - 2}` : ''}
                      </p>
                    )}
                    {historyList.length > 0 && (
                      <p className="text-slate-600">
                        <span className="font-semibold text-slate-700">Sejarah Perkhidmatan:</span>{' '}
                        {historyList.length} jawatan ({totalHistoryYears} tahun) ·{' '}
                        {historyList
                          .slice(0, 2)
                          .map((sh) => `${sh.positionTitle} (${sh.startYear}–${sh.endYear})`)
                          .join(', ')}
                        {historyList.length > 2 ? ` +${historyList.length - 2}` : ''}
                      </p>
                    )}
                    {expSummary && (
                      <p className="text-slate-500 line-clamp-2">{expSummary}</p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => onGeneratePdfFor(p.staffId)}
                    className="flex-1 py-2 px-3 text-xs font-semibold text-[#0B1F3B] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
                  >
                    Lihat Curriculum Vitae (CV)
                  </button>
                  <button
                    type="button"
                    onClick={() => onGeneratePdfFor(p.staffId)}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
