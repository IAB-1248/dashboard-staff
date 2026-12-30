import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Award, Briefcase, CalendarDays, ChevronDown, ChevronUp, Cpu, History, Info, Layers, Search, Users } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  ATTENDED_COURSE_LEVELS,
  DEFAULT_APPLICATION_SKILL_CATEGORIES,
  DEFAULT_EXPERTISE_CATEGORIES,
  DEFAULT_KNOWLEDGE_SKILL_CATEGORIES,
  DIGITAL_EXPERTISE_TAXONOMY,
  IAB_CERT_DEFINITIONS,
  IAB_CERT_SHORT_CODES,
  RESEARCH_PUBLICATION_TYPES,
  WRITING_PUBLICATION_TYPES,
  formatOrganizationWithState,
  isCountableStaff,
} from '../lib/constants';
import {
  formatStaffFilterLabel,
  getStaffFilterSearchText,
} from '../lib/staffDisplay';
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
  IabCompetencyRecord,
  OrganizationCenter,
  Publication,
  ServiceHistoryRecord,
  StaffAchievementsRecord,
  StaffFunctionsRecord,
  StaffProfile,
  SystemSetting,
  TeachingExperienceRecord,
} from '../types/iab';

interface CapacityAnalysisPageProps {
  profiles: StaffProfile[];
  competencyRecords?: CompetencyRecord[];
  digitalExpertiseRecords?: DigitalExpertiseRecord[];
  iabCompetencyRecords?: IabCompetencyRecord[];
  attendedCourseRecords?: AttendedCourseRecord[];
  serviceHistoryRecords?: ServiceHistoryRecord[];
  sysSettings?: SystemSetting | null;
  organizations?: OrganizationCenter[];
  departments: Department[];
}

const IAB_CERT_COLORS = ['#4F46E5', '#7C3AED', '#0284C7', '#0D9488', '#059669', '#D97706'];
const FUNCTION_COLORS = ['#0284C7', '#0D9488', '#7C3AED', '#D97706', '#059669', '#E11D48'];
const QUAL_COLORS = ['#0B1F3B', '#0284C7', '#0D9488', '#D97706', '#7C3AED', '#E11D48', '#64748B'];
const LEVEL_COLORS: Record<string, string> = {
  Asas: '#F59E0B',
  Pertengahan: '#8B5CF6',
  Lanjutan: '#0284C7',
  Pakar: '#059669',
};

function pct(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}

