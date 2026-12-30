import React, { useEffect, useMemo, useState } from 'react';
import {
  BookMarked,
  ClipboardCheck,
  Edit3,
  Eye,
  Handshake,
  Lightbulb,
  Loader2,
  Plus,
  Save,
  Settings,
  X,
} from 'lucide-react';
import { AdminCatalogModal, type CatalogTabConfig } from '../components/AdminCatalogModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  KEMASKINI_INITIAL_ROWS,
  KemaskiniExpandableText,
  KemaskiniIconActions,
  KemaskiniPaginationFooter,
  KemaskiniRecordDetailModal,
  toggleRowExpansion,
  type DetailFieldItem,
} from '../components/KemaskiniTableControls';
import { AnalyticsTabBar } from '../components/ModuleAnalyticsPrimitives';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import { StaffFunctionsAnalyticsView } from '../components/analytics/FunctionsAnalytics';
import {
  CONSULTATION_TYPES,
  DEFAULT_CONSULTATION_ROLES,
  DEFAULT_IAB_MODULES,
  DEFAULT_PUBLICATION_YEARS,
  DEFAULT_THINK_TANK_STATUSES,
  FUNCTION_LEVEL_OPTIONS,
  PROGRAM_EVALUATION_CENTERS,
  PROGRAM_MANAGEMENT_ROLES,
  THINK_TANK_LEVELS,
  THINK_TANK_ROLES,
  TRAINING_ROLES,
  formatKemaskiniTimestamp,
  getProgramEvaluationRating,
} from '../lib/constants';
import {
  getStaffFunctions,
  getSystemSettings,
  makeRecordId,
  saveStaffFunctions,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  ConsultationRecord,
  Department,
  NpqelSupervisionRecord,
  OrganizationCenter,
  ProgramEvaluationRecord,
  ProgramManagementRecord,
  StaffFunctionsRecord,
  StaffProfile,
  SystemSetting,
  ThinkTankRecord,
  TrainingRecord,
  UserAccount,
} from '../types/iab';

interface StaffFunctionsPageProps {
  activeSection: 'latihan' | 'konsultasi' | 'pentaksiran' | 'pemikir';
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

const SECTION_META: Record<
  StaffFunctionsPageProps['activeSection'],
  {
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  latihan: {
    title: 'Fungsi 1: Latihan dan Pembangunan',
    description:
      'Latihan dan Pembangunan – Melaksanakan kursus dan program pembangunan kepimpinan serta pengurusan pendidikan untuk pengetua, guru besar, pemimpin sekolah, dan warga KPM.',
    icon: BookMarked,
  },
  konsultasi: {
    title: 'Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)',
    description:
      'Khidmat Pembangunan Organisasi (Konsultasi) – Memberi khidmat nasihat, bimbingan, dan sokongan transformasi untuk meningkatkan keberkesanan organisasi pendidikan.',
    icon: Handshake,
  },
  pentaksiran: {
    title: 'Fungsi 5: Pentaksiran',
    description:
      'Pentaksiran – Melaksanakan penilaian dan pentaksiran kompetensi serta kesediaan kepimpinan pendidikan.',
    icon: ClipboardCheck,
  },
  pemikir: {
    title: 'Fungsi 6: Pasukan Pemikir',
    description:
      'Pasukan Pemikir – Menganggotai jawatankuasa pemikir, kumpulan pakar rujuk, dan perancangan strategik pendidikan di peringkat institut, KPM, kebangsaan, atau antarabangsa.',
    icon: Lightbulb,
  },
};

export const StaffFunctionsPage: React.FC<StaffFunctionsPageProps> = ({
  activeSection,
  userAccount,
  profiles,
  organizations,
  departments,
  sysSettings: initialSettings,
  onSystemSettingsUpdated,
}) => {
  const { showToast } = useToast();
  const canSwitchStaff =
    userAccount.isAdmin || userAccount.role === 'L1' || userAccount.role === 'L2';
  const isSupervisor = canSwitchStaff;
  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [selectedStaffId, setSelectedStaffId] = useState(userAccount.staffId);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(initialSettings);

  useEffect(() => {
    setSysSettings(initialSettings);
  }, [initialSettings]);

  const [record, setRecord] = useState<StaffFunctionsRecord | null>(null);

  // Popup modal states
  const [trainingModalOpen, setTrainingModalOpen] = useState(false);
  const [editingTrainingId, setEditingTrainingId] = useState<string | null>(null);
  const [trModuleMode, setTrModuleMode] = useState<'select' | 'other'>('select');
  const [trModule, setTrModule] = useState('');
  const [trRole, setTrRole] = useState('');
  const [trYear, setTrYear] = useState('');

  const [programModalOpen, setProgramModalOpen] = useState(false);
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null);
  const [pgName, setPgName] = useState('');
  const [pgCenterId, setPgCenterId] = useState('');
  const [pgDeptId, setPgDeptId] = useState('');
  const [pgRole, setPgRole] = useState('');
  const [pgYear, setPgYear] = useState('');

  const [consultModalOpen, setConsultModalOpen] = useState(false);
  const [editingConsultId, setEditingConsultId] = useState<string | null>(null);
  const [coTitle, setCoTitle] = useState('');
  const [coOrg, setCoOrg] = useState('');
  const [coType, setCoType] = useState('');
  const [coLevel, setCoLevel] = useState<string>('');
  const [coRole, setCoRole] = useState<string>('');
  const [coCustomRole, setCoCustomRole] = useState('');
  const [coYear, setCoYear] = useState('');
  const [coImpact, setCoImpact] = useState('');

  const [npqelModalOpen, setNpqelModalOpen] = useState(false);
  const [editingNpqelId, setEditingNpqelId] = useState<string | null>(null);
  const [nqName, setNqName] = useState('');
  const [nqClass, setNqClass] = useState('');
  const [nqYear, setNqYear] = useState('');

  const [evalModalOpen, setEvalModalOpen] = useState(false);
  const [editingEvalId, setEditingEvalId] = useState<string | null>(null);
  const [evName, setEvName] = useState('');
  const [evCenterName, setEvCenterName] = useState('');
  const [evRole, setEvRole] = useState('');
  const [evYear, setEvYear] = useState('');
  const [evScore, setEvScore] = useState('98.4');

  const [thinkModalOpen, setThinkModalOpen] = useState(false);
  const [editingThinkId, setEditingThinkId] = useState<string | null>(null);
  const [thCommittee, setThCommittee] = useState('');
  const [thLevel, setThLevel] = useState('');
  const [thRole, setThRole] = useState('');
  const [thFocus, setThFocus] = useState('');
  const [thYear, setThYear] = useState('');
  const [thStatus, setThStatus] = useState<string>('');

  const [adminCatalogKind, setAdminCatalogKind] = useState<
    null | 'latihan' | 'program' | 'konsultasi' | 'npqel' | 'pentaksiran' | 'pemikir'
  >(null);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'training' | 'program' | 'consultation' | 'npqel' | 'evaluation' | 'thinktank';
    id: string;
    label: string;
  } | null>(null);

  const [showAllBySection, setShowAllBySection] = useState<Record<string, boolean>>({});
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [viewingDetail, setViewingDetail] = useState<{
    title: string;
    subtitle: string;
    fields: DetailFieldItem[];
    onEdit?: () => void;
  } | null>(null);

  useEffect(() => {
    if (!selectedStaffId && userAccount.staffId) {
      setSelectedStaffId(userAccount.staffId);
    }
  }, [userAccount.staffId, selectedStaffId]);

  const [adminEditMode, setAdminEditMode] = useState(false);

  useEffect(() => {
    setAdminEditMode(false);
    setExpandedRows({});
    setViewingDetail(null);
  }, [selectedStaffId, activeSection]);

  useEffect(() => {
    setActiveTab('records');
  }, [activeSection]);

  const activeProfile = profiles.find((p) => p.staffId === selectedStaffId);
  const isOwnRecord = selectedStaffId === userAccount.staffId;
  const canEdit = isOwnRecord || (userAccount.isAdmin && adminEditMode);

  const currentYear = String(new Date().getFullYear());

  const yearOptions = useMemo(() => {
    if (sysSettings?.publicationYears?.length) {
      return sysSettings.publicationYears;
    }
    return DEFAULT_PUBLICATION_YEARS.includes(currentYear)
      ? DEFAULT_PUBLICATION_YEARS
      : [...DEFAULT_PUBLICATION_YEARS, currentYear];
  }, [sysSettings?.publicationYears, currentYear]);

  const moduleOptions = useMemo(
    () => (sysSettings?.iabModules?.length ? sysSettings.iabModules : DEFAULT_IAB_MODULES),
    [sysSettings?.iabModules]
  );

  const trainingRoleOptions = useMemo(
    () =>
      sysSettings?.trainingRoleCategories?.length
        ? sysSettings.trainingRoleCategories
        : [...TRAINING_ROLES],
    [sysSettings?.trainingRoleCategories]
  );

  const pmRoleOptions = useMemo(
    () =>
      sysSettings?.programManagementRoleCategories?.length
        ? sysSettings.programManagementRoleCategories
        : [...PROGRAM_MANAGEMENT_ROLES],
    [sysSettings?.programManagementRoleCategories]
  );

  const consultationTypeOptions = useMemo(
    () =>
      sysSettings?.consultationTypeCategories?.length
        ? sysSettings.consultationTypeCategories
        : [...CONSULTATION_TYPES],
    [sysSettings?.consultationTypeCategories]
  );

  const consultationRoleOptions = useMemo(() => {
    const base = sysSettings?.consultationRoleCategories?.length
      ? sysSettings.consultationRoleCategories
      : [...DEFAULT_CONSULTATION_ROLES];
    return base.includes('Lain-lain (Nyatakan)') ? base : [...base, 'Lain-lain (Nyatakan)'];
  }, [sysSettings?.consultationRoleCategories]);

  const consultationLevelOptions = useMemo(
    () =>
      sysSettings?.consultationLevelCategories?.length
        ? sysSettings.consultationLevelCategories
        : [...FUNCTION_LEVEL_OPTIONS],
    [sysSettings?.consultationLevelCategories]
  );

  const evalCenterOptions = useMemo(
    () =>
      sysSettings?.programEvaluationCenterCategories?.length
        ? sysSettings.programEvaluationCenterCategories
        : [...PROGRAM_EVALUATION_CENTERS],
    [sysSettings?.programEvaluationCenterCategories]
  );

  const evalRoleOptions = useMemo(
    () =>
      sysSettings?.evaluationRoleCategories?.length
        ? sysSettings.evaluationRoleCategories
        : [...PROGRAM_MANAGEMENT_ROLES],
    [sysSettings?.evaluationRoleCategories]
  );

  const thinkTankLevelOptions = useMemo(
    () =>
      sysSettings?.thinkTankLevelCategories?.length
        ? sysSettings.thinkTankLevelCategories
        : [...THINK_TANK_LEVELS],
    [sysSettings?.thinkTankLevelCategories]
  );

  const thinkTankRoleOptions = useMemo(
    () =>
      sysSettings?.thinkTankRoleCategories?.length
        ? sysSettings.thinkTankRoleCategories
        : [...THINK_TANK_ROLES],
    [sysSettings?.thinkTankRoleCategories]
  );

  const thinkTankStatusOptions = useMemo(
    () =>
      sysSettings?.thinkTankStatusCategories?.length
        ? sysSettings.thinkTankStatusCategories
        : [...DEFAULT_THINK_TANK_STATUSES],
    [sysSettings?.thinkTankStatusCategories]
  );

  const loadFunctions = async (staffIdToLoad: string) => {
    if (!staffIdToLoad) return;
    setLoading(true);
    try {
      const res = await getStaffFunctions(staffIdToLoad);
      setRecord(res);
    } catch {
      setRecord(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStaffId) {
      loadFunctions(selectedStaffId);
    }
  }, [selectedStaffId]);

  const trainings = record?.trainings || [];
  const programManagements = record?.programManagements || [];
  const consultations = record?.consultations || [];
  const npqelSupervisions = record?.npqelSupervisions || [];
  const programEvaluations = record?.programEvaluations || [];
  const thinkTankEntries = record?.thinkTankEntries || [];

  const persistAll = async (partial: Partial<StaffFunctionsRecord>) => {
    if (!selectedStaffId) return;
    setSaving(true);
    try {
      const saved = await saveStaffFunctions({
        staffId: selectedStaffId,
        uid: isOwnRecord ? userAccount.uid : activeProfile?.uid || '',
        centerId: activeProfile?.centerId || userAccount.centerId || '',
        departmentId: activeProfile?.departmentId || userAccount.departmentId || '',
        trainings: partial.trainings ?? trainings,
        programManagements: partial.programManagements ?? programManagements,
        consultations: partial.consultations ?? consultations,
        npqelSupervisions: partial.npqelSupervisions ?? npqelSupervisions,
        programEvaluations: partial.programEvaluations ?? programEvaluations,
        thinkTankEntries: partial.thinkTankEntries ?? thinkTankEntries,
      });
      setRecord(saved);
      showToast('success', 'Rekod fungsi pegawai berjaya disimpan.');
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal menyimpan rekod fungsi pegawai.');
      throw err;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTraining = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!trModule.trim() || !trRole.trim() || !trYear.trim()) {
      showToast('error', 'Sila lengkapkan Nama Modul / Kursus, Peranan dan Tahun.');
      return;
    }
    const nextItem: TrainingRecord = {
      id: editingTrainingId || makeRecordId('TRN'),
      moduleName: trModule.trim(),
      role: trRole.trim(),
      year: trYear.trim(),
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingTrainingId
      ? trainings.map((x) => (x.id === editingTrainingId ? nextItem : x))
      : [...trainings, nextItem];
    await persistAll({ trainings: nextList });
    setTrainingModalOpen(false);
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pgName.trim() || !pgCenterId.trim() || !pgDeptId.trim() || !pgRole.trim() || !pgYear.trim()) {
      showToast('error', 'Sila lengkapkan Nama Program, Pusat, Jabatan, Peranan dan Tahun.');
      return;
    }
    const center = organizations.find((c) => c.id === pgCenterId);
    const dept = departments.find((d) => d.id === pgDeptId);
    const nextItem: ProgramManagementRecord = {
      id: editingProgramId || makeRecordId('PRG'),
      programName: pgName.trim(),
      centerId: pgCenterId,
      centerName: center?.name || '',
      departmentId: pgDeptId,
      departmentName: dept?.name || '',
      role: pgRole.trim(),
      year: pgYear.trim(),
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingProgramId
      ? programManagements.map((x) => (x.id === editingProgramId ? nextItem : x))
      : [...programManagements, nextItem];
    await persistAll({ programManagements: nextList });
    setProgramModalOpen(false);
  };

  const handleSaveConsultation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coTitle.trim() || !coType.trim() || !coLevel.trim() || !coYear.trim()) {
      showToast('error', 'Sila lengkapkan Tajuk, Jenis Khidmat, Peringkat dan Tahun.');
      return;
    }
    const resolvedRole =
      coRole === 'Lain-lain (Nyatakan)' ? coCustomRole.trim() : coRole.trim();
    if (!resolvedRole) {
      showToast('error', 'Sila nyatakan Peranan.');
      return;
    }
    const nextItem: ConsultationRecord = {
      id: editingConsultId || makeRecordId('CON'),
      title: coTitle.trim(),
      organization: coOrg.trim(),
      consultationType: coType.trim(),
      level: coLevel.trim(),
      role: resolvedRole,
      year: coYear.trim(),
      impact: coImpact.trim(),
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingConsultId
      ? consultations.map((x) => (x.id === editingConsultId ? nextItem : x))
      : [...consultations, nextItem];
    await persistAll({ consultations: nextList });
    setConsultModalOpen(false);
  };

  const handleSaveNpqel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nqName.trim() || !nqClass.trim() || !nqYear.trim()) return;
    const nextItem: NpqelSupervisionRecord = {
      id: editingNpqelId || makeRecordId('NPQ'),
      participantName: nqName.trim(),
      participantClass: nqClass.trim(),
      year: nqYear.trim(),
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingNpqelId
      ? npqelSupervisions.map((x) => (x.id === editingNpqelId ? nextItem : x))
      : [...npqelSupervisions, nextItem];
    await persistAll({ npqelSupervisions: nextList });
    setNpqelModalOpen(false);
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericScore = Number(evScore);
    if (!evName.trim() || !evCenterName.trim() || !evRole.trim() || !evYear.trim() || !Number.isFinite(numericScore)) {
      return;
    }
    if (numericScore < 0 || numericScore > 100) {
      showToast('error', 'Nilai penilaian program mestilah antara 0 hingga 100.');
      return;
    }
    const nextItem: ProgramEvaluationRecord = {
      id: editingEvalId || makeRecordId('EVA'),
      programName: evName.trim(),
      centerName: evCenterName.trim(),
      role: evRole.trim(),
      year: evYear.trim(),
      score: Math.round(numericScore * 10) / 10,
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingEvalId
      ? programEvaluations.map((x) => (x.id === editingEvalId ? nextItem : x))
      : [...programEvaluations, nextItem];
    await persistAll({ programEvaluations: nextList });
    setEvalModalOpen(false);
  };

  const handleSaveThinkTank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !thCommittee.trim() ||
      !thLevel.trim() ||
      !thRole.trim() ||
      !thFocus.trim() ||
      !thYear.trim() ||
      !thStatus.trim()
    ) {
      showToast('error', 'Sila lengkapkan semua maklumat wajib Pasukan Pemikir.');
      return;
    }
    const nextItem: ThinkTankRecord = {
      id: editingThinkId || makeRecordId('THK'),
      committeeName: thCommittee.trim(),
      level: thLevel.trim(),
      role: thRole.trim(),
      focusArea: thFocus.trim(),
      year: thYear.trim(),
      activeStatus: thStatus,
      updatedAt: new Date().toISOString(),
    };
    const nextList = editingThinkId
      ? thinkTankEntries.map((x) => (x.id === editingThinkId ? nextItem : x))
      : [...thinkTankEntries, nextItem];
    await persistAll({ thinkTankEntries: nextList });
    setThinkModalOpen(false);
  };

  const openEditTraining = (item: TrainingRecord) => {
    setEditingTrainingId(item.id);
    const inList = moduleOptions.includes(item.moduleName);
    setTrModuleMode(inList ? 'select' : 'other');
    setTrModule(item.moduleName);
    setTrRole(item.role);
    setTrYear(item.year);
    setTrainingModalOpen(true);
  };

  const openEditProgram = (item: ProgramManagementRecord) => {
    setEditingProgramId(item.id);
    setPgName(item.programName);
    setPgCenterId(item.centerId);
    setPgDeptId(item.departmentId);
    setPgRole(item.role);
    setPgYear(item.year);
    setProgramModalOpen(true);
  };

  const openEditConsult = (item: ConsultationRecord) => {
    setEditingConsultId(item.id);
    setCoTitle(item.title);
    setCoOrg(item.organization);
    setCoType(item.consultationType);
    setCoLevel(item.level || consultationLevelOptions[0] || FUNCTION_LEVEL_OPTIONS[0]);
    const savedRole = (item.role || '').trim();
    if (
      savedRole &&
      savedRole !== 'Lain-lain (Nyatakan)' &&
      consultationRoleOptions.includes(savedRole)
    ) {
      setCoRole(savedRole);
      setCoCustomRole('');
    } else if (savedRole) {
      setCoRole('Lain-lain (Nyatakan)');
      setCoCustomRole(savedRole === 'Lain-lain (Nyatakan)' ? '' : savedRole);
    } else {
      setCoRole(consultationRoleOptions[0] || DEFAULT_CONSULTATION_ROLES[0]);
      setCoCustomRole('');
    }
    setCoYear(item.year);
    setCoImpact(item.impact);
    setConsultModalOpen(true);
  };

  const openEditNpqel = (item: NpqelSupervisionRecord) => {
    setEditingNpqelId(item.id);
    setNqName(item.participantName);
    setNqClass(item.participantClass);
    setNqYear(item.year);
    setNpqelModalOpen(true);
  };

  const openEditEval = (item: ProgramEvaluationRecord) => {
    setEditingEvalId(item.id);
    setEvName(item.programName);
    setEvCenterName(
      item.centerName || evalCenterOptions[0] || PROGRAM_EVALUATION_CENTERS[0]
    );
    setEvRole(item.role);
    setEvYear(item.year);
    setEvScore(String(item.score));
    setEvalModalOpen(true);
  };

  const openEditThink = (item: ThinkTankRecord) => {
    setEditingThinkId(item.id);
    setThCommittee(item.committeeName);
    setThLevel(item.level);
    setThRole(item.role);
    setThFocus(item.focusArea);
    setThYear(item.year);
    setThStatus(item.activeStatus);
    setThinkModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    if (deleteTarget.kind === 'training') {
      await persistAll({ trainings: trainings.filter((x) => x.id !== deleteTarget.id) });
    } else if (deleteTarget.kind === 'program') {
      await persistAll({
        programManagements: programManagements.filter((x) => x.id !== deleteTarget.id),
      });
    } else if (deleteTarget.kind === 'consultation') {
      await persistAll({
        consultations: consultations.filter((x) => x.id !== deleteTarget.id),
      });
    } else if (deleteTarget.kind === 'npqel') {
      await persistAll({
        npqelSupervisions: npqelSupervisions.filter((x) => x.id !== deleteTarget.id),
      });
    } else if (deleteTarget.kind === 'evaluation') {
      await persistAll({
        programEvaluations: programEvaluations.filter((x) => x.id !== deleteTarget.id),
      });
    } else if (deleteTarget.kind === 'thinktank') {
      await persistAll({
        thinkTankEntries: thinkTankEntries.filter((x) => x.id !== deleteTarget.id),
      });
    }
    setDeleteTarget(null);
  };

  const meta = SECTION_META[activeSection];
  const HeaderIcon = meta.icon;
  const pgFilteredDepts = departments.filter((d) => !pgCenterId || d.centerId === pgCenterId);

  const recordsTabLabel =
    activeSection === 'latihan'
      ? 'Rekod Fungsi 1'
      : activeSection === 'konsultasi'
      ? 'Rekod Fungsi 2'
      : activeSection === 'pentaksiran'
      ? 'Rekod Fungsi 5'
      : 'Rekod Fungsi 6';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 max-w-3xl">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">{meta.title}</h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{meta.description}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canSwitchStaff && (profiles.length > 0 || Boolean(userAccount.staffId)) && (
              <StaffScopeSelector
                userAccount={userAccount}
                profiles={profiles}
                organizations={organizations}
                departments={departments}
                selectedStaffId={selectedStaffId}
                onSelectStaffId={(sid) => {
                  setSelectedStaffId(sid);
                  setActiveTab('records');
                }}
              />
            )}
            {userAccount.isAdmin && !isOwnRecord && (
              <button
                type="button"
                onClick={() => setAdminEditMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  adminEditMode
                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    : 'bg-[#0B1F3B] text-white border-[#0B1F3B] hover:bg-[#14325C]'
                }`}
              >
                {adminEditMode ? (
                  <>
                    <Eye className="w-3.5 h-3.5" /> Mod Lihat Sahaja
                  </>
                ) : (
                  <>
                    <Edit3 className="w-3.5 h-3.5" /> Kemas Kini
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <AnalyticsTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          recordsLabel={recordsTabLabel}
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' ? (
        <StaffFunctionsAnalyticsView
          activeSection={activeSection}
          userAccount={userAccount}
          profiles={profiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSelectStaff={(sid) => {
            setSelectedStaffId(sid);
            setActiveTab('records');
          }}
        />
      ) : loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
          <p className="text-xs text-slate-500">Memuatkan rekod fungsi pegawai...</p>
        </div>
      ) : (
        <>
          {/* FUNGSI 1: LATIHAN DAN PEMBANGUNAN */}
          {activeSection === 'latihan' && (
            <div className="space-y-6">
              {/* BAHAGIAN LATIHAN */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                      BAHAGIAN LATIHAN
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Rekod pengendalian modul latihan sebagai Tenaga Pengajar, Fasilitator atau Penceramah.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {userAccount.isAdmin && canEdit && (
                      <button
                        type="button"
                        onClick={() => setAdminCatalogKind('latihan')}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                      >
                        <Settings className="w-3.5 h-3.5" /> Edit Senarai Pilihan (Admin)
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTrainingId(null);
                          setTrModuleMode('select');
                          setTrModule('');
                          setTrRole('');
                          setTrYear('');
                          setTrainingModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah
                      </button>
                    )}
                  </div>
                </div>

                {trainings.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Tiada rekod pengendalian modul latihan direkodkan lagi.
                  </div>
                ) : (
                  (() => {
                    const showAll = Boolean(showAllBySection.training);
                    const visible = showAll
                      ? trainings
                      : trainings.slice(0, KEMASKINI_INITIAL_ROWS);
                    const viewTraining = (item: TrainingRecord) =>
                      setViewingDetail({
                        title: item.moduleName,
                        subtitle: 'Fungsi 1 · Bahagian Latihan',
                        fields: [
                          { label: 'Nama Modul / Kursus', value: item.moduleName, fullWidth: true },
                          { label: 'Peranan', value: item.role },
                          { label: 'Tahun', value: item.year },
                          {
                            label: 'Kemaskini Terakhir',
                            value:
                              formatKemaskiniTimestamp(
                                item.updatedAt || record?.updatedAt || record?.createdAt
                              ) || '-',
                            fullWidth: true,
                          },
                        ],
                        onEdit: canEdit ? () => openEditTraining(item) : undefined,
                      });
                    return (
                      <>
                        <div className="lg:hidden divide-y divide-slate-100">
                          {visible.map((item, idx) => (
                            <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold text-slate-500">
                                    #{idx + 1} · {item.role} · {item.year}
                                  </div>
                                  <div className="font-semibold text-sm text-[#0B1F3B] mt-0.5">
                                    <KemaskiniExpandableText
                                      text={item.moduleName}
                                      expanded={Boolean(expandedRows[`tr-${item.id}-mod`])}
                                      onToggle={() =>
                                        setExpandedRows((prev) =>
                                          toggleRowExpansion(prev, `tr-${item.id}-mod`)
                                        )
                                      }
                                      maxChars={65}
                                    />
                                  </div>
                                </div>
                                <KemaskiniIconActions
                                  onView={() => viewTraining(item)}
                                  canEdit={canEdit}
                                  onEdit={() => openEditTraining(item)}
                                  onDelete={() =>
                                    setDeleteTarget({
                                      kind: 'training',
                                      id: item.id,
                                      label: item.moduleName,
                                    })
                                  }
                                />
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono-tabular">
                                Kemaskini:{' '}
                                {formatKemaskiniTimestamp(
                                  item.updatedAt || record?.updatedAt || record?.createdAt
                                ) || '-'}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="hidden lg:block">
                          <table className="w-full table-fixed text-left border-collapse">
                            <colgroup>
                              <col className="w-[5%]" />
                              <col className="w-[37%]" />
                              <col className="w-[21%]" />
                              <col className="w-[9%]" />
                              <col className="w-[16%]" />
                              <col className="w-[12%]" />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                <th className="py-2.5 px-3">Bil.</th>
                                <th className="py-2.5 px-3">Modul</th>
                                <th className="py-2.5 px-3">Peranan</th>
                                <th className="py-2.5 px-3">Tahun</th>
                                <th className="py-2.5 px-3">Kemaskini</th>
                                <th className="py-2.5 px-3 text-right">Tindakan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {visible.map((item, idx) => (
                                <tr key={item.id} className="hover:bg-slate-50/70">
                                  <td className="py-2.5 px-3 font-mono-tabular font-semibold text-slate-500 align-top">
                                    {idx + 1}.
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-[#0B1F3B] align-top min-w-0">
                                    <KemaskiniExpandableText
                                      text={item.moduleName}
                                      expanded={Boolean(expandedRows[`tr-${item.id}-mod`])}
                                      onToggle={() =>
                                        setExpandedRows((prev) =>
                                          toggleRowExpansion(prev, `tr-${item.id}-mod`)
                                        )
                                      }
                                      maxChars={70}
                                    />
                                  </td>
                                  <td className="py-2.5 px-3 text-slate-700 align-top break-words">
                                    {item.role}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono-tabular text-slate-700 align-top">
                                    {item.year}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                    {formatKemaskiniTimestamp(
                                      item.updatedAt || record?.updatedAt || record?.createdAt
                                    ) || '-'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right align-top">
                                    <KemaskiniIconActions
                                      onView={() => viewTraining(item)}
                                      canEdit={canEdit}
                                      onEdit={() => openEditTraining(item)}
                                      onDelete={() =>
                                        setDeleteTarget({
                                          kind: 'training',
                                          id: item.id,
                                          label: item.moduleName,
                                        })
                                      }
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <KemaskiniPaginationFooter
                          totalCount={trainings.length}
                          showAll={showAll}
                          onToggleShowAll={() =>
                            setShowAllBySection((prev) => toggleRowExpansion(prev, 'training'))
                          }
                          noun="rekod latihan"
                        />
                      </>
                    );
                  })()
                )}
              </div>

              {/* BAHAGIAN PENGURUSAN PROGRAM */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                      BAHAGIAN PENGURUSAN PROGRAM
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Rekod pengurusan program mengikut Pusat, Jabatan, Peranan dan Tahun pelaksanaan.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {userAccount.isAdmin && canEdit && (
                      <button
                        type="button"
                        onClick={() => setAdminCatalogKind('program')}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                      >
                        <Settings className="w-3.5 h-3.5" /> Edit Peranan (Admin)
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingProgramId(null);
                          setPgName('');
                          setPgCenterId('');
                          setPgDeptId('');
                          setPgRole('');
                          setPgYear('');
                          setProgramModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah
                      </button>
                    )}
                  </div>
                </div>

                {programManagements.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Tiada rekod pengurusan program direkodkan lagi.
                  </div>
                ) : (
                  (() => {
                    const showAll = Boolean(showAllBySection.program);
                    const visible = showAll
                      ? programManagements
                      : programManagements.slice(0, KEMASKINI_INITIAL_ROWS);
                    const viewProgram = (item: ProgramManagementRecord) =>
                      setViewingDetail({
                        title: item.programName,
                        subtitle: 'Fungsi 1 · Bahagian Pengurusan Program',
                        fields: [
                          { label: 'Nama Program', value: item.programName, fullWidth: true },
                          { label: 'Pusat', value: item.centerName || '-' },
                          { label: 'Jabatan', value: item.departmentName || '-' },
                          { label: 'Peranan', value: item.role },
                          { label: 'Tahun', value: item.year },
                          {
                            label: 'Kemaskini Terakhir',
                            value:
                              formatKemaskiniTimestamp(
                                item.updatedAt || record?.updatedAt || record?.createdAt
                              ) || '-',
                            fullWidth: true,
                          },
                        ],
                        onEdit: canEdit ? () => openEditProgram(item) : undefined,
                      });
                    return (
                      <>
                        <div className="lg:hidden divide-y divide-slate-100">
                          {visible.map((item, idx) => (
                            <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold text-slate-500">
                                    #{idx + 1} · {item.role} · {item.year}
                                  </div>
                                  <div className="font-semibold text-sm text-[#0B1F3B] mt-0.5">
                                    <KemaskiniExpandableText
                                      text={item.programName}
                                      expanded={Boolean(expandedRows[`pg-${item.id}-name`])}
                                      onToggle={() =>
                                        setExpandedRows((prev) =>
                                          toggleRowExpansion(prev, `pg-${item.id}-name`)
                                        )
                                      }
                                      maxChars={65}
                                    />
                                  </div>
                                </div>
                                <KemaskiniIconActions
                                  onView={() => viewProgram(item)}
                                  canEdit={canEdit}
                                  onEdit={() => openEditProgram(item)}
                                  onDelete={() =>
                                    setDeleteTarget({
                                      kind: 'program',
                                      id: item.id,
                                      label: item.programName,
                                    })
                                  }
                                />
                              </div>
                              <div className="text-xs text-slate-700">
                                {item.centerName || '-'} · {item.departmentName || '-'}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono-tabular">
                                Kemaskini:{' '}
                                {formatKemaskiniTimestamp(
                                  item.updatedAt || record?.updatedAt || record?.createdAt
                                ) || '-'}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="hidden lg:block">
                          <table className="w-full table-fixed text-left border-collapse">
                            <colgroup>
                              <col className="w-[4%]" />
                              <col className="w-[23%]" />
                              <col className="w-[14%]" />
                              <col className="w-[15%]" />
                              <col className="w-[13%]" />
                              <col className="w-[7%]" />
                              <col className="w-[13%]" />
                              <col className="w-[11%]" />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                <th className="py-2.5 px-2.5">Bil.</th>
                                <th className="py-2.5 px-2.5">Nama Program</th>
                                <th className="py-2.5 px-2.5">Pusat</th>
                                <th className="py-2.5 px-2.5">Jabatan</th>
                                <th className="py-2.5 px-2.5">Peranan</th>
                                <th className="py-2.5 px-2.5">Tahun</th>
                                <th className="py-2.5 px-2.5">Kemaskini</th>
                                <th className="py-2.5 px-2.5 text-right">Tindakan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {visible.map((item, idx) => (
                                <tr key={item.id} className="hover:bg-slate-50/70">
                                  <td className="py-2.5 px-2.5 font-mono-tabular font-semibold text-slate-500 align-top">
                                    {idx + 1}.
                                  </td>
                                  <td className="py-2.5 px-2.5 font-semibold text-[#0B1F3B] align-top min-w-0">
                                    <KemaskiniExpandableText
                                      text={item.programName}
                                      expanded={Boolean(expandedRows[`pg-${item.id}-name`])}
                                      onToggle={() =>
                                        setExpandedRows((prev) =>
                                          toggleRowExpansion(prev, `pg-${item.id}-name`)
                                        )
                                      }
                                      maxChars={55}
                                    />
                                  </td>
                                  <td className="py-2.5 px-2.5 text-slate-700 align-top break-words">
                                    {item.centerName || '-'}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-slate-700 align-top break-words">
                                    {item.departmentName || '-'}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-slate-700 align-top break-words">
                                    {item.role}
                                  </td>
                                  <td className="py-2.5 px-2.5 font-mono-tabular text-slate-700 align-top">
                                    {item.year}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                    {formatKemaskiniTimestamp(
                                      item.updatedAt || record?.updatedAt || record?.createdAt
                                    ) || '-'}
                                  </td>
                                  <td className="py-2.5 px-2.5 text-right align-top">
                                    <KemaskiniIconActions
                                      onView={() => viewProgram(item)}
                                      canEdit={canEdit}
                                      onEdit={() => openEditProgram(item)}
                                      onDelete={() =>
                                        setDeleteTarget({
                                          kind: 'program',
                                          id: item.id,
                                          label: item.programName,
                                        })
                                      }
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <KemaskiniPaginationFooter
                          totalCount={programManagements.length}
                          showAll={showAll}
                          onToggleShowAll={() =>
                            setShowAllBySection((prev) => toggleRowExpansion(prev, 'program'))
                          }
                          noun="rekod pengurusan program"
                        />
                      </>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {/* FUNGSI 2: KONSULTASI */}
          {activeSection === 'konsultasi' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    REKOD KHIDMAT PEMBANGUNAN ORGANISASI (KONSULTASI)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Khidmat nasihat, bimbingan transformasi, dan sokongan keberkesanan organisasi pendidikan.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {userAccount.isAdmin && canEdit && (
                    <button
                      type="button"
                      onClick={() => setAdminCatalogKind('konsultasi')}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      <Settings className="w-3.5 h-3.5" /> Edit Senarai Pilihan (Admin)
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingConsultId(null);
                        setCoTitle('');
                        setCoOrg('');
                        setCoType('');
                        setCoLevel('');
                        setCoRole('');
                        setCoCustomRole('');
                        setCoYear('');
                        setCoImpact('');
                        setConsultModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Rekod
                    </button>
                  )}
                </div>
              </div>

              {consultations.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Tiada rekod konsultasi organisasi direkodkan lagi.
                </div>
              ) : (
                (() => {
                  const showAll = Boolean(showAllBySection.consult);
                  const visible = showAll
                    ? consultations
                    : consultations.slice(0, KEMASKINI_INITIAL_ROWS);
                  const viewConsult = (item: ConsultationRecord) =>
                    setViewingDetail({
                      title: item.title,
                      subtitle: 'Fungsi 2 · Khidmat Pembangunan Organisasi (Konsultasi)',
                      fields: [
                        { label: 'Tajuk / Program Konsultasi', value: item.title, fullWidth: true },
                        { label: 'Organisasi / Klien', value: item.organization || '-' },
                        { label: 'Jenis Khidmat', value: item.consultationType },
                        { label: 'Peringkat', value: item.level || '-' },
                        { label: 'Peranan', value: item.role || '-' },
                        { label: 'Tahun', value: item.year },
                        { label: 'Impak / Hasil', value: item.impact || '-', fullWidth: true },
                        {
                          label: 'Kemaskini Terakhir',
                          value:
                            formatKemaskiniTimestamp(
                              item.updatedAt || record?.updatedAt || record?.createdAt
                            ) || '-',
                          fullWidth: true,
                        },
                      ],
                      onEdit: canEdit ? () => openEditConsult(item) : undefined,
                    });
                  return (
                    <>
                      <div className="lg:hidden divide-y divide-slate-100">
                        {visible.map((item, idx) => (
                          <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-semibold text-slate-500">
                                  #{idx + 1} · {item.consultationType} · {item.year}
                                </div>
                                <div className="font-semibold text-sm text-[#0B1F3B] mt-0.5">
                                  <KemaskiniExpandableText
                                    text={item.title}
                                    expanded={Boolean(expandedRows[`co-${item.id}-title`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `co-${item.id}-title`)
                                      )
                                    }
                                    maxChars={65}
                                  />
                                </div>
                              </div>
                              <KemaskiniIconActions
                                onView={() => viewConsult(item)}
                                canEdit={canEdit}
                                onEdit={() => openEditConsult(item)}
                                onDelete={() =>
                                  setDeleteTarget({
                                    kind: 'consultation',
                                    id: item.id,
                                    label: item.title,
                                  })
                                }
                              />
                            </div>
                            <div className="text-xs text-slate-700 space-y-1">
                              <div>
                                Organisasi: <span className="font-medium">{item.organization || '-'}</span>
                              </div>
                              <div>
                                Peringkat: {item.level || '-'} · Peranan: {item.role || '-'}
                              </div>
                              {item.impact && (
                                <div>
                                  <span className="font-semibold text-slate-500">Impak: </span>
                                  <KemaskiniExpandableText
                                    text={item.impact}
                                    expanded={Boolean(expandedRows[`co-${item.id}-imp`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `co-${item.id}-imp`)
                                      )
                                    }
                                    maxChars={65}
                                    className="inline"
                                  />
                                </div>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-tabular">
                              Kemaskini:{' '}
                              {formatKemaskiniTimestamp(
                                item.updatedAt || record?.updatedAt || record?.createdAt
                              ) || '-'}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="hidden lg:block">
                        <table className="w-full table-fixed text-left border-collapse">
                          <colgroup>
                            <col className="w-[4%]" />
                            <col className="w-[16%]" />
                            <col className="w-[12%]" />
                            <col className="w-[11%]" />
                            <col className="w-[9%]" />
                            <col className="w-[10%]" />
                            <col className="w-[6%]" />
                            <col className="w-[12%]" />
                            <col className="w-[11%]" />
                            <col className="w-[9%]" />
                          </colgroup>
                          <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              <th className="py-2.5 px-2">Bil.</th>
                              <th className="py-2.5 px-2">Tajuk / Program</th>
                              <th className="py-2.5 px-2">Organisasi / Klien</th>
                              <th className="py-2.5 px-2">Jenis Khidmat</th>
                              <th className="py-2.5 px-2">Peringkat</th>
                              <th className="py-2.5 px-2">Peranan</th>
                              <th className="py-2.5 px-2">Tahun</th>
                              <th className="py-2.5 px-2">Impak / Hasil</th>
                              <th className="py-2.5 px-2">Kemaskini</th>
                              <th className="py-2.5 px-2 text-right">Tindakan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {visible.map((item, idx) => (
                              <tr key={item.id} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-2 font-mono-tabular font-semibold text-slate-500 align-top">
                                  {idx + 1}.
                                </td>
                                <td className="py-2.5 px-2 font-semibold text-[#0B1F3B] align-top min-w-0">
                                  <KemaskiniExpandableText
                                    text={item.title}
                                    expanded={Boolean(expandedRows[`co-${item.id}-title`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `co-${item.id}-title`)
                                      )
                                    }
                                    maxChars={45}
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-slate-700 align-top min-w-0">
                                  <KemaskiniExpandableText
                                    text={item.organization || '-'}
                                    expanded={Boolean(expandedRows[`co-${item.id}-org`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `co-${item.id}-org`)
                                      )
                                    }
                                    maxChars={40}
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                  {item.consultationType}
                                </td>
                                <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                  {item.level || '-'}
                                </td>
                                <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                  {item.role || '-'}
                                </td>
                                <td className="py-2.5 px-2 font-mono-tabular text-slate-700 align-top">
                                  {item.year}
                                </td>
                                <td className="py-2.5 px-2 text-slate-600 align-top min-w-0">
                                  <KemaskiniExpandableText
                                    text={item.impact || '-'}
                                    expanded={Boolean(expandedRows[`co-${item.id}-imp`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `co-${item.id}-imp`)
                                      )
                                    }
                                    maxChars={45}
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                  {formatKemaskiniTimestamp(
                                    item.updatedAt || record?.updatedAt || record?.createdAt
                                  ) || '-'}
                                </td>
                                <td className="py-2.5 px-2 text-right align-top">
                                  <KemaskiniIconActions
                                    onView={() => viewConsult(item)}
                                    canEdit={canEdit}
                                    onEdit={() => openEditConsult(item)}
                                    onDelete={() =>
                                      setDeleteTarget({
                                        kind: 'consultation',
                                        id: item.id,
                                        label: item.title,
                                      })
                                    }
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <KemaskiniPaginationFooter
                        totalCount={consultations.length}
                        showAll={showAll}
                        onToggleShowAll={() =>
                          setShowAllBySection((prev) => toggleRowExpansion(prev, 'consult'))
                        }
                        noun="rekod konsultasi"
                      />
                    </>
                  );
                })()
              )}
            </div>
          )}

          {/* FUNGSI 5: PENTAKSIRAN */}
          {activeSection === 'pentaksiran' && (
            <div className="space-y-6">
              <div>
                <h2 className="text-sm font-extrabold text-[#0B1F3B] uppercase tracking-wider">
                  REKOD PENTAKSIRAN:
                </h2>
              </div>

              {/* BAHAGIAN A: PENYELIAAN PESERTA NPQEL */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                      BAHAGIAN A: PENYELIAAN PESERTA NPQEL
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Senarai penyeliaan peserta NPQEL mengikut kelas peserta dan tahun.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {userAccount.isAdmin && canEdit && (
                      <button
                        type="button"
                        onClick={() => setAdminCatalogKind('npqel')}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                      >
                        <Settings className="w-3.5 h-3.5" /> Edit Tahun (Admin)
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNpqelId(null);
                          setNqName('');
                          setNqClass('');
                          setNqYear('');
                          setNpqelModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah
                      </button>
                    )}
                  </div>
                </div>

                {npqelSupervisions.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Tiada rekod penyeliaan peserta NPQEL direkodkan lagi.
                  </div>
                ) : (
                  (() => {
                    const showAll = Boolean(showAllBySection.npqel);
                    const visible = showAll
                      ? npqelSupervisions
                      : npqelSupervisions.slice(0, KEMASKINI_INITIAL_ROWS);
                    const viewNpqel = (item: NpqelSupervisionRecord) =>
                      setViewingDetail({
                        title: item.participantName,
                        subtitle: 'Fungsi 5 · Penyeliaan Peserta NPQEL',
                        fields: [
                          { label: 'Nama Peserta', value: item.participantName, fullWidth: true },
                          { label: 'Kelas Peserta', value: item.participantClass },
                          { label: 'Tahun', value: item.year },
                          {
                            label: 'Kemaskini Terakhir',
                            value:
                              formatKemaskiniTimestamp(
                                item.updatedAt || record?.updatedAt || record?.createdAt
                              ) || '-',
                            fullWidth: true,
                          },
                        ],
                        onEdit: canEdit ? () => openEditNpqel(item) : undefined,
                      });
                    return (
                      <>
                        <div className="lg:hidden divide-y divide-slate-100">
                          {visible.map((item, idx) => (
                            <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold text-slate-500">
                                    #{idx + 1} · Kelas {item.participantClass} · {item.year}
                                  </div>
                                  <div className="font-semibold text-sm text-[#0B1F3B] mt-0.5">
                                    <KemaskiniExpandableText
                                      text={item.participantName}
                                      expanded={Boolean(expandedRows[`nq-${item.id}-name`])}
                                      onToggle={() =>
                                        setExpandedRows((prev) =>
                                          toggleRowExpansion(prev, `nq-${item.id}-name`)
                                        )
                                      }
                                      maxChars={65}
                                    />
                                  </div>
                                </div>
                                <KemaskiniIconActions
                                  onView={() => viewNpqel(item)}
                                  canEdit={canEdit}
                                  onEdit={() => openEditNpqel(item)}
                                  onDelete={() =>
                                    setDeleteTarget({
                                      kind: 'npqel',
                                      id: item.id,
                                      label: item.participantName,
                                    })
                                  }
                                />
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono-tabular">
                                Kemaskini:{' '}
                                {formatKemaskiniTimestamp(
                                  item.updatedAt || record?.updatedAt || record?.createdAt
                                ) || '-'}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="hidden lg:block">
                          <table className="w-full table-fixed text-left border-collapse">
                            <colgroup>
                              <col className="w-[5%]" />
                              <col className="w-[34%]" />
                              <col className="w-[21%]" />
                              <col className="w-[10%]" />
                              <col className="w-[18%]" />
                              <col className="w-[12%]" />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                <th className="py-2.5 px-3">Bil.</th>
                                <th className="py-2.5 px-3">Nama Peserta</th>
                                <th className="py-2.5 px-3">Kelas Peserta</th>
                                <th className="py-2.5 px-3">Tahun</th>
                                <th className="py-2.5 px-3">Kemaskini</th>
                                <th className="py-2.5 px-3 text-right">Tindakan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {visible.map((item, idx) => (
                                <tr key={item.id} className="hover:bg-slate-50/70">
                                  <td className="py-2.5 px-3 font-mono-tabular font-semibold text-slate-500 align-top">
                                    {idx + 1}.
                                  </td>
                                  <td className="py-2.5 px-3 font-semibold text-[#0B1F3B] align-top min-w-0">
                                    <KemaskiniExpandableText
                                      text={item.participantName}
                                      expanded={Boolean(expandedRows[`nq-${item.id}-name`])}
                                      onToggle={() =>
                                        setExpandedRows((prev) =>
                                          toggleRowExpansion(prev, `nq-${item.id}-name`)
                                        )
                                      }
                                      maxChars={70}
                                    />
                                  </td>
                                  <td className="py-2.5 px-3 font-mono-tabular text-slate-700 align-top break-words">
                                    {item.participantClass}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono-tabular text-slate-700 align-top">
                                    {item.year}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                    {formatKemaskiniTimestamp(
                                      item.updatedAt || record?.updatedAt || record?.createdAt
                                    ) || '-'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right align-top">
                                    <KemaskiniIconActions
                                      onView={() => viewNpqel(item)}
                                      canEdit={canEdit}
                                      onEdit={() => openEditNpqel(item)}
                                      onDelete={() =>
                                        setDeleteTarget({
                                          kind: 'npqel',
                                          id: item.id,
                                          label: item.participantName,
                                        })
                                      }
                                    />
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <KemaskiniPaginationFooter
                          totalCount={npqelSupervisions.length}
                          showAll={showAll}
                          onToggleShowAll={() =>
                            setShowAllBySection((prev) => toggleRowExpansion(prev, 'npqel'))
                          }
                          noun="rekod penyeliaan"
                        />
                      </>
                    );
                  })()
                )}
              </div>

              {/* BAHAGIAN B: PENILAIAN PROGRAM */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                      BAHAGIAN B: PENILAIAN PROGRAM
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Masukkan nilai penilaian program; markah 90% dan ke atas dikategorikan sebagai Cemerlang.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {userAccount.isAdmin && canEdit && (
                      <button
                        type="button"
                        onClick={() => setAdminCatalogKind('pentaksiran')}
                        className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                      >
                        <Settings className="w-3.5 h-3.5" /> Edit Senarai Pilihan (Admin)
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEvalId(null);
                          setEvName('');
                          setEvCenterName('');
                          setEvRole('');
                          setEvYear('');
                          setEvScore('');
                          setEvalModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" /> Tambah
                      </button>
                    )}
                  </div>
                </div>

                {programEvaluations.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    Tiada rekod penilaian program direkodkan lagi.
                  </div>
                ) : (
                  (() => {
                    const showAll = Boolean(showAllBySection.eval);
                    const visible = showAll
                      ? programEvaluations
                      : programEvaluations.slice(0, KEMASKINI_INITIAL_ROWS);
                    const viewEval = (item: ProgramEvaluationRecord) => {
                      const rating = getProgramEvaluationRating(item.score);
                      setViewingDetail({
                        title: item.programName,
                        subtitle: 'Fungsi 5 · Penilaian Program',
                        fields: [
                          { label: 'Nama Program', value: item.programName, fullWidth: true },
                          { label: 'Pusat', value: item.centerName || '-' },
                          { label: 'Peranan', value: item.role },
                          { label: 'Tahun', value: item.year },
                          { label: 'Penilaian Program', value: `${item.score}% (${rating})` },
                          {
                            label: 'Kemaskini Terakhir',
                            value:
                              formatKemaskiniTimestamp(
                                item.updatedAt || record?.updatedAt || record?.createdAt
                              ) || '-',
                            fullWidth: true,
                          },
                        ],
                        onEdit: canEdit ? () => openEditEval(item) : undefined,
                      });
                    };
                    return (
                      <>
                        <div className="lg:hidden divide-y divide-slate-100">
                          {visible.map((item, idx) => {
                            const rating = getProgramEvaluationRating(item.score);
                            return (
                              <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-semibold text-slate-500">
                                      #{idx + 1} · {item.role} · {item.year}
                                    </div>
                                    <div className="font-semibold text-sm text-[#0B1F3B] mt-0.5">
                                      <KemaskiniExpandableText
                                        text={item.programName}
                                        expanded={Boolean(expandedRows[`ev-${item.id}-name`])}
                                        onToggle={() =>
                                          setExpandedRows((prev) =>
                                            toggleRowExpansion(prev, `ev-${item.id}-name`)
                                          )
                                        }
                                        maxChars={65}
                                      />
                                    </div>
                                  </div>
                                  <KemaskiniIconActions
                                    onView={() => viewEval(item)}
                                    canEdit={canEdit}
                                    onEdit={() => openEditEval(item)}
                                    onDelete={() =>
                                      setDeleteTarget({
                                        kind: 'evaluation',
                                        id: item.id,
                                        label: item.programName,
                                      })
                                    }
                                  />
                                </div>
                                <div className="text-xs text-slate-700 flex flex-wrap gap-x-3 gap-y-1">
                                  <span>Pusat: {item.centerName || '-'}</span>
                                  <span className="font-mono-tabular font-semibold text-[#0B1F3B]">
                                    {item.score}%{' '}
                                    <span
                                      className={
                                        item.score >= 90 ? 'text-emerald-700' : 'text-slate-600'
                                      }
                                    >
                                      ({rating})
                                    </span>
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono-tabular">
                                  Kemaskini:{' '}
                                  {formatKemaskiniTimestamp(
                                    item.updatedAt || record?.updatedAt || record?.createdAt
                                  ) || '-'}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="hidden lg:block">
                          <table className="w-full table-fixed text-left border-collapse">
                            <colgroup>
                              <col className="w-[4%]" />
                              <col className="w-[23%]" />
                              <col className="w-[15%]" />
                              <col className="w-[13%]" />
                              <col className="w-[7%]" />
                              <col className="w-[15%]" />
                              <col className="w-[12%]" />
                              <col className="w-[11%]" />
                            </colgroup>
                            <thead>
                              <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                <th className="py-2.5 px-2.5">Bil.</th>
                                <th className="py-2.5 px-2.5">Nama Program</th>
                                <th className="py-2.5 px-2.5">Pusat</th>
                                <th className="py-2.5 px-2.5">Peranan</th>
                                <th className="py-2.5 px-2.5">Tahun</th>
                                <th className="py-2.5 px-2.5">Penilaian Program</th>
                                <th className="py-2.5 px-2.5">Kemaskini</th>
                                <th className="py-2.5 px-2.5 text-right">Tindakan</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs">
                              {visible.map((item, idx) => {
                                const rating = getProgramEvaluationRating(item.score);
                                return (
                                  <tr key={item.id} className="hover:bg-slate-50/70">
                                    <td className="py-2.5 px-2.5 font-mono-tabular font-semibold text-slate-500 align-top">
                                      {idx + 1}.
                                    </td>
                                    <td className="py-2.5 px-2.5 font-semibold text-[#0B1F3B] align-top min-w-0">
                                      <KemaskiniExpandableText
                                        text={item.programName}
                                        expanded={Boolean(expandedRows[`ev-${item.id}-name`])}
                                        onToggle={() =>
                                          setExpandedRows((prev) =>
                                            toggleRowExpansion(prev, `ev-${item.id}-name`)
                                          )
                                        }
                                        maxChars={55}
                                      />
                                    </td>
                                    <td className="py-2.5 px-2.5 text-slate-700 align-top break-words">
                                      {item.centerName || '-'}
                                    </td>
                                    <td className="py-2.5 px-2.5 text-slate-700 align-top break-words">
                                      {item.role}
                                    </td>
                                    <td className="py-2.5 px-2.5 font-mono-tabular text-slate-700 align-top">
                                      {item.year}
                                    </td>
                                    <td className="py-2.5 px-2.5 font-mono-tabular font-semibold text-[#0B1F3B] align-top break-words">
                                      {item.score}%{' '}
                                      <span
                                        className={
                                          item.score >= 90 ? 'text-emerald-700' : 'text-slate-600'
                                        }
                                      >
                                        ({rating})
                                      </span>
                                    </td>
                                    <td className="py-2.5 px-2.5 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                      {formatKemaskiniTimestamp(
                                        item.updatedAt || record?.updatedAt || record?.createdAt
                                      ) || '-'}
                                    </td>
                                    <td className="py-2.5 px-2.5 text-right align-top">
                                      <KemaskiniIconActions
                                        onView={() => viewEval(item)}
                                        canEdit={canEdit}
                                        onEdit={() => openEditEval(item)}
                                        onDelete={() =>
                                          setDeleteTarget({
                                            kind: 'evaluation',
                                            id: item.id,
                                            label: item.programName,
                                          })
                                        }
                                      />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>

                        <KemaskiniPaginationFooter
                          totalCount={programEvaluations.length}
                          showAll={showAll}
                          onToggleShowAll={() =>
                            setShowAllBySection((prev) => toggleRowExpansion(prev, 'eval'))
                          }
                          noun="rekod penilaian"
                        />
                      </>
                    );
                  })()
                )}
              </div>
            </div>
          )}

          {/* FUNGSI 6: PASUKAN PEMIKIR */}
          {activeSection === 'pemikir' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    REKOD KEANGGOTAAN PASUKAN PEMIKIR
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Senarai jawatankuasa pemikir, peringkat penglibatan, peranan serta bidang fokus strategik.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {userAccount.isAdmin && canEdit && (
                    <button
                      type="button"
                      onClick={() => setAdminCatalogKind('pemikir')}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      <Settings className="w-3.5 h-3.5" /> Edit Senarai Pilihan (Admin)
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingThinkId(null);
                        setThCommittee('');
                        setThLevel('');
                        setThRole('');
                        setThFocus('');
                        setThYear('');
                        setThStatus('');
                        setThinkModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Rekod
                    </button>
                  )}
                </div>
              </div>

              {thinkTankEntries.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-500">
                  Tiada rekod keanggotaan pasukan pemikir direkodkan lagi.
                </div>
              ) : (
                (() => {
                  const showAll = Boolean(showAllBySection.think);
                  const visible = showAll
                    ? thinkTankEntries
                    : thinkTankEntries.slice(0, KEMASKINI_INITIAL_ROWS);
                  const viewThink = (item: ThinkTankRecord) =>
                    setViewingDetail({
                      title: item.committeeName,
                      subtitle: 'Fungsi 6 · Pasukan Pemikir',
                      fields: [
                        {
                          label: 'Nama Jawatankuasa / Pasukan',
                          value: item.committeeName,
                          fullWidth: true,
                        },
                        { label: 'Peringkat', value: item.level },
                        { label: 'Peranan', value: item.role },
                        { label: 'Tahun', value: item.year },
                        { label: 'Status', value: item.activeStatus },
                        { label: 'Bidang Fokus', value: item.focusArea || '-', fullWidth: true },
                        {
                          label: 'Kemaskini Terakhir',
                          value:
                            formatKemaskiniTimestamp(
                              item.updatedAt || record?.updatedAt || record?.createdAt
                            ) || '-',
                          fullWidth: true,
                        },
                      ],
                      onEdit: canEdit ? () => openEditThink(item) : undefined,
                    });
                  return (
                    <>
                      <div className="lg:hidden divide-y divide-slate-100">
                        {visible.map((item, idx) => (
                          <div key={item.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-semibold text-slate-500">
                                  #{idx + 1} · {item.level} · {item.year} ·{' '}
                                  <span
                                    className={
                                      item.activeStatus === 'Aktif'
                                        ? 'text-emerald-700'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {item.activeStatus}
                                  </span>
                                </div>
                                <div className="font-semibold text-sm text-[#0B1F3B] mt-0.5">
                                  <KemaskiniExpandableText
                                    text={item.committeeName}
                                    expanded={Boolean(expandedRows[`th-${item.id}-com`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `th-${item.id}-com`)
                                      )
                                    }
                                    maxChars={65}
                                  />
                                </div>
                              </div>
                              <KemaskiniIconActions
                                onView={() => viewThink(item)}
                                canEdit={canEdit}
                                onEdit={() => openEditThink(item)}
                                onDelete={() =>
                                  setDeleteTarget({
                                    kind: 'thinktank',
                                    id: item.id,
                                    label: item.committeeName,
                                  })
                                }
                              />
                            </div>
                            <div className="text-xs text-slate-700 space-y-1">
                              <div>Peranan: {item.role}</div>
                              <div>
                                <span className="font-semibold text-slate-500">Bidang Fokus: </span>
                                <KemaskiniExpandableText
                                  text={item.focusArea || '-'}
                                  expanded={Boolean(expandedRows[`th-${item.id}-foc`])}
                                  onToggle={() =>
                                    setExpandedRows((prev) =>
                                      toggleRowExpansion(prev, `th-${item.id}-foc`)
                                    )
                                  }
                                  maxChars={65}
                                  className="inline"
                                />
                              </div>
                            </div>
                            <div className="text-[11px] text-slate-500 font-mono-tabular">
                              Kemaskini:{' '}
                              {formatKemaskiniTimestamp(
                                item.updatedAt || record?.updatedAt || record?.createdAt
                              ) || '-'}
                            </div>
                          </div>
                        ))}
                      </div>

                      <div className="hidden lg:block">
                        <table className="w-full table-fixed text-left border-collapse">
                          <colgroup>
                            <col className="w-[4%]" />
                            <col className="w-[19%]" />
                            <col className="w-[10%]" />
                            <col className="w-[11%]" />
                            <col className="w-[18%]" />
                            <col className="w-[7%]" />
                            <col className="w-[8%]" />
                            <col className="w-[13%]" />
                            <col className="w-[10%]" />
                          </colgroup>
                          <thead>
                            <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                              <th className="py-2.5 px-2">Bil.</th>
                              <th className="py-2.5 px-2">Nama Jawatankuasa</th>
                              <th className="py-2.5 px-2">Peringkat</th>
                              <th className="py-2.5 px-2">Peranan</th>
                              <th className="py-2.5 px-2">Bidang Fokus</th>
                              <th className="py-2.5 px-2">Tahun</th>
                              <th className="py-2.5 px-2">Status</th>
                              <th className="py-2.5 px-2">Kemaskini</th>
                              <th className="py-2.5 px-2 text-right">Tindakan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {visible.map((item, idx) => (
                              <tr key={item.id} className="hover:bg-slate-50/70">
                                <td className="py-2.5 px-2 font-mono-tabular font-semibold text-slate-500 align-top">
                                  {idx + 1}.
                                </td>
                                <td className="py-2.5 px-2 font-semibold text-[#0B1F3B] align-top min-w-0">
                                  <KemaskiniExpandableText
                                    text={item.committeeName}
                                    expanded={Boolean(expandedRows[`th-${item.id}-com`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `th-${item.id}-com`)
                                      )
                                    }
                                    maxChars={50}
                                  />
                                </td>
                                <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                  {item.level}
                                </td>
                                <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                  {item.role}
                                </td>
                                <td className="py-2.5 px-2 text-slate-600 align-top min-w-0">
                                  <KemaskiniExpandableText
                                    text={item.focusArea || '-'}
                                    expanded={Boolean(expandedRows[`th-${item.id}-foc`])}
                                    onToggle={() =>
                                      setExpandedRows((prev) =>
                                        toggleRowExpansion(prev, `th-${item.id}-foc`)
                                      )
                                    }
                                    maxChars={55}
                                  />
                                </td>
                                <td className="py-2.5 px-2 font-mono-tabular text-slate-700 align-top">
                                  {item.year}
                                </td>
                                <td className="py-2.5 px-2 align-top">
                                  <span
                                    className={`font-semibold ${
                                      item.activeStatus === 'Aktif'
                                        ? 'text-emerald-700'
                                        : 'text-slate-500'
                                    }`}
                                  >
                                    {item.activeStatus}
                                  </span>
                                </td>
                                <td className="py-2.5 px-2 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                  {formatKemaskiniTimestamp(
                                    item.updatedAt || record?.updatedAt || record?.createdAt
                                  ) || '-'}
                                </td>
                                <td className="py-2.5 px-2 text-right align-top">
                                  <KemaskiniIconActions
                                    onView={() => viewThink(item)}
                                    canEdit={canEdit}
                                    onEdit={() => openEditThink(item)}
                                    onDelete={() =>
                                      setDeleteTarget({
                                        kind: 'thinktank',
                                        id: item.id,
                                        label: item.committeeName,
                                      })
                                    }
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      <KemaskiniPaginationFooter
                        totalCount={thinkTankEntries.length}
                        showAll={showAll}
                        onToggleShowAll={() =>
                          setShowAllBySection((prev) => toggleRowExpansion(prev, 'think'))
                        }
                        noun="rekod pasukan pemikir"
                      />
                    </>
                  );
                })()
              )}
            </div>
          )}
        </>
      )}

      {/* Confirm Delete Dialog */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Padam Rekod"
        description={`Sahkan pemadaman rekod "${deleteTarget?.label || ''}"?`}
        confirmLabel="Padam"
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <KemaskiniRecordDetailModal
        open={Boolean(viewingDetail)}
        title={viewingDetail?.title || 'Butiran Rekod'}
        subtitle={viewingDetail?.subtitle}
        fields={viewingDetail?.fields || []}
        onClose={() => setViewingDetail(null)}
        onEdit={viewingDetail?.onEdit}
      />

      {/* Modal: Bahagian Latihan */}
      {trainingModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setTrainingModalOpen(false)}
        >
          <form
            onSubmit={handleSaveTraining}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingTrainingId ? 'Kemas Kini Rekod Latihan' : 'Tambah Rekod Latihan'}
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setTrainingModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Nama Modul / Kursus *
                </label>
                <div className="grid grid-cols-2 gap-2.5 mb-2.5">
                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      trModuleMode === 'select'
                        ? 'bg-[#0B1F3B]/5 border-[#0B1F3B] text-[#0B1F3B]'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="trModuleMode"
                      value="select"
                      checked={trModuleMode === 'select'}
                      onChange={() => {
                        setTrModuleMode('select');
                        setTrModule((prev) => (moduleOptions.includes(prev) ? prev : ''));
                      }}
                      className="accent-[#0B1F3B]"
                    />
                    <span>Pilih Nama Modul</span>
                  </label>
                  <label
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      trModuleMode === 'other'
                        ? 'bg-[#0B1F3B]/5 border-[#0B1F3B] text-[#0B1F3B]'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="trModuleMode"
                      value="other"
                      checked={trModuleMode === 'other'}
                      onChange={() => {
                        setTrModuleMode('other');
                        setTrModule((prev) => (moduleOptions.includes(prev) ? '' : prev));
                      }}
                      className="accent-[#0B1F3B]"
                    />
                    <span>Lain-lain</span>
                  </label>
                </div>

                {trModuleMode === 'select' ? (
                  <select
                    required
                    value={trModule}
                    onChange={(e) => setTrModule(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Nama Modul --</option>
                    {moduleOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={trModule}
                    onChange={(e) => setTrModule(e.target.value)}
                    placeholder="Masukkan nama modul atau latihan..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peranan *</label>
                  <select
                    required
                    value={trRole}
                    onChange={(e) => setTrRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Peranan--</option>
                    {trRole && !trainingRoleOptions.includes(trRole) && (
                      <option value={trRole}>{trRole}</option>
                    )}
                    {trainingRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={trYear}
                    onChange={(e) => setTrYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {trYear && !yearOptions.includes(trYear) && <option value={trYear}>{trYear}</option>}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setTrainingModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Bahagian Pengurusan Program */}
      {programModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setProgramModalOpen(false)}
        >
          <form
            onSubmit={handleSaveProgram}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingProgramId ? 'Kemas Kini Pengurusan Program' : 'Tambah Pengurusan Program'}
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setProgramModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Program *
                </label>
                <input
                  type="text"
                  required
                  value={pgName}
                  onChange={(e) => setPgName(e.target.value)}
                  placeholder="cth: Program AI Kepimpinan Pendidikan"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pusat *</label>
                  <select
                    required
                    value={pgCenterId}
                    onChange={(e) => {
                      const nextCid = e.target.value;
                      setPgCenterId(nextCid);
                      setPgDeptId('');
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Pusat --</option>
                    {organizations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan *</label>
                  <select
                    required
                    value={pgDeptId}
                    onChange={(e) => setPgDeptId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Jabatan --</option>
                    {pgFilteredDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peranan *</label>
                  <select
                    required
                    value={pgRole}
                    onChange={(e) => setPgRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Peranan--</option>
                    {pgRole && !pmRoleOptions.includes(pgRole) && (
                      <option value={pgRole}>{pgRole}</option>
                    )}
                    {pmRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={pgYear}
                    onChange={(e) => setPgYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {pgYear && !yearOptions.includes(pgYear) && <option value={pgYear}>{pgYear}</option>}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setProgramModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Konsultasi */}
      {consultModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setConsultModalOpen(false)}
        >
          <form
            onSubmit={handleSaveConsultation}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingConsultId ? 'Kemas Kini Rekod Konsultasi' : 'Tambah Rekod Konsultasi'}
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setConsultModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tajuk / Program Konsultasi *
                  </label>
                  <input
                    type="text"
                    required
                    value={coTitle}
                    onChange={(e) => setCoTitle(e.target.value)}
                    placeholder="cth: Bimbingan Transformasi Sekolah TS25"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Organisasi / Klien *
                  </label>
                  <input
                    type="text"
                    required
                    value={coOrg}
                    onChange={(e) => setCoOrg(e.target.value)}
                    placeholder="cth: JPN / PPD / Sekolah Kluster"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jenis Khidmat *
                  </label>
                  <select
                    required
                    value={coType}
                    onChange={(e) => setCoType(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Jenis Khidmat--</option>
                    {coType && !consultationTypeOptions.includes(coType) && (
                      <option value={coType}>{coType}</option>
                    )}
                    {consultationTypeOptions.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Peringkat *
                  </label>
                  <select
                    required
                    value={coLevel}
                    onChange={(e) => setCoLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Peringkat --</option>
                    {coLevel && !consultationLevelOptions.includes(coLevel) && (
                      <option value={coLevel}>{coLevel}</option>
                    )}
                    {consultationLevelOptions.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peranan *</label>
                  <select
                    required
                    value={coRole}
                    onChange={(e) => {
                      const nextVal = e.target.value;
                      setCoRole(nextVal);
                      if (nextVal !== 'Lain-lain (Nyatakan)') {
                        setCoCustomRole('');
                      }
                    }}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Peranan --</option>
                    {coRole && !consultationRoleOptions.includes(coRole) && (
                      <option value={coRole}>{coRole}</option>
                    )}
                    {consultationRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  {coRole === 'Lain-lain (Nyatakan)' && (
                    <input
                      type="text"
                      required
                      value={coCustomRole}
                      onChange={(e) => setCoCustomRole(e.target.value)}
                      placeholder="Nyatakan peranan anda..."
                      className="mt-2 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={coYear}
                    onChange={(e) => setCoYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {coYear && !yearOptions.includes(coYear) && <option value={coYear}>{coYear}</option>}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Impak / Hasil
                  </label>
                  <input
                    type="text"
                    value={coImpact}
                    onChange={(e) => setCoImpact(e.target.value)}
                    placeholder="cth: Peningkatan skor kepimpinan organisasi"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setConsultModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: NPQEL */}
      {npqelModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setNpqelModalOpen(false)}
        >
          <form
            onSubmit={handleSaveNpqel}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-lg w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingNpqelId
                  ? 'Kemas Kini Penyeliaan Peserta NPQEL'
                  : 'Tambah Penyeliaan Peserta NPQEL'}
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setNpqelModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Peserta *
                </label>
                <input
                  type="text"
                  required
                  value={nqName}
                  onChange={(e) => setNqName(e.target.value)}
                  placeholder="cth: Jamal"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kelas Peserta *
                  </label>
                  <input
                    type="text"
                    required
                    value={nqClass}
                    onChange={(e) => setNqClass(e.target.value)}
                    placeholder="cth: SRBE1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={nqYear}
                    onChange={(e) => setNqYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {nqYear && !yearOptions.includes(nqYear) && <option value={nqYear}>{nqYear}</option>}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setNpqelModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Penilaian Program */}
      {evalModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setEvalModalOpen(false)}
        >
          <form
            onSubmit={handleSaveEvaluation}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingEvalId ? 'Kemas Kini Penilaian Program' : 'Tambah Penilaian Program'}
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setEvalModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nama Program *
                </label>
                <input
                  type="text"
                  required
                  value={evName}
                  onChange={(e) => setEvName(e.target.value)}
                  placeholder="cth: Modul AI"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Pusat *</label>
                <select
                  required
                  value={evCenterName}
                  onChange={(e) => setEvCenterName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                >
                  <option value="">-- Pilih Pusat --</option>
                  {evCenterName && !evalCenterOptions.includes(evCenterName) && (
                    <option value={evCenterName}>{evCenterName}</option>
                  )}
                  {evalCenterOptions.map((center) => (
                    <option key={center} value={center}>
                      {center}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peranan *</label>
                  <select
                    required
                    value={evRole}
                    onChange={(e) => setEvRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Peranan--</option>
                    {evRole && !evalRoleOptions.includes(evRole) && (
                      <option value={evRole}>{evRole}</option>
                    )}
                    {evalRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={evYear}
                    onChange={(e) => setEvYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {evYear && !yearOptions.includes(evYear) && <option value={evYear}>{evYear}</option>}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Penilaian Program (%) *
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={100}
                    required
                    value={evScore}
                    onChange={(e) => setEvScore(e.target.value)}
                    placeholder="cth: 98.4"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Paparan Penilaian Program
                  </label>
                  <div className="px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg font-mono-tabular font-semibold text-[#0B1F3B]">
                    {evScore.trim() !== '' && Number.isFinite(Number(evScore))
                      ? `${Number(evScore)}% (${getProgramEvaluationRating(Number(evScore))})`
                      : '-'}
                  </div>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEvalModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Pasukan Pemikir */}
      {thinkModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setThinkModalOpen(false)}
        >
          <form
            onSubmit={handleSaveThinkTank}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingThinkId ? 'Kemas Kini Pasukan Pemikir' : 'Tambah Pasukan Pemikir'}
              </h4>
              <button
                type="button"
                disabled={saving}
                onClick={() => setThinkModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Jawatankuasa / Pasukan *
                  </label>
                  <input
                    type="text"
                    required
                    value={thCommittee}
                    onChange={(e) => setThCommittee(e.target.value)}
                    placeholder="cth: Jawatankuasa Pemikir Dasar Digital & AI KPM"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Peringkat *
                  </label>
                  <select
                    required
                    value={thLevel}
                    onChange={(e) => setThLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Peringkat--</option>
                    {thLevel && !thinkTankLevelOptions.includes(thLevel) && (
                      <option value={thLevel}>{thLevel}</option>
                    )}
                    {thinkTankLevelOptions.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peranan *</label>
                  <select
                    required
                    value={thRole}
                    onChange={(e) => setThRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Peranan--</option>
                    {thRole && !thinkTankRoleOptions.includes(thRole) && (
                      <option value={thRole}>{thRole}</option>
                    )}
                    {thinkTankRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bidang Fokus *
                  </label>
                  <input
                    type="text"
                    required
                    value={thFocus}
                    onChange={(e) => setThFocus(e.target.value)}
                    placeholder="cth: Kepimpinan AI, Analitik Data & Transformasi Pendidikan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={thYear}
                    onChange={(e) => setThYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {thYear && !yearOptions.includes(thYear) && <option value={thYear}>{thYear}</option>}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status *</label>
                  <select
                    required
                    value={thStatus}
                    onChange={(e) => setThStatus(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Status--</option>
                    {thStatus && !thinkTankStatusOptions.includes(thStatus) && (
                      <option value={thStatus}>{thStatus}</option>
                    )}
                    {thinkTankStatusOptions.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setThinkModalOpen(false)}
                className="px-3.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {userAccount.isAdmin && adminCatalogKind && (
        <AdminCatalogModal
          open={Boolean(adminCatalogKind)}
          onClose={() => setAdminCatalogKind(null)}
          title={
            adminCatalogKind === 'latihan'
              ? 'Urus Senarai Pilihan Bahagian Latihan (Admin)'
              : adminCatalogKind === 'program'
              ? 'Urus Peranan Pengurusan Program (Admin)'
              : adminCatalogKind === 'konsultasi'
              ? 'Urus Senarai Pilihan Konsultasi (Admin)'
              : adminCatalogKind === 'npqel'
              ? 'Urus Senarai Tahun (Admin)'
              : adminCatalogKind === 'pentaksiran'
              ? 'Urus Senarai Pilihan Pentaksiran (Admin)'
              : 'Urus Senarai Pilihan Pasukan Pemikir (Admin)'
          }
          description="Tambah, sunting atau padam pilihan dalam dropdown borang ini."
          tabs={((): CatalogTabConfig[] => {
            if (adminCatalogKind === 'latihan') {
              return [
                {
                  key: 'modules',
                  label: 'Nama Modul / Kursus',
                  placeholder: 'Contoh: Modul Kepimpinan Digital',
                  items: moduleOptions,
                },
                {
                  key: 'roles',
                  label: 'Peranan',
                  placeholder: 'Contoh: Tenaga Pengajar',
                  items: trainingRoleOptions,
                },
              ];
            }
            if (adminCatalogKind === 'program') {
              return [
                {
                  key: 'pmRoles',
                  label: 'Peranan',
                  placeholder: 'Contoh: Penyelaras Program',
                  items: pmRoleOptions,
                },
              ];
            }
            if (adminCatalogKind === 'konsultasi') {
              return [
                {
                  key: 'cTypes',
                  label: 'Jenis Khidmat',
                  placeholder: 'Contoh: Khidmat Nasihat Strategik',
                  items: consultationTypeOptions,
                },
                {
                  key: 'cLevels',
                  label: 'Peringkat',
                  placeholder: 'Contoh: Kebangsaan',
                  items: consultationLevelOptions,
                },
                {
                  key: 'cRoles',
                  label: 'Peranan',
                  placeholder: 'Contoh: Konsultan',
                  items: consultationRoleOptions,
                },
              ];
            }
            if (adminCatalogKind === 'npqel') {
              return [
                {
                  key: 'years',
                  label: 'Tahun',
                  placeholder: 'Contoh: 2027',
                  items: yearOptions,
                },
              ];
            }
            if (adminCatalogKind === 'pentaksiran') {
              return [
                {
                  key: 'centers',
                  label: 'Pusat',
                  placeholder: 'Contoh: Pusat Pengurusan Kepimpinan',
                  items: evalCenterOptions,
                },
                {
                  key: 'evRoles',
                  label: 'Peranan',
                  placeholder: 'Contoh: Penilai Program',
                  items: evalRoleOptions,
                },
                {
                  key: 'years',
                  label: 'Tahun',
                  placeholder: 'Contoh: 2027',
                  items: yearOptions,
                },
              ];
            }
            return [
              {
                key: 'levels',
                label: 'Peringkat',
                placeholder: 'Contoh: Kebangsaan',
                items: thinkTankLevelOptions,
              },
              {
                key: 'roles',
                label: 'Peranan',
                placeholder: 'Contoh: Pengerusi',
                items: thinkTankRoleOptions,
              },
              {
                key: 'years',
                label: 'Tahun',
                placeholder: 'Contoh: 2027',
                items: yearOptions,
              },
              {
                key: 'statuses',
                label: 'Status',
                placeholder: 'Contoh: Aktif',
                items: thinkTankStatusOptions,
              },
            ];
          })()}
          onSave={async (updatedByKey) => {
            try {
              if (adminCatalogKind === 'latihan') {
                await saveSystemSettings({
                  iabModules: updatedByKey.modules || [],
                  trainingRoleCategories: updatedByKey.roles || [],
                });
              } else if (adminCatalogKind === 'program') {
                await saveSystemSettings({
                  programManagementRoleCategories: updatedByKey.pmRoles || [],
                });
              } else if (adminCatalogKind === 'konsultasi') {
                await saveSystemSettings({
                  consultationTypeCategories: updatedByKey.cTypes || [],
                  consultationLevelCategories: updatedByKey.cLevels || [],
                  consultationRoleCategories: updatedByKey.cRoles || [],
                });
              } else if (adminCatalogKind === 'npqel') {
                await saveSystemSettings({
                  publicationYears: updatedByKey.years || [],
                });
              } else if (adminCatalogKind === 'pentaksiran') {
                await saveSystemSettings({
                  programEvaluationCenterCategories: updatedByKey.centers || [],
                  evaluationRoleCategories: updatedByKey.evRoles || [],
                  publicationYears: updatedByKey.years || [],
                });
              } else if (adminCatalogKind === 'pemikir') {
                await saveSystemSettings({
                  thinkTankLevelCategories: updatedByKey.levels || [],
                  thinkTankRoleCategories: updatedByKey.roles || [],
                  publicationYears: updatedByKey.years || [],
                  thinkTankStatusCategories: updatedByKey.statuses || [],
                });
              }
              const latest = await getSystemSettings().catch(() => null);
              if (latest) setSysSettings(latest);
              await onSystemSettingsUpdated?.();
              showToast('success', 'Senarai pilihan berjaya dikemas kini.');
              setAdminCatalogKind(null);
            } catch (err: any) {
              showToast('error', err?.message || 'Gagal menyimpan senarai pilihan.');
              throw err;
            }
          }}
        />
      )}
    </div>
  );
};