export const CapacityAnalysisPage: React.FC<CapacityAnalysisPageProps> = ({
  profiles,
  competencyRecords = [],
  digitalExpertiseRecords = [],
  iabCompetencyRecords = [],
  attendedCourseRecords = [],
  serviceHistoryRecords = [],
  sysSettings: propSysSettings,
  organizations = [],
  departments,
}) => {
  const { userAccount } = useAuth();
  const [localSettings, setLocalSettings] = useState<SystemSetting | null>(null);
  const [expertiseMap, setExpertiseMap] = useState<Map<string, ExpertiseRecord>>(new Map());
  const [teachingMap, setTeachingMap] = useState<Map<string, TeachingExperienceRecord>>(new Map());
  const [achievementsMap, setAchievementsMap] = useState<Map<string, StaffAchievementsRecord>>(new Map());
  const [functionsMap, setFunctionsMap] = useState<Map<string, StaffFunctionsRecord>>(new Map());
  const [publicationsMap, setPublicationsMap] = useState<Map<string, Publication[]>>(new Map());

  const [deptFilter, setDeptFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [staffFilter, setStaffFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [skillTypeView, setSkillTypeView] = useState<'ALL' | 'aplikasi' | 'pengetahuan'>('ALL');
  const [courseYearFilter, setCourseYearFilter] = useState('ALL');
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
    if (skillTypeView === 'aplikasi') return appSkillCategories;
    if (skillTypeView === 'pengetahuan') return knowSkillCategories;
    return Array.from(new Set([...appSkillCategories, ...knowSkillCategories]));
  }, [skillTypeView, appSkillCategories, knowSkillCategories]);

  const isL2Locked = userAccount?.role === 'L2' && !userAccount?.isAdmin;
  const isL1Center = userAccount?.role === 'L1' && !userAccount?.isAdmin;

  const accessibleDepts = useMemo(() => {
    if (isL2Locked) {
      return departments.filter((d) => d.id === userAccount?.departmentId);
    }
    if (isL1Center) {
      return departments.filter((d) => d.centerId === userAccount?.centerId);
    }
    return departments;
  }, [
    departments,
    isL2Locked,
    isL1Center,
    userAccount?.departmentId,
    userAccount?.centerId,
  ]);

  const roleScopedStaffOptions = useMemo(() => {
    return profiles
      .filter((p) => {
        if (!isCountableStaff(p)) return false;
        if (isL2Locked && userAccount?.departmentId && p.departmentId !== userAccount.departmentId) {
          return false;
        }
        if (isL1Center && userAccount?.centerId && p.centerId !== userAccount.centerId) {
          return false;
        }
        if (!isL2Locked && deptFilter !== 'ALL' && p.departmentId !== deptFilter) return false;
        return true;
      })
      .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '', 'ms'));
  }, [
    profiles,
    isL2Locked,
    isL1Center,
    userAccount?.departmentId,
    userAccount?.centerId,
    deptFilter,
  ]);

  const scopedProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roleScopedStaffOptions.filter((p) => {
      const digitalEntries = digitalExpMap.get(p.staffId) || [];
      if (categoryFilter !== 'ALL') {
        if (categoryFilter.startsWith('DIGCAT:')) {
          const code = categoryFilter.slice('DIGCAT:'.length);
          if (!digitalEntries.some((de) => de.categoryCode === code)) return false;
        } else {
          const matchedProfile =
            p.primaryExpertise === categoryFilter || p.secondaryExpertise === categoryFilter;
          const matchedDigital = digitalEntries.some(
            (de) =>
              de.categoryName === categoryFilter ||
              de.domainName === categoryFilter ||
              de.subExpertise === categoryFilter
          );
          if (!matchedProfile && !matchedDigital) return false;
        }
      }
      if (staffFilter !== 'ALL' && p.staffId !== staffFilter) {
        return false;
      }
      if (q) {
        const digitalHay = digitalEntries
          .map(
            (de) =>
              `${de.categoryCode} ${de.categoryName} ${de.domainCode} ${de.domainName} ${de.subExpertise} ${de.details}`
          )
          .join(' ');
        const courseHay = (attendedCourseMap.get(p.staffId) || [])
          .map((c) => `${c.courseName} ${c.level} ${c.organizer} ${c.year}`)
          .join(' ');
        const historyHay = (serviceHistoryMap.get(p.staffId) || [])
          .map(
            (sh) =>
              `${sh.positionTitle} ${formatOrganizationWithState(sh.organizationName, sh.state)} ${sh.startYear} ${sh.endYear}`
          )
          .join(' ');
        const staffSearchHay = getStaffFilterSearchText(p, organizations, departments);
        const hay = `${staffSearchHay} ${digitalHay} ${courseHay} ${historyHay}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    roleScopedStaffOptions,
    digitalExpMap,
    attendedCourseMap,
    serviceHistoryMap,
    categoryFilter,
    staffFilter,
    searchQuery,
    organizations,
    departments,
  ]);

  const totalDenominator = scopedProfiles.length;
  const filledExpertiseCount = scopedProfiles.filter(
    (p) => (digitalExpMap.get(p.staffId)?.length || 0) > 0
  ).length;
  const unfilledExpertiseCount = totalDenominator - filledExpertiseCount;
  const filledProfileExpertiseCount = scopedProfiles.filter((p) =>
    Boolean(p.primaryExpertise?.trim())
  ).length;
  const filledCompCount = scopedProfiles.filter((p) => {
    const items = compMap.get(p.staffId) || [];
    const digEntries = digitalExpMap.get(p.staffId) || [];
    return items.length > 0 || digEntries.length > 0 || (p.digitalCompetencies?.length || 0) > 0;
  }).length;
  const filledIabCount = scopedProfiles.filter((p) => {
    const rec = iabMap.get(p.staffId);
    if (!rec) return false;
    const hasCert = (rec.certifications || []).some((c) => c.status === 'Ada');
    const hasMod = (rec.modules || []).length > 0;
    return hasCert || hasMod;
  }).length;
  const incompleteProfilesCount = scopedProfiles.filter((p) => (p.completionPercent || 0) < 100).length;
  const avgCompletion =
    totalDenominator > 0
      ? Math.round(
          scopedProfiles.reduce((acc, p) => acc + (p.completionPercent || 0), 0) / totalDenominator
        )
      : 0;

  const dataSufficiencyWarning = avgCompletion < 75 || unfilledExpertiseCount > 0;

  // =========================================================
  // BAHAGIAN 1: KOMPETENSI IAB
  // =========================================================
  const iabCertStats = useMemo(() => {
    return IAB_CERT_DEFINITIONS.map((def, idx) => {
      const count = scopedProfiles.filter((p) => {
        const rec = iabMap.get(p.staffId);
        return (rec?.certifications || []).some((c) => c.key === def.key && c.status === 'Ada');
      }).length;
      return {
        key: def.key,
        code: IAB_CERT_SHORT_CODES[def.key],
        label: def.label,
        count,
        percent: pct(count, totalDenominator),
        color: IAB_CERT_COLORS[idx % IAB_CERT_COLORS.length],
      };
    });
  }, [scopedProfiles, iabMap, totalDenominator]);

  const moduleBuilderCount = useMemo(() => {
    return scopedProfiles.filter((p) => {
      const rec = iabMap.get(p.staffId);
      return (rec?.modules || []).length > 0;
    }).length;
  }, [scopedProfiles, iabMap]);

  const iabModuleRoleChartData = useMemo(() => {
    const map = new Map<
      string,
      { name: string; fullName: string; KPR: number; PRU: number; Ahli: number; total: number }
    >();
    for (const p of scopedProfiles) {
      const rec = iabMap.get(p.staffId);
      for (const mod of rec?.modules || []) {
        const name = mod.moduleName?.trim();
        if (!name) continue;
        const entry = map.get(name) || {
          name: name.length > 28 ? `${name.slice(0, 26)}...` : name,
          fullName: name,
          KPR: 0,
          PRU: 0,
          Ahli: 0,
          total: 0,
        };
        if (mod.contribution === 'KETUA PAKAR RUJUK (KPR)') entry.KPR += 1;
        else if (mod.contribution === 'PAKAR RUJUK UTAMA (PRU)') entry.PRU += 1;
        else entry.Ahli += 1;
        entry.total += 1;
        map.set(name, entry);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 8);
  }, [scopedProfiles, iabMap]);

  // =========================================================
  // BAHAGIAN 2: KOMPETENSI DIGITAL & AI
  // =========================================================
  const digitalSummary = useMemo(() => {
    let staffAdvanced = 0;
    let staffCertified = 0;
    let aplikasiEntries = 0;
    let pengetahuanEntries = 0;
    const levelCounts: Record<string, number> = {
      Asas: 0,
      Pertengahan: 0,
      Lanjutan: 0,
      Pakar: 0,
    };

    for (const p of scopedProfiles) {
      const items = compMap.get(p.staffId) || [];
      const filteredItems = items.filter(
        (i) => skillTypeView === 'ALL' || i.skillType === skillTypeView
      );
      if (filteredItems.some((i) => i.level === 'Lanjutan' || i.level === 'Pakar')) {
        staffAdvanced += 1;
      }
      if (filteredItems.some((i) => i.hasCertificate)) {
        staffCertified += 1;
      }
      for (const item of items) {
        if (item.skillType === 'aplikasi') aplikasiEntries += 1;
        else pengetahuanEntries += 1;
      }
      for (const item of filteredItems) {
        if (levelCounts[item.level] !== undefined) {
          levelCounts[item.level] += 1;
        }
      }
    }

    const levelDonut = (['Pakar', 'Lanjutan', 'Pertengahan', 'Asas'] as CompetencyItem['level'][])
      .map((lvl) => ({
        name: lvl,
        value: levelCounts[lvl],
        color: LEVEL_COLORS[lvl],
      }))
      .filter((d) => d.value > 0);

    const certDonut = [
      { name: 'Ada Sijil AI / Digital', value: staffCertified, color: '#059669' },
      {
        name: 'Belum Ada Sijil',
        value: Math.max(0, totalDenominator - staffCertified),
        color: '#CBD5E1',
      },
    ];

    return {
      staffAdvanced,
      staffCertified,
      aplikasiEntries,
      pengetahuanEntries,
      levelDonut,
      certDonut,
    };
  }, [scopedProfiles, compMap, skillTypeView, totalDenominator]);

  const digitalPrimaryExpertiseAnalytics = useMemo(() => {
    let totalEntries = 0;
    let totalEvidences = 0;
    let staffWithEvidence = 0;

    for (const p of scopedProfiles) {
      const entries = digitalExpMap.get(p.staffId) || [];
      totalEntries += entries.length;
      const evCount = entries.reduce((sum, e) => sum + (e.evidences?.length || 0), 0);
      totalEvidences += evCount;
      if (evCount > 0) staffWithEvidence += 1;
    }

    const categoryRows = activeDigitalTaxonomy.map((cat) => {
      let staffCount = 0;
      let entryCount = 0;
      const coveredDomainCodes = new Set<string>();
      const subExpertiseCounts = new Map<string, number>();

      for (const p of scopedProfiles) {
        const entries = digitalExpMap.get(p.staffId) || [];
        const matched = entries.filter((e) => e.categoryCode === cat.code);
        if (matched.length > 0) {
          staffCount += 1;
          entryCount += matched.length;
          for (const m of matched) {
            if (m.domainCode) coveredDomainCodes.add(m.domainCode);
            if (m.subExpertise) {
              subExpertiseCounts.set(m.subExpertise, (subExpertiseCounts.get(m.subExpertise) || 0) + 1);
            }
          }
        }
      }

      const topSubs = Array.from(subExpertiseCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, cnt]) => `${name} (${cnt})`);

      let statusText = 'Kapasiti Mencukupi';
      if (staffCount === 0) statusText = 'Tiada Rekod';
      else if (staffCount === 1) statusText = 'Kebergantungan Tunggal (1 Pakar)';

      return {
        code: cat.code,
        name: cat.name,
        shortLabel: `${cat.code} – ${cat.name.length > 26 ? `${cat.name.slice(0, 24)}...` : cat.name}`,
        staffCount,
        entryCount,
        domainCoveredCount: coveredDomainCodes.size,
        totalDomains: cat.domains.length,
        pct: pct(staffCount, totalDenominator),
        statusText,
        topSubs,
      };
    });

    return {
      totalEntries,
      totalEvidences,
      staffWithEvidence,
      categoryRows,
    };
  }, [scopedProfiles, digitalExpMap, totalDenominator, activeDigitalTaxonomy]);

  const competencyBarData = useMemo(() => {
    return competencyCategories.map((cat) => {
      let asas = 0;
      let pertengahan = 0;
      let lanjutan = 0;
      let pakar = 0;

      for (const p of scopedProfiles) {
        const items = compMap.get(p.staffId) || [];
        const matched = items.filter(
          (i) =>
            i.categoryName === cat &&
            (skillTypeView === 'ALL' || i.skillType === skillTypeView)
        );
        if (matched.length > 0) {
          const priority: Record<string, number> = { Pakar: 4, Lanjutan: 3, Pertengahan: 2, Asas: 1 };
          const best = matched.reduce((acc, cur) =>
            (priority[cur.level] ?? 0) > (priority[acc.level] ?? 0) ? cur : acc
          );
          if (best.level === 'Pakar') pakar += 1;
          else if (best.level === 'Lanjutan') lanjutan += 1;
          else if (best.level === 'Pertengahan') pertengahan += 1;
          else asas += 1;
        } else if (items.length === 0 && p.digitalCompetencies?.includes(cat)) {
          asas += 1;
        }
      }

      return {
        name: cat,
        pakar,
        lanjutan,
        pertengahan,
        asas,
        jumlah: pakar + lanjutan + pertengahan + asas,
      };
    });
  }, [scopedProfiles, compMap, competencyCategories, skillTypeView]);

  // =========================================================
  // BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI
  // =========================================================
  const functionCapacityCards = useMemo(() => {
    let f1Staff = 0;
    let f1Records = 0;
    let f2Staff = 0;
    let f2Records = 0;
    let f3Staff = 0;
    let f3Records = 0;
    let f4Staff = 0;
    let f4Records = 0;
    let f5Staff = 0;
    let f5Records = 0;
    let f6Staff = 0;
    let f6Records = 0;

    for (const p of scopedProfiles) {
      const fn = functionsMap.get(p.staffId);
      const pubs = publicationsMap.get(p.staffId) || [];

      const latihanCount = (fn?.trainings?.length || 0) + (fn?.programManagements?.length || 0);
      if (latihanCount > 0) {
        f1Staff += 1;
        f1Records += latihanCount;
      }

      const konsultasiCount = fn?.consultations?.length || 0;
      if (konsultasiCount > 0) {
        f2Staff += 1;
        f2Records += konsultasiCount;
      }

      const researchCount = pubs.filter((x) => RESEARCH_PUBLICATION_TYPES.includes(x.type)).length;
      if (researchCount > 0) {
        f3Staff += 1;
        f3Records += researchCount;
      }

      const writingCount = pubs.filter((x) => WRITING_PUBLICATION_TYPES.includes(x.type)).length;
      if (writingCount > 0) {
        f4Staff += 1;
        f4Records += writingCount;
      }

      const pentaksiranCount =
        (fn?.npqelSupervisions?.length || 0) + (fn?.programEvaluations?.length || 0);
      if (pentaksiranCount > 0) {
        f5Staff += 1;
        f5Records += pentaksiranCount;
      }

      const pemikirCount = fn?.thinkTankEntries?.length || 0;
      if (pemikirCount > 0) {
        f6Staff += 1;
        f6Records += pemikirCount;
      }
    }

    return [
      {
        key: 'fungsi-latihan',
        code: 'F1',
        label: 'Latihan & Pembangunan',
        staffCount: f1Staff,
        recordCount: f1Records,
        color: FUNCTION_COLORS[0],
        bgTint: 'bg-sky-50 border-sky-200',
        textAccent: 'text-sky-700',
      },
      {
        key: 'fungsi-konsultasi',
        code: 'F2',
        label: 'Konsultasi',
        staffCount: f2Staff,
        recordCount: f2Records,
        color: FUNCTION_COLORS[1],
        bgTint: 'bg-teal-50 border-teal-200',
        textAccent: 'text-teal-700',
      },
      {
        key: 'fungsi-penyelidikan',
        code: 'F3',
        label: 'Penyelidikan',
        staffCount: f3Staff,
        recordCount: f3Records,
        color: FUNCTION_COLORS[2],
        bgTint: 'bg-violet-50 border-violet-200',
        textAccent: 'text-violet-700',
      },
      {
        key: 'fungsi-penerbitan',
        code: 'F4',
        label: 'Penerbitan',
        staffCount: f4Staff,
        recordCount: f4Records,
        color: FUNCTION_COLORS[3],
        bgTint: 'bg-amber-50 border-amber-200',
        textAccent: 'text-amber-700',
      },
      {
        key: 'fungsi-pentaksiran',
        code: 'F5',
        label: 'Pentaksiran',
        staffCount: f5Staff,
        recordCount: f5Records,
        color: FUNCTION_COLORS[4],
        bgTint: 'bg-emerald-50 border-emerald-200',
        textAccent: 'text-emerald-700',
      },
      {
        key: 'fungsi-pemikir',
        code: 'F6',
        label: 'Pasukan Pemikir',
        staffCount: f6Staff,
        recordCount: f6Records,
        color: FUNCTION_COLORS[5],
        bgTint: 'bg-rose-50 border-rose-200',
        textAccent: 'text-rose-700',
      },
    ];
  }, [scopedProfiles, functionsMap, publicationsMap]);

  const roleExpCounts = useMemo(() => {
    let facilitator = 0;
    let speaker = 0;
    let coach = 0;
    let teachingRecords = 0;
    let achievementRecords = 0;
    for (const p of scopedProfiles) {
      const exp = expertiseMap.get(p.staffId);
      const fn = functionsMap.get(p.staffId);
      const teach = teachingMap.get(p.staffId);
      const ach = achievementsMap.get(p.staffId);
      const iab = iabMap.get(p.staffId);

      const isFac =
        Boolean(exp?.facilitatorExp?.trim()) ||
        Boolean(fn?.trainings?.some((t) => t.role.toLowerCase().includes('fasilitator'))) ||
        Boolean(teach?.iabTeachingList?.some((t) => t.teachingType.toLowerCase().includes('fasilitator'))) ||
        Boolean(teach?.externalTeachingList?.some((t) => t.teachingType.toLowerCase().includes('fasilitator')));
      const isSpk =
        Boolean(exp?.speakerExp?.trim()) ||
        Boolean(fn?.trainings?.some((t) => t.role.toLowerCase().includes('penceramah'))) ||
        Boolean(teach?.iabTeachingList?.some((t) => t.teachingType.toLowerCase().includes('penceramah'))) ||
        Boolean(teach?.externalTeachingList?.some((t) => t.teachingType.toLowerCase().includes('penceramah')));
      const isCoach =
        Boolean(exp?.coachExp?.trim()) ||
        Boolean(fn?.trainings?.some((t) => /coach|pembimbing/i.test(t.role))) ||
        Boolean(teach?.iabTeachingList?.some((t) => /coach|pembimbing/i.test(t.teachingType))) ||
        Boolean(
          iab?.certifications?.some(
            (c) => c.status === 'Ada' && (c.key === 'certifiedCoach' || c.key === 'certifiedMasterCoach')
          )
        );

      if (isFac) facilitator += 1;
      if (isSpk) speaker += 1;
      if (isCoach) coach += 1;
      if (
        (teach?.iabTeachingList?.length || 0) +
          (teach?.schoolTeachingList?.length || 0) +
          (teach?.externalTeachingList?.length || 0) >
        0
      ) {
        teachingRecords += 1;
      }
      if (
        (ach?.apcAwards?.length || 0) +
          (ach?.innovations?.length || 0) +
          (ach?.otherAchievements?.length || 0) >
        0
      ) {
        achievementRecords += 1;
      }
    }
    return { facilitator, speaker, coach, teachingRecords, achievementRecords };
  }, [scopedProfiles, expertiseMap, functionsMap, teachingMap, achievementsMap, iabMap]);

  const qualPieData = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of scopedProfiles) {
      const k = p.highestQualification?.trim() || 'Belum Diisi';
      m.set(k, (m.get(k) || 0) + 1);
    }
    return Array.from(m.entries()).map(([name, value]) => ({ name, value }));
  }, [scopedProfiles]);

  const instructorDonutData = useMemo(() => {
    const lecturers = scopedProfiles.filter((p) => p.isLecturer).length;
    const nonLecturers = totalDenominator - lecturers;
    return [
      { name: 'Tenaga Pengajar / Pensyarah', value: lecturers },
      { name: 'Bukan Pensyarah', value: nonLecturers },
    ];
  }, [scopedProfiles, totalDenominator]);

  const gapRows = useMemo(() => {
    return expertiseCategories
      .map((cat) => {
        const primaryCount = scopedProfiles.filter((p) => p.primaryExpertise === cat).length;
        const secondaryCount = scopedProfiles.filter((p) => p.secondaryExpertise === cat).length;
        const totalCapable = scopedProfiles.filter(
          (p) => p.primaryExpertise === cat || p.secondaryExpertise === cat
        ).length;
        const percent =
          filledProfileExpertiseCount > 0
            ? Math.round((totalCapable / filledProfileExpertiseCount) * 100)
            : 0;

        let statusText = 'Kapasiti Mencukupi';
        if (totalCapable === 0) {
          statusText = dataSufficiencyWarning
            ? 'Tiada Rekod (Semak Kelengkapan Data)'
            : 'Jurang Kritikal (0 Pakar)';
        } else if (totalCapable === 1) {
          statusText = 'Risiko Kebergantungan Tunggal (1 Pakar)';
        }
        return {
          category: cat,
          shortName: cat.length > 26 ? `${cat.slice(0, 24)}...` : cat,
          primaryCount,
          secondaryCount,
          totalCapable,
          pct: percent,
          statusText,
        };
      })
      .sort((a, b) => a.totalCapable - b.totalCapable);
  }, [scopedProfiles, expertiseCategories, filledProfileExpertiseCount, dataSufficiencyWarning]);

  const expertiseChartData = useMemo(
    () =>
      [...gapRows]
        .sort((a, b) => b.totalCapable - a.totalCapable)
        .map((r) => ({
          name: r.shortName,
          fullName: r.category,
          primaryCount: r.primaryCount,
          secondaryCount: r.secondaryCount,
        })),
    [gapRows]
  );

  const activeDepts = useMemo(() => {
    const ids = new Set(scopedProfiles.map((p) => p.departmentId).filter(Boolean));
    return departments.filter((d) => ids.has(d.id));
  }, [scopedProfiles, departments]);

  const topCategoriesForHeatmap = expertiseCategories.slice(0, 6);

  // =========================================================
  // BAHAGIAN 4: KURSUS DIHADIRI
  // =========================================================
  const attendedCourseYears = useMemo(() => {
    const years = new Set<string>();
    for (const p of scopedProfiles) {
      for (const c of attendedCourseMap.get(p.staffId) || []) {
        if (/^\d{4}$/.test(String(c.year || '').trim())) {
          years.add(String(c.year).trim());
        }
      }
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  }, [scopedProfiles, attendedCourseMap]);

  const attendedCourseAnalytics = useMemo(() => {
    const levels = sysSettings?.attendedCourseLevels?.length
      ? sysSettings.attendedCourseLevels
      : ATTENDED_COURSE_LEVELS;
    const levelMap = new Map<string, { name: string; kursus: number; hari: number; pegawai: Set<string> }>();
    for (const lvl of levels) {
      levelMap.set(lvl, { name: lvl, kursus: 0, hari: 0, pegawai: new Set<string>() });
    }

    const yearMap = new Map<string, { year: string; kursus: number; hari: number; pegawai: Set<string> }>();
    let staffWithCourses = 0;
    let totalCourses = 0;
    let totalDays = 0;
    let internationalCount = 0;
    let nationalCount = 0;
    let withEvidenceCount = 0;

    for (const p of scopedProfiles) {
      const courses = (attendedCourseMap.get(p.staffId) || []).filter(
        (c) => courseYearFilter === 'ALL' || String(c.year || '').trim() === courseYearFilter
      );
      if (courses.length > 0) staffWithCourses += 1;
      for (const c of courses) {
        totalCourses += 1;
        totalDays += c.durationDays || 0;
        if (c.evidenceDriveFileId || c.evidenceUrl?.trim()) withEvidenceCount += 1;
        const lvl = c.level?.trim() || 'Lain-lain';
        const lowerLvl = lvl.toLowerCase();
        if (lowerLvl.includes('antarabangsa')) internationalCount += 1;
        if (lowerLvl.includes('kebangsaan')) nationalCount += 1;

        const lvlEntry = levelMap.get(lvl) || {
          name: lvl,
          kursus: 0,
          hari: 0,
          pegawai: new Set<string>(),
        };
        lvlEntry.kursus += 1;
        lvlEntry.hari += c.durationDays || 0;
        lvlEntry.pegawai.add(p.staffId);
        levelMap.set(lvl, lvlEntry);

        const yr = String(c.year || '').trim() || 'Lain-lain';
        const yrEntry = yearMap.get(yr) || {
          year: yr,
          kursus: 0,
          hari: 0,
          pegawai: new Set<string>(),
        };
        yrEntry.kursus += 1;
        yrEntry.hari += c.durationDays || 0;
        yrEntry.pegawai.add(p.staffId);
        yearMap.set(yr, yrEntry);
      }
    }

    const levelChartData = Array.from(levelMap.values())
      .map((entry) => ({
        name: entry.name,
        kursus: entry.kursus,
        hari: entry.hari,
        pegawai: entry.pegawai.size,
      }))
      .filter((x) => x.kursus > 0);

    const yearChartData = Array.from(yearMap.values())
      .map((entry) => ({
        year: entry.year,
        kursus: entry.kursus,
        hari: entry.hari,
        pegawai: entry.pegawai.size,
      }))
      .sort((a, b) => a.year.localeCompare(b.year));

    return {
      staffWithCourses,
      totalCourses,
      totalDays,
      avgDaysPerParticipant:
        staffWithCourses > 0 ? Math.round((totalDays / staffWithCourses) * 10) / 10 : 0,
      internationalCount,
      nationalCount,
      withEvidenceCount,
      levelChartData,
      yearChartData,
    };
  }, [scopedProfiles, attendedCourseMap, courseYearFilter, sysSettings?.attendedCourseLevels]);

  const attendedCourseOverallStaffCount = useMemo(
    () => scopedProfiles.filter((p) => (attendedCourseMap.get(p.staffId)?.length || 0) > 0).length,
    [scopedProfiles, attendedCourseMap]
  );

  const attendedCourseOverallTotals = useMemo(() => {
    let courses = 0;
    let days = 0;
    for (const p of scopedProfiles) {
      const list = attendedCourseMap.get(p.staffId) || [];
      courses += list.length;
      days += list.reduce((s, c) => s + (c.durationDays || 0), 0);
    }
    return { courses, days };
  }, [scopedProfiles, attendedCourseMap]);

  // =========================================================
  // BAHAGIAN 5: SEJARAH PERKHIDMATAN
  // =========================================================
  const serviceHistoryAnalytics = useMemo(() => {
    let staffWithHistory = 0;
    let totalRecords = 0;
    let totalYears = 0;
    let withEvidenceCount = 0;

    const bracketMap: Record<string, number> = {
      '< 2 Tahun': 0,
      '2 – 5 Tahun': 0,
      '6 – 10 Tahun': 0,
      '> 10 Tahun': 0,
    };

    for (const p of scopedProfiles) {
      const list = serviceHistoryMap.get(p.staffId) || [];
      if (list.length === 0) continue;
      staffWithHistory += 1;
      totalRecords += list.length;
      let staffYears = 0;
      for (const sh of list) {
        const yrs = Number(sh.durationYears) || 0;
        staffYears += yrs;
        if (sh.evidenceDriveFileId || sh.evidenceUrl?.trim()) withEvidenceCount += 1;
      }
      totalYears += staffYears;
      if (staffYears < 2) bracketMap['< 2 Tahun'] += 1;
      else if (staffYears <= 5) bracketMap['2 – 5 Tahun'] += 1;
      else if (staffYears <= 10) bracketMap['6 – 10 Tahun'] += 1;
      else bracketMap['> 10 Tahun'] += 1;
    }

    const bracketChartData = Object.entries(bracketMap).map(([name, pegawai]) => ({
      name,
      pegawai,
    }));

    const deptChartData = activeDepts
      .map((dept) => {
        const deptStaff = scopedProfiles.filter((p) => p.departmentId === dept.id);
        let staffCount = 0;
        let recordCount = 0;
        let yearCount = 0;
        for (const p of deptStaff) {
          const list = serviceHistoryMap.get(p.staffId) || [];
          if (list.length > 0) staffCount += 1;
          recordCount += list.length;
          yearCount += list.reduce((s, sh) => s + (Number(sh.durationYears) || 0), 0);
        }
        return {
          name: dept.name.length > 22 ? `${dept.name.slice(0, 20)}...` : dept.name,
          fullName: dept.name,
          pegawai: staffCount,
          rekod: recordCount,
          tahun: yearCount,
        };
      })
      .filter((d) => d.rekod > 0 || d.pegawai > 0);

    return {
      staffWithHistory,
      totalRecords,
      totalYears,
      avgYearsPerStaff:
        staffWithHistory > 0 ? Math.round((totalYears / staffWithHistory) * 10) / 10 : 0,
      withEvidenceCount,
      bracketChartData,
      deptChartData,
    };
  }, [scopedProfiles, serviceHistoryMap, activeDepts]);

  return (
    <div className="space-y-8">
      {/* Header, Filters & Methodology Bar */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">
                Analisis Kapasiti Kepakaran Organisasi IAB
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Analitik bersepadu berasaskan rekod pangkalan data sebenar merangkumi Kompetensi IAB, Kompetensi Digital &amp; AI serta Kepakaran Mengikut Fungsi (tidak termasuk Admin L0).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={isL2Locked ? userAccount?.departmentId || '' : deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setStaffFilter('ALL');
              }}
              disabled={isL2Locked}
              aria-label="Tapis Jabatan"
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-600"
            >
              {!isL2Locked && (
                <option value="ALL">
                  Semua Jabatan ({isL1Center ? 'Pusat' : 'Organisasi'})
                </option>
              )}
              {accessibleDepts.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Tapis Bidang Kepakaran"
              className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white max-w-[260px]"
            >
              <option value="ALL">Semua Kepakaran Utama &amp; Bidang</option>
              <optgroup label="Kepakaran Utama Digital & AI (K01–K08)">
                {activeDigitalTaxonomy.map((cat) => (
                  <option key={cat.code} value={`DIGCAT:${cat.code}`}>
                    {cat.code} – {cat.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Bidang Kepakaran Profil">
                {expertiseCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </optgroup>
            </select>
            {(userAccount?.isAdmin || isL1Center || isL2Locked) && (
              <>
                <select
                  value={staffFilter}
                  onChange={(e) => setStaffFilter(e.target.value)}
                  aria-label="Pilih Pegawai"
                  className="px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white max-w-[320px]"
                >
                  <option value="ALL">Semua Pegawai ({roleScopedStaffOptions.length})</option>
                  {roleScopedStaffOptions.map((sp) => (
                    <option key={sp.staffId} value={sp.staffId}>
                      {formatStaffFilterLabel(sp, organizations, departments)}
                    </option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama / ID pegawai..."
                    aria-label="Cari nama atau ID pegawai"
                    className="pl-8 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white w-44"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Summary Overview Metrics */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-600">Jumlah Pegawai (Skop)</p>
              <Users className="w-4 h-4 text-[#0B1F3B]" />
            </div>
            <p className="text-2xl font-extrabold text-[#0B1F3B] font-mono-tabular mt-1.5">
              {totalDenominator}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5 font-mono-tabular">
              Purata kelengkapan: {avgCompletion}%
            </p>
          </div>

          <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/60">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-indigo-900">Kompetensi IAB Diisi</p>
              <Award className="w-4 h-4 text-indigo-600" />
            </div>
            <p className="text-2xl font-extrabold text-indigo-950 font-mono-tabular mt-1.5">
              {filledIabCount}{' '}
              <span className="text-xs font-semibold text-indigo-700">
                ({pct(filledIabCount, totalDenominator)}%)
              </span>
            </p>
            <p className="text-[11px] text-indigo-700/80 mt-0.5">
              Pensijilan &amp; Sumbangan Modul IAB
            </p>
          </div>

          <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/60">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-teal-900">Kompetensi Digital &amp; AI</p>
              <Cpu className="w-4 h-4 text-teal-600" />
            </div>
            <p className="text-2xl font-extrabold text-teal-950 font-mono-tabular mt-1.5">
              {filledCompCount}{' '}
              <span className="text-xs font-semibold text-teal-700">
                ({pct(filledCompCount, totalDenominator)}%)
              </span>
            </p>
            <p className="text-[11px] text-teal-700/80 mt-0.5">
              Aplikasi &amp; Pengetahuan AI
            </p>
          </div>

          <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-amber-900">Kepakaran Utama Diisi</p>
              <Briefcase className="w-4 h-4 text-amber-600" />
            </div>
            <p className="text-2xl font-extrabold text-amber-950 font-mono-tabular mt-1.5">
              {filledExpertiseCount}{' '}
              <span className="text-xs font-semibold text-amber-700">
                ({pct(filledExpertiseCount, totalDenominator)}%)
              </span>
            </p>
            <p className="text-[11px] text-amber-700/80 mt-0.5">
              {unfilledExpertiseCount} belum isi Kepakaran Utama Digital &amp; AI
            </p>
          </div>

          <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-emerald-900">Kursus Dihadiri</p>
              <CalendarDays className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold text-emerald-950 font-mono-tabular mt-1.5">
              {attendedCourseOverallStaffCount}{' '}
              <span className="text-xs font-semibold text-emerald-700">
                ({pct(attendedCourseOverallStaffCount, totalDenominator)}%)
              </span>
            </p>
            <p className="text-[11px] text-emerald-700/80 mt-0.5 font-mono-tabular">
              {attendedCourseOverallTotals.courses} kursus · {attendedCourseOverallTotals.days} hari latihan
            </p>
          </div>

          <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/60">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-sky-900">Sejarah Perkhidmatan</p>
              <History className="w-4 h-4 text-sky-600" />
            </div>
            <p className="text-2xl font-extrabold text-sky-950 font-mono-tabular mt-1.5">
              {serviceHistoryAnalytics.staffWithHistory}{' '}
              <span className="text-xs font-semibold text-sky-700">
                ({pct(serviceHistoryAnalytics.staffWithHistory, totalDenominator)}%)
              </span>
            </p>
            <p className="text-[11px] text-sky-700/80 mt-0.5 font-mono-tabular">
              {serviceHistoryAnalytics.totalRecords} jawatan · {serviceHistoryAnalytics.totalYears} tahun
            </p>
          </div>
        </div>

        {/* Denominator & Quality Banner */}
        <div className="space-y-2.5">
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 text-[#0B1F3B] shrink-0 mt-0.5" />
              <span>
                <strong className="text-[#0B1F3B]">Kaedah Pengiraan:</strong> Peratusan kapasiti dan kepakaran utama digital &amp; AI dikira berdasarkan{' '}
                <strong className="font-mono-tabular">{totalDenominator}</strong> pegawai dalam skop semasa ({filledExpertiseCount} mengisi Kepakaran Utama Digital &amp; AI, {attendedCourseOverallStaffCount} mempunyai rekod Kursus Dihadiri, {serviceHistoryAnalytics.staffWithHistory} mempunyai rekod Sejarah Perkhidmatan).
              </span>
            </div>
            <span className="text-[11px] text-slate-500 font-mono-tabular shrink-0">
              Dikemas kini: {new Date().toLocaleDateString('ms-MY')}
            </span>
          </div>

          {dataSufficiencyWarning && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                <strong>Peringatan Kualiti Data:</strong> Terdapat{' '}
                <span className="font-mono-tabular font-semibold">{unfilledExpertiseCount}</span> profil belum mengisi Kepakaran Utama Digital &amp; AI dan{' '}
                <span className="font-mono-tabular font-semibold">{incompleteProfilesCount}</span> profil di bawah 100% kelengkapan.
              </span>
            </div>
          )}
        </div>
      </section>

      {/* ========================================================= */}
      {/* BAHAGIAN 1: KOMPETENSI IAB                                */}
      {/* ========================================================= */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleSection('b1')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleSection('b1');
            }
          }}
          aria-expanded={openSections.b1}
          className="px-6 py-4 bg-gradient-to-r from-[#0B1F3B] to-[#1E3A6D] text-white flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5 text-[#F5D076]" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide uppercase">
                BAHAGIAN 1: KOMPETENSI IAB
              </h2>
              <p className="text-xs text-slate-200">
                Ringkasan 6 Pensijilan Teras IAB serta penglibatan penggubalan &amp; pengendalian modul IAB
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="text-xs font-mono-tabular bg-white/10 px-3 py-1.5 rounded-lg">
              {filledIabCount} / {totalDenominator} Pegawai Aktif
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors">
              <span>{openSections.b1 ? 'Sembunyi' : 'Papar'}</span>
              {openSections.b1 ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>

        {openSections.b1 && (
        <div className="p-6 space-y-6">
          {/* Flashcards Bahagian 1 */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            {iabCertStats.map((cert) => (
              <div
                key={cert.key}
                className="border border-slate-200 rounded-xl p-3.5 bg-white hover:bg-slate-50/80 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: cert.color }}
                  >
                    {cert.code}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: cert.color }}
                    aria-hidden="true"
                  />
                </div>
                <p className="text-2xl font-extrabold text-[#0B1F3B] font-mono-tabular mt-1.5">
                  {cert.count}
                </p>
                <p className="text-[11px] font-medium text-slate-700 truncate mt-0.5" title={cert.label}>
                  {cert.label}
                </p>
                <p className="text-[11px] font-mono-tabular text-slate-500 mt-1">
                  {cert.percent}% daripada skop
                </p>
              </div>
            ))}

            <div className="border border-rose-200 rounded-xl p-3.5 bg-rose-50/60">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                  MODUL
                </span>
                <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold text-rose-950 font-mono-tabular mt-1.5">
                {moduleBuilderCount}
              </p>
              <p className="text-[11px] font-medium text-rose-900 truncate mt-0.5">
                Sumbangan Modul IAB
              </p>
              <p className="text-[11px] font-mono-tabular text-rose-700 mt-1">
                {pct(moduleBuilderCount, totalDenominator)}% daripada skop
              </p>
            </div>
          </div>

          {/* Graf Bahagian 1 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Taburan 6 Pensijilan Kompetensi IAB
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Bilangan pemegang sijil aktif mengikut kategori pensijilan IAB
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={iabCertStats} margin={{ top: 8, right: 12, left: -12, bottom: 8 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#334155' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} />
                    <Tooltip
                      formatter={(value) => [`${value ?? 0} pegawai`, 'Bilangan']}
                      labelFormatter={(code) => {
                        const found = iabCertStats.find((c) => c.code === code);
                        return found ? found.label : String(code);
                      }}
                    />
                    <Bar dataKey="count" name="Bilangan Pegawai" radius={[6, 6, 0, 0]}>
                      {iabCertStats.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Sumbangan Modul IAB Mengikut Peranan (KPR / PRU / Ahli)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                8 modul paling aktif mengikut bilangan penyumbang berdaftar
              </p>
              {iabModuleRoleChartData.length === 0 ? (
                <div className="h-72 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
                  Belum ada rekod sumbangan modul IAB didaftarkan dalam skop ini.
                </div>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={iabModuleRoleChartData}
                      layout="vertical"
                      margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis type="category" dataKey="name" width={155} tick={{ fontSize: 10 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="KPR" name="KPR" stackId="mod" fill="#4F46E5" />
                      <Bar dataKey="PRU" name="PRU" stackId="mod" fill="#0D9488" />
                      <Bar
                        dataKey="Ahli"
                        name="Ahli"
                        stackId="mod"
                        fill="#F59E0B"
                        radius={[0, 4, 4, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>
        </div>
        )}
      </section>

      {/* ========================================================= */}
      {/* BAHAGIAN 2: KOMPETENSI DIGITAL & AI                       */}
      {/* ========================================================= */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleSection('b2')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleSection('b2');
            }
          }}
          aria-expanded={openSections.b2}
          className="px-6 py-4 bg-gradient-to-r from-[#0F766E] to-[#0284C7] text-white flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide uppercase">
                BAHAGIAN 2: KOMPETENSI DIGITAL &amp; AI
              </h2>
              <p className="text-xs text-teal-50">
                Pemetaan keupayaan Aplikasi dan Pengetahuan AI mengikut tahap penguasaan serta pemilikan sijil
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={skillTypeView}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              onChange={(e) => setSkillTypeView(e.target.value as 'ALL' | 'aplikasi' | 'pengetahuan')}
              aria-label="Tapis Jenis Kemahiran Digital"
              className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-white rounded-lg border border-white/40"
            >
              <option value="ALL">Semua Kemahiran (Aplikasi &amp; Pengetahuan)</option>
              <option value="aplikasi">Kemahiran Aplikasi Sahaja</option>
              <option value="pengetahuan">Kemahiran Pengetahuan Sahaja</option>
            </select>
            <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors">
              <span>{openSections.b2 ? 'Sembunyi' : 'Papar'}</span>
              {openSections.b2 ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>

        {openSections.b2 && (
        <div className="p-6 space-y-6">
          {/* Flashcards Bahagian 2 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-teal-200 bg-teal-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-teal-800">Pegawai Mengisi Kompetensi</p>
              <p className="text-2xl font-extrabold text-teal-950 font-mono-tabular mt-1">
                {filledCompCount}{' '}
                <span className="text-xs font-semibold text-teal-700">
                  ({pct(filledCompCount, totalDenominator)}%)
                </span>
              </p>
              <p className="text-[11px] text-teal-700/80 mt-1">
                Daripada {totalDenominator} pegawai dalam skop
              </p>
            </div>

            <div className="border border-sky-200 bg-sky-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-sky-800">Tahap Lanjutan &amp; Pakar</p>
              <p className="text-2xl font-extrabold text-sky-950 font-mono-tabular mt-1">
                {digitalSummary.staffAdvanced}{' '}
                <span className="text-xs font-semibold text-sky-700">
                  ({pct(digitalSummary.staffAdvanced, totalDenominator)}%)
                </span>
              </p>
              <p className="text-[11px] text-sky-700/80 mt-1">
                Pegawai bertahap tinggi dalam AI / Digital
              </p>
            </div>

            <div className="border border-emerald-200 bg-emerald-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-emerald-800">Pemegang Sijil AI / Digital</p>
              <p className="text-2xl font-extrabold text-emerald-950 font-mono-tabular mt-1">
                {digitalSummary.staffCertified}{' '}
                <span className="text-xs font-semibold text-emerald-700">
                  ({pct(digitalSummary.staffCertified, totalDenominator)}%)
                </span>
              </p>
              <p className="text-[11px] text-emerald-700/80 mt-1">
                Disahkan dengan sijil pentauliahan digital
              </p>
            </div>

            <div className="border border-violet-200 bg-violet-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-violet-800">Aplikasi vs Pengetahuan</p>
              <p className="text-2xl font-extrabold text-violet-950 font-mono-tabular mt-1">
                {digitalSummary.aplikasiEntries}{' '}
                <span className="text-sm font-bold text-violet-500">:</span>{' '}
                {digitalSummary.pengetahuanEntries}
              </p>
              <p className="text-[11px] text-violet-700/80 mt-1">
                Rekod Kemahiran Aplikasi berbanding Pengetahuan
              </p>
            </div>
          </div>

          {/* Graf Bahagian 2 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Kapasiti Kategori Kompetensi Digital &amp; AI Mengikut Tahap
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Pecahan tahap Pakar, Lanjutan, Pertengahan dan Asas bagi setiap kategori
              </p>
              <div className="h-80">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={competencyBarData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 16, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={165} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="pakar" name="Pakar" stackId="lvl" fill="#059669" />
                    <Bar dataKey="lanjutan" name="Lanjutan" stackId="lvl" fill="#0284C7" />
                    <Bar dataKey="pertengahan" name="Pertengahan" stackId="lvl" fill="#8B5CF6" />
                    <Bar
                      dataKey="asas"
                      name="Asas"
                      stackId="lvl"
                      fill="#F59E0B"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-6">
              <div className="border border-slate-200 rounded-xl p-5 min-w-0">
                <h3 className="text-sm font-bold text-[#0B1F3B] mb-2">
                  Taburan Tahap Penguasaan Kemahiran
                </h3>
                {digitalSummary.levelDonut.length === 0 ? (
                  <div className="h-48 flex items-center justify-center text-xs text-slate-500">
                    Tiada rekod tahap kompetensi digital buat masa ini.
                  </div>
                ) : (
                  <div className="h-52">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={digitalSummary.levelDonut}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={38}
                          outerRadius={66}
                        >
                          {digitalSummary.levelDonut.map((e) => (
                            <Cell key={e.name} fill={e.color} />
                          ))}
                        </Pie>
                        <Tooltip />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="border border-slate-200 rounded-xl p-5 min-w-0">
                <h3 className="text-sm font-bold text-[#0B1F3B] mb-2">
                  Status Pensijilan Digital &amp; AI
                </h3>
                <div className="h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={digitalSummary.certDonut}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={38}
                        outerRadius={66}
                      >
                        {digitalSummary.certDonut.map((e) => (
                          <Cell key={e.name} fill={e.color} />
                        ))}
                      </Pie>
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          </div>

          {/* KEPAKARAN UTAMA DIGITAL DAN AI (K01–K08) */}
          <div className="border border-blue-200 rounded-xl overflow-hidden bg-blue-50/40">
            <div className="px-5 py-3.5 bg-blue-700 text-white flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold tracking-wide uppercase">
                  KEPAKARAN UTAMA DIGITAL DAN AI (K01–K08)
                </h3>
                <p className="text-xs text-blue-100">
                  Bacaan terus daripada rekod Kepakaran Utama Digital dan AI yang didaftarkan oleh pegawai
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular bg-blue-800/70 px-3 py-1.5 rounded-lg">
                <span>{filledExpertiseCount} Pegawai</span>
                <span>·</span>
                <span>{digitalPrimaryExpertiseAnalytics.totalEntries} Rekod</span>
                <span>·</span>
                <span>{digitalPrimaryExpertiseAnalytics.totalEvidences} Bukti/Portfolio</span>
              </div>
            </div>

            <div className="p-5 space-y-5 bg-white">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 border border-slate-200 rounded-xl p-4 min-w-0">
                  <h4 className="text-sm font-bold text-[#0B1F3B]">
                    Taburan Kepakaran Utama (K01–K08)
                  </h4>
                  <p className="text-xs text-slate-500 mb-3">
                    Bilangan pegawai &amp; rekod mengikut 8 kategori kepakaran utama Digital &amp; AI
                  </p>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={digitalPrimaryExpertiseAnalytics.categoryRows}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                        <YAxis
                          type="category"
                          dataKey="code"
                          width={42}
                          tick={{ fontSize: 11, fontWeight: 600 }}
                        />
                        <Tooltip
                          labelFormatter={(code) => {
                            const found = digitalPrimaryExpertiseAnalytics.categoryRows.find(
                              (r) => r.code === code
                            );
                            return found ? `${found.code} – ${found.name}` : String(code);
                          }}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="staffCount" name="Bil. Pegawai" fill="#1D4ED8" radius={[0, 4, 4, 0]} />
                        <Bar dataKey="entryCount" name="Bil. Rekod" fill="#0284C7" radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="lg:col-span-7 border border-blue-200 rounded-xl overflow-hidden bg-blue-50">
                  <div className="px-4 py-2.5 bg-blue-600 text-white text-xs font-bold uppercase tracking-wide">
                    Analisis Liputan &amp; Jurang Kategori Kepakaran Utama (K01–K08)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-blue-100/80 border-b border-blue-200 text-blue-950">
                        <tr>
                          <th className="py-2 px-3 font-semibold">Kategori Kepakaran Utama</th>
                          <th className="py-2 px-3 font-semibold text-right">Pegawai</th>
                          <th className="py-2 px-3 font-semibold text-right">Rekod</th>
                          <th className="py-2 px-3 font-semibold text-right">Domain</th>
                          <th className="py-2 px-3 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-200 bg-blue-50">
                        {digitalPrimaryExpertiseAnalytics.categoryRows.map((row) => (
                          <tr key={row.code} className="hover:bg-blue-100/70">
                            <td className="py-2 px-3">
                              <div className="font-semibold text-[#0B1F3B]">
                                {row.code} – {row.name}
                              </div>
                              {row.topSubs.length > 0 && (
                                <div className="text-[11px] text-slate-600 mt-0.5">
                                  Subkepakaran: {row.topSubs.join(', ')}
                                </div>
                              )}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-tabular font-bold text-[#0B1F3B]">
                              {row.staffCount}{' '}
                              <span className="text-[11px] font-normal text-slate-600">
                                ({row.pct}%)
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                              {row.entryCount}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-tabular text-slate-700">
                              {row.domainCoveredCount}/{row.totalDomains}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={`font-semibold ${
                                  row.staffCount === 0
                                    ? 'text-red-700'
                                    : row.staffCount === 1
                                    ? 'text-amber-700'
                                    : 'text-emerald-700'
                                }`}
                              >
                                {row.statusText}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {activeDepts.length > 0 && (
                <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                  <div>
                    <h4 className="text-sm font-bold text-[#0B1F3B]">
                      Heatmap Kepakaran Utama Digital &amp; AI Mengikut Jabatan (K01–K08)
                    </h4>
                    <p className="text-xs text-slate-500">
                      Bilangan pegawai yang mendaftarkan Kepakaran Utama mengikut kategori K01–K08 di setiap jabatan
                    </p>
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-blue-700 text-white">
                        <tr>
                          <th className="py-2 px-3 font-semibold">Jabatan</th>
                          {activeDigitalTaxonomy.map((cat) => (
                            <th
                              key={cat.code}
                              title={cat.name}
                              className="py-2 px-3 font-semibold text-center"
                            >
                              {cat.code}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-blue-100 bg-blue-50/40">
                        {activeDepts.map((dept) => {
                          const deptStaff = scopedProfiles.filter((p) => p.departmentId === dept.id);
                          return (
                            <tr key={dept.id}>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B] whitespace-nowrap">
                                {dept.name}
                              </td>
                              {activeDigitalTaxonomy.map((cat) => {
                                const count = deptStaff.filter((p) =>
                                  (digitalExpMap.get(p.staffId) || []).some(
                                    (de) => de.categoryCode === cat.code
                                  )
                                ).length;
                                const cellBg =
                                  count === 0
                                    ? 'bg-slate-50 text-slate-400'
                                    : count === 1
                                    ? 'bg-amber-100 text-amber-900 font-semibold'
                                    : count === 2
                                    ? 'bg-sky-100 text-sky-900 font-bold'
                                    : 'bg-emerald-700 text-white font-bold';
                                return (
                                  <td
                                    key={cat.code}
                                    className={`py-2 px-3 text-center font-mono-tabular ${cellBg}`}
                                  >
                                    {count}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
        )}
      </section>

      {/* ========================================================= */}
      {/* BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI                     */}
      {/* ========================================================= */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleSection('b3')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleSection('b3');
            }
          }}
          aria-expanded={openSections.b3}
          className="px-6 py-4 bg-gradient-to-r from-[#B45309] to-[#059669] text-white flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide uppercase">
                BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI
              </h2>
              <p className="text-xs text-amber-50">
                Analisis kapasiti Fungsi 1–6 IAB, bidang kepakaran teras, kelayakan akademik, heatmap jabatan serta jurang kepakaran
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono-tabular bg-white/10 px-3 py-1.5 rounded-lg">
              <span>Fasilitator: {roleExpCounts.facilitator}</span>
              <span>·</span>
              <span>Penceramah: {roleExpCounts.speaker}</span>
              <span>·</span>
              <span>Coach: {roleExpCounts.coach}</span>
              <span>·</span>
              <span>Mengajar: {roleExpCounts.teachingRecords}</span>
              <span>·</span>
              <span>Pencapaian: {roleExpCounts.achievementRecords}</span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors">
              <span>{openSections.b3 ? 'Sembunyi' : 'Papar'}</span>
              {openSections.b3 ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>

        {openSections.b3 && (
        <div className="p-6 space-y-6">
          {/* 6 Flashcards Fungsi 1-6 */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {functionCapacityCards.map((fn) => (
              <div key={fn.key} className={`border rounded-xl p-4 ${fn.bgTint}`}>
                <div className="flex items-center justify-between">
                  <span className={`text-[11px] font-bold uppercase tracking-wider ${fn.textAccent}`}>
                    {fn.code}
                  </span>
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: fn.color }}
                    aria-hidden="true"
                  />
                </div>
                <p className="text-2xl font-extrabold text-[#0B1F3B] font-mono-tabular mt-1.5">
                  {fn.staffCount}
                </p>
                <p className="text-xs font-semibold text-slate-800 mt-0.5 truncate" title={fn.label}>
                  {fn.label}
                </p>
                <p className="text-[11px] font-mono-tabular text-slate-600 mt-1">
                  {fn.recordCount} rekod · {pct(fn.staffCount, totalDenominator)}% staf
                </p>
              </div>
            ))}
          </div>

          {/* Graf Fungsi & Bidang Kepakaran */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Kapasiti Pegawai Mengikut 6 Fungsi Utama IAB
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Bilangan pegawai yang mempunyai rekod aktif mengikut fungsi teras organisasi
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={functionCapacityCards}
                    margin={{ top: 8, right: 12, left: -12, bottom: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#334155' }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#334155' }} />
                    <Tooltip
                      formatter={(value) => [`${value ?? 0} pegawai`, 'Bilangan Aktif']}
                      labelFormatter={(code) => {
                        const found = functionCapacityCards.find((f) => f.code === code);
                        return found ? found.label : String(code);
                      }}
                    />
                    <Bar dataKey="staffCount" name="Bilangan Pegawai" radius={[6, 6, 0, 0]}>
                      {functionCapacityCards.map((fn) => (
                        <Cell key={fn.key} fill={fn.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Kapasiti Mengikut Bidang Kepakaran (Utama vs Kedua)
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Taburan bilangan pakar utama dan pakar kedua bagi setiap bidang kepakaran IAB
              </p>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={expertiseChartData}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis type="category" dataKey="name" width={160} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 11 }} />
                    <Bar dataKey="primaryCount" name="Pakar Utama" stackId="exp" fill="#0B1F3B" />
                    <Bar
                      dataKey="secondaryCount"
                      name="Pakar Kedua"
                      stackId="exp"
                      fill="#C69738"
                      radius={[0, 4, 4, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Kelayakan Akademik & Tenaga Pengajar */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B] mb-3">Taburan Kelayakan Akademik</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={qualPieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      outerRadius={74}
                    >
                      {qualPieData.map((e, i) => (
                        <Cell key={e.name} fill={QUAL_COLORS[i % QUAL_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B] mb-3">Taburan Tenaga Pengajar</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={instructorDonutData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={44}
                      outerRadius={74}
                    >
                      <Cell fill="#0284C7" />
                      <Cell fill="#F59E0B" />
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 10 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Heatmap Kepakaran Mengikut Jabatan */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3B]">
                  Heatmap Kepakaran Mengikut Jabatan
                </h3>
                <p className="text-xs text-slate-500">
                  Taburan bilangan pakar (kepakaran utama atau kedua) merentas jabatan dan bidang teras IAB.
                </p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded bg-slate-100 border border-slate-200" /> 0
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded bg-amber-100 border border-amber-200" /> 1
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded bg-sky-200 border border-sky-300" /> 2
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-3 h-3 rounded bg-emerald-700" /> 3+
                </span>
              </div>
            </div>

            {activeDepts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                Tiada data jabatan mencukupi untuk paparan matriks.
              </p>
            ) : (
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Jabatan</th>
                      {topCategoriesForHeatmap.map((cat) => (
                        <th
                          key={cat}
                          className="py-2.5 px-3 font-semibold text-center max-w-[140px]"
                        >
                          <span className="line-clamp-2">{cat}</span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeDepts.map((dept) => {
                      const deptStaff = scopedProfiles.filter((p) => p.departmentId === dept.id);
                      return (
                        <tr key={dept.id}>
                          <td className="py-2.5 px-3 font-semibold text-[#0B1F3B] whitespace-nowrap">
                            {dept.name}
                          </td>
                          {topCategoriesForHeatmap.map((cat) => {
                            const count = deptStaff.filter(
                              (p) => p.primaryExpertise === cat || p.secondaryExpertise === cat
                            ).length;
                            const cellBg =
                              count === 0
                                ? 'bg-slate-50 text-slate-400'
                                : count === 1
                                ? 'bg-amber-100 text-amber-900 font-semibold'
                                : count === 2
                                ? 'bg-sky-100 text-sky-900 font-bold'
                                : 'bg-emerald-700 text-white font-bold';
                            return (
                              <td
                                key={cat}
                                className={`py-2.5 px-3 text-center font-mono-tabular ${cellBg}`}
                              >
                                {count}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Gap Analysis Table */}
          <div className="border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Jadual Analisis Jurang Kepakaran
              </h3>
              <p className="text-xs text-slate-500">
                Mengenal pasti bidang kepakaran yang mempunyai kekurangan atau kebergantungan tunggal.
              </p>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-3 font-semibold">Bidang Kepakaran</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pakar Utama</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pakar Kedua</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Jumlah Kapasiti</th>
                    <th className="py-2.5 px-3 font-semibold text-right">
                      % (drpd {filledProfileExpertiseCount} diisi)
                    </th>
                    <th className="py-2.5 px-3 font-semibold">Status Analisis</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gapRows.map((row) => (
                    <tr key={row.category} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3 font-semibold text-[#0B1F3B]">{row.category}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">{row.primaryCount}</td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">
                        {row.secondaryCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular font-bold">
                        {row.totalCapable}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-tabular">{row.pct}%</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`font-semibold ${
                            row.totalCapable === 0
                              ? 'text-red-700'
                              : row.totalCapable === 1
                              ? 'text-amber-700'
                              : 'text-emerald-700'
                          }`}
                        >
                          {row.statusText}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
        )}
      </section>

      {/* ========================================================= */}
      {/* BAHAGIAN 4: REKOD KURSUS DIHADIRI                         */}
      {/* ========================================================= */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleSection('b4')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleSection('b4');
            }
          }}
          aria-expanded={openSections.b4}
          className="px-6 py-4 bg-gradient-to-r from-[#0F766E] to-[#1D4ED8] text-white flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <CalendarDays className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide uppercase">
                BAHAGIAN 4: KURSUS DIHADIRI (PROGRAM / LATIHAN / KURSUS / SEMINAR)
              </h2>
              <p className="text-xs text-teal-50">
                Analitik penyertaan latihan, taburan peringkat program, jumlah hari latihan serta liputan mengikut jabatan
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={courseYearFilter}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              onChange={(e) => setCourseYearFilter(e.target.value)}
              aria-label="Tapis Tahun Kursus Dihadiri"
              className="px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-white rounded-lg border border-white/40"
            >
              <option value="ALL">Semua Tahun</option>
              {attendedCourseYears.map((yr) => (
                <option key={yr} value={yr}>
                  Tahun {yr}
                </option>
              ))}
            </select>
            <div className="text-xs font-mono-tabular bg-white/15 px-3 py-1.5 rounded-lg">
              {attendedCourseAnalytics.staffWithCourses} / {totalDenominator} Pegawai
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors">
              <span>{openSections.b4 ? 'Sembunyi' : 'Papar'}</span>
              {openSections.b4 ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>

        {openSections.b4 && (
        <div className="p-6 space-y-6">
          {/* 4 Flashcards Kursus Dihadiri */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-teal-200 bg-teal-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-teal-800">Pegawai Berkursus</p>
              <p className="text-2xl font-extrabold text-teal-950 font-mono-tabular mt-1">
                {attendedCourseAnalytics.staffWithCourses}{' '}
                <span className="text-xs font-semibold text-teal-700">
                  ({pct(attendedCourseAnalytics.staffWithCourses, totalDenominator)}%)
                </span>
              </p>
              <p className="text-[11px] text-teal-700/80 mt-1">
                Daripada {totalDenominator} pegawai dalam skop
              </p>
            </div>

            <div className="border border-sky-200 bg-sky-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-sky-800">Jumlah Rekod Kursus</p>
              <p className="text-2xl font-extrabold text-sky-950 font-mono-tabular mt-1">
                {attendedCourseAnalytics.totalCourses}
              </p>
              <p className="text-[11px] text-sky-700/80 mt-1">
                {attendedCourseAnalytics.withEvidenceCount} rekod dilampirkan bukti/sijil
              </p>
            </div>

            <div className="border border-amber-200 bg-amber-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-amber-800">Jumlah Hari Latihan</p>
              <p className="text-2xl font-extrabold text-amber-950 font-mono-tabular mt-1">
                {attendedCourseAnalytics.totalDays} hari
              </p>
              <p className="text-[11px] text-amber-700/80 mt-1">
                Purata {attendedCourseAnalytics.avgDaysPerParticipant} hari / peserta aktif
              </p>
            </div>

            <div className="border border-indigo-200 bg-indigo-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-indigo-800">Antarabangsa &amp; Kebangsaan</p>
              <p className="text-2xl font-extrabold text-indigo-950 font-mono-tabular mt-1">
                {attendedCourseAnalytics.internationalCount + attendedCourseAnalytics.nationalCount}
              </p>
              <p className="text-[11px] text-indigo-700/80 mt-1">
                Antarabangsa: {attendedCourseAnalytics.internationalCount} · Kebangsaan:{' '}
                {attendedCourseAnalytics.nationalCount}
              </p>
            </div>
          </div>

          {/* Graf Kursus Dihadiri */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Taburan Kursus Dihadiri Mengikut Peringkat
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Bilangan kursus, pegawai terlibat dan jumlah hari latihan mengikut peringkat penganjuran
              </p>
              {attendedCourseAnalytics.levelChartData.length === 0 ? (
                <div className="h-72 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
                  Belum ada rekod Kursus Dihadiri dalam skop dan tahun ini.
                </div>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={attendedCourseAnalytics.levelChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="kursus" name="Bil. Kursus" fill="#0F766E" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pegawai" name="Bil. Pegawai" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="hari" name="Jumlah Hari" fill="#C69738" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Trend Penyertaan Kursus Mengikut Tahun
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Jumlah kursus dan hari latihan pegawai mengikut tahun pelaksanaan
              </p>
              {attendedCourseAnalytics.yearChartData.length === 0 ? (
                <div className="h-72 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
                  Belum ada rekod Kursus Dihadiri dalam skop ini.
                </div>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={attendedCourseAnalytics.yearChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="kursus" name="Bil. Kursus" fill="#0B1F3B" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="hari" name="Jumlah Hari" fill="#0D9488" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Jadual Ringkasan Mengikut Jabatan */}
          {activeDepts.length > 0 && (
            <div className="border border-slate-200 rounded-xl p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3B]">
                  Ringkasan Kursus Dihadiri Mengikut Jabatan
                </h3>
                <p className="text-xs text-slate-500">
                  Pecahan penyertaan dan jumlah hari latihan pegawai di setiap jabatan dalam skop
                </p>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Jabatan</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Pegawai (Skop)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Pegawai Berkursus</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Bil. Kursus</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Jumlah Hari</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Purata Hari / Staf</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeDepts.map((dept) => {
                      const deptStaff = scopedProfiles.filter((p) => p.departmentId === dept.id);
                      let deptCourseCount = 0;
                      let deptDayCount = 0;
                      let deptStaffParticipating = 0;
                      for (const p of deptStaff) {
                        const list = (attendedCourseMap.get(p.staffId) || []).filter(
                          (c) =>
                            courseYearFilter === 'ALL' ||
                            String(c.year || '').trim() === courseYearFilter
                        );
                        if (list.length > 0) deptStaffParticipating += 1;
                        deptCourseCount += list.length;
                        deptDayCount += list.reduce((s, c) => s + (c.durationDays || 0), 0);
                      }
                      const avgPerStaff =
                        deptStaff.length > 0
                          ? Math.round((deptDayCount / deptStaff.length) * 10) / 10
                          : 0;
                      return (
                        <tr key={dept.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-[#0B1F3B]">{dept.name}</td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {deptStaff.length}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {deptStaffParticipating} ({pct(deptStaffParticipating, deptStaff.length)}%)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold">
                            {deptCourseCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {deptDayCount} hari
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {avgPerStaff} hari
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        )}
      </section>

      {/* ========================================================= */}
      {/* BAHAGIAN 5: SEJARAH PERKHIDMATAN                        */}
      {/* ========================================================= */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div
          role="button"
          tabIndex={0}
          onClick={() => toggleSection('b5')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              toggleSection('b5');
            }
          }}
          aria-expanded={openSections.b5}
          className="px-6 py-4 bg-gradient-to-r from-[#0B1F3B] to-[#1D4ED8] text-white flex flex-wrap items-center justify-between gap-3 cursor-pointer select-none"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center shrink-0">
              <History className="w-5 h-5 text-[#F5D076]" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold tracking-wide uppercase">
                BAHAGIAN 5: SEJARAH PERKHIDMATAN (JAWATAN TERDAHULU)
              </h2>
              <p className="text-xs text-slate-200">
                Analitik pengalaman perkhidmatan terdahulu pegawai sebelum jawatan semasa di IAB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="text-xs font-mono-tabular bg-white/15 px-3 py-1.5 rounded-lg">
              {serviceHistoryAnalytics.staffWithHistory} / {totalDenominator} Pegawai
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold bg-white/15 hover:bg-white/25 px-3 py-1.5 rounded-lg transition-colors">
              <span>{openSections.b5 ? 'Sembunyi' : 'Papar'}</span>
              {openSections.b5 ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </div>
        </div>

        {openSections.b5 && (
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="border border-sky-200 bg-sky-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-sky-800">Pegawai Ada Rekod</p>
              <p className="text-2xl font-extrabold text-sky-950 font-mono-tabular mt-1">
                {serviceHistoryAnalytics.staffWithHistory}{' '}
                <span className="text-xs font-semibold text-sky-700">
                  ({pct(serviceHistoryAnalytics.staffWithHistory, totalDenominator)}%)
                </span>
              </p>
              <p className="text-[11px] text-sky-700/80 mt-1">
                Daripada {totalDenominator} pegawai dalam skop
              </p>
            </div>

            <div className="border border-indigo-200 bg-indigo-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-indigo-800">Jumlah Rekod Jawatan</p>
              <p className="text-2xl font-extrabold text-indigo-950 font-mono-tabular mt-1">
                {serviceHistoryAnalytics.totalRecords}
              </p>
              <p className="text-[11px] text-indigo-700/80 mt-1">
                {serviceHistoryAnalytics.withEvidenceCount} rekod dilampirkan bukti
              </p>
            </div>

            <div className="border border-amber-200 bg-amber-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-amber-800">Jumlah Tempoh Terkumpul</p>
              <p className="text-2xl font-extrabold text-amber-950 font-mono-tabular mt-1">
                {serviceHistoryAnalytics.totalYears} tahun
              </p>
              <p className="text-[11px] text-amber-700/80 mt-1">
                Tempoh perkhidmatan jawatan terdahulu
              </p>
            </div>

            <div className="border border-teal-200 bg-teal-50/60 rounded-xl p-4">
              <p className="text-xs font-semibold text-teal-800">Purata Tempoh / Staf Aktif</p>
              <p className="text-2xl font-extrabold text-teal-950 font-mono-tabular mt-1">
                {serviceHistoryAnalytics.avgYearsPerStaff} tahun
              </p>
              <p className="text-[11px] text-teal-700/80 mt-1">
                Bagi pegawai yang mengisi rekod sejarah
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Taburan Tempoh Perkhidmatan Terdahulu Pegawai
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Bilangan pegawai mengikut julat jumlah tahun pengalaman jawatan terdahulu
              </p>
              {serviceHistoryAnalytics.staffWithHistory === 0 ? (
                <div className="h-72 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
                  Belum ada rekod Sejarah Perkhidmatan dalam skop ini.
                </div>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={serviceHistoryAnalytics.bracketChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="pegawai" name="Bil. Pegawai" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="border border-slate-200 rounded-xl p-5 min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Sejarah Perkhidmatan Mengikut Jabatan
              </h3>
              <p className="text-xs text-slate-500 mb-4">
                Perbandingan bilangan pegawai, rekod jawatan dan tempoh tahun mengikut jabatan
              </p>
              {serviceHistoryAnalytics.deptChartData.length === 0 ? (
                <div className="h-72 flex items-center justify-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-500">
                  Belum ada rekod Sejarah Perkhidmatan mengikut jabatan dalam skop ini.
                </div>
              ) : (
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={serviceHistoryAnalytics.deptChartData}
                      margin={{ top: 8, right: 12, left: -12, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="pegawai" name="Bil. Pegawai" fill="#0B1F3B" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="rekod" name="Bil. Jawatan" fill="#C69738" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="tahun" name="Jumlah Tahun" fill="#0D9488" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {activeDepts.length > 0 && (
            <div className="border border-slate-200 rounded-xl p-5 space-y-3">
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3B]">
                  Ringkasan Sejarah Perkhidmatan Mengikut Jabatan
                </h3>
                <p className="text-xs text-slate-500">
                  Pecahan rekod jawatan terdahulu dan jumlah tahun perkhidmatan pegawai di setiap jabatan
                </p>
              </div>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold">Jabatan</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Pegawai (Skop)</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Pegawai Ada Rekod</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Bil. Jawatan</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Jumlah Tahun</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Purata Tahun / Staf</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeDepts.map((dept) => {
                      const deptStaff = scopedProfiles.filter((p) => p.departmentId === dept.id);
                      let deptRecCount = 0;
                      let deptYearCount = 0;
                      let deptStaffWithHistory = 0;
                      for (const p of deptStaff) {
                        const list = serviceHistoryMap.get(p.staffId) || [];
                        if (list.length > 0) deptStaffWithHistory += 1;
                        deptRecCount += list.length;
                        deptYearCount += list.reduce((s, sh) => s + (Number(sh.durationYears) || 0), 0);
                      }
                      const avgPerStaff =
                        deptStaff.length > 0
                          ? Math.round((deptYearCount / deptStaff.length) * 10) / 10
                          : 0;
                      return (
                        <tr key={dept.id} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 font-semibold text-[#0B1F3B]">{dept.name}</td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {deptStaff.length}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {deptStaffWithHistory} ({pct(deptStaffWithHistory, deptStaff.length)}%)
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular font-semibold">
                            {deptRecCount}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {deptYearCount} tahun
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono-tabular">
                            {avgPerStaff} tahun
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
        )}
      </section>
    </div>
  );
};
