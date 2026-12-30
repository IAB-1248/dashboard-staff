import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Building2,
  Edit3,
  Eye,
  Loader2,
  Plus,
  Save,
  School,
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
  type DetailFieldItem,
  toggleRowExpansion,
} from '../components/KemaskiniTableControls';
import { AnalyticsTabBar } from '../components/ModuleAnalyticsPrimitives';
import { TeachingExperienceAnalyticsView } from '../components/analytics/ProfileAndCareerAnalytics';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import {
  DEFAULT_SCHOOL_SUBJECTS,
  EXTERNAL_TEACHING_TYPES,
  IAB_TEACHING_TYPES,
  formatKemaskiniTimestamp,
} from '../lib/constants';
import {
  getSystemSettings,
  getTeachingExperience,
  makeRecordId,
  saveSystemSettings,
  saveTeachingExperience,
} from '../services/firestoreService';
import type {
  Department,
  OrganizationCenter,
  StaffProfile,
  SystemSetting,
  TeachingExternalEntry,
  TeachingIabEntry,
  TeachingSchoolEntry,
  UserAccount,
} from '../types/iab';

interface PengalamanMengajarPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  sysSettings?: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

export const PengalamanMengajarPage: React.FC<PengalamanMengajarPageProps> = ({
  userAccount,
  profiles,
  organizations = [],
  departments = [],
  sysSettings: propSysSettings,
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
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(propSysSettings || null);
  const [catalogModalKind, setCatalogModalKind] = useState<
    null | 'iabType' | 'schoolSubject' | 'externalType'
  >(null);
  const [savingCatalog, setSavingCatalog] = useState(false);

  const [iabList, setIabList] = useState<TeachingIabEntry[]>([]);
  const [schoolList, setSchoolList] = useState<TeachingSchoolEntry[]>([]);
  const [externalList, setExternalList] = useState<TeachingExternalEntry[]>([]);
  const [recordUpdatedAt, setRecordUpdatedAt] = useState<unknown>(null);

  // Modal A: Di IAB
  const [iabModalOpen, setIabModalOpen] = useState(false);
  const [editingIabId, setEditingIabId] = useState<string | null>(null);
  const [iabModule, setIabModule] = useState('');
  const [iabType, setIabType] = useState<string>(IAB_TEACHING_TYPES[0]);
  const [iabYears, setIabYears] = useState<string>('1');

  // Modal B: Di Sekolah
  const [schoolModalOpen, setSchoolModalOpen] = useState(false);
  const [editingSchoolId, setEditingSchoolId] = useState<string | null>(null);
  const [schoolSubject, setSchoolSubject] = useState('');
  const [schoolYears, setSchoolYears] = useState<string>('1');

  // Modal C: Selain Di IAB & Sekolah
  const [extModalOpen, setExtModalOpen] = useState(false);
  const [editingExtId, setEditingExtId] = useState<string | null>(null);
  const [extInstitution, setExtInstitution] = useState('');
  const [extModule, setExtModule] = useState('');
  const [extType, setExtType] = useState<string>(EXTERNAL_TEACHING_TYPES[0]);
  const [extYears, setExtYears] = useState<string>('1');

  const [showAllIab, setShowAllIab] = useState(false);
  const [showAllSchool, setShowAllSchool] = useState(false);
  const [showAllExt, setShowAllExt] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [viewingDetail, setViewingDetail] = useState<{
    title: string;
    fields: DetailFieldItem[];
    onEdit?: () => void;
  } | null>(null);

  // Confirm delete
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: () => Promise<void> | void;
  }>({
    open: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  useEffect(() => {
    if (propSysSettings) {
      setSysSettings(propSysSettings);
    } else {
      getSystemSettings()
        .then(setSysSettings)
        .catch(() => null);
    }
  }, [propSysSettings]);

  const iabTypeOptions = useMemo(
    () =>
      sysSettings?.iabTeachingTypeCategories?.length
        ? sysSettings.iabTeachingTypeCategories
        : IAB_TEACHING_TYPES,
    [sysSettings?.iabTeachingTypeCategories]
  );

  const schoolSubjectOptions = useMemo(
    () =>
      sysSettings?.schoolSubjectCategories?.length
        ? sysSettings.schoolSubjectCategories
        : DEFAULT_SCHOOL_SUBJECTS,
    [sysSettings?.schoolSubjectCategories]
  );

  const externalTypeOptions = useMemo(
    () =>
      sysSettings?.externalTeachingTypeCategories?.length
        ? sysSettings.externalTeachingTypeCategories
        : EXTERNAL_TEACHING_TYPES,
    [sysSettings?.externalTeachingTypeCategories]
  );

  useEffect(() => {
    if (!selectedStaffId && userAccount.staffId) {
      setSelectedStaffId(userAccount.staffId);
    }
  }, [userAccount.staffId, selectedStaffId]);

  const [adminEditMode, setAdminEditMode] = useState(false);

  useEffect(() => {
    setAdminEditMode(false);
  }, [selectedStaffId]);

  const activeProfile = profiles.find((p) => p.staffId === selectedStaffId);
  const isOwnRecord = selectedStaffId === userAccount.staffId;
  const canEdit = isOwnRecord || (userAccount.isAdmin && adminEditMode);

  const loadTeachingRecords = async (staffIdToLoad: string) => {
    if (!staffIdToLoad) return;
    setLoading(true);
    try {
      const rec = await getTeachingExperience(staffIdToLoad);
      setIabList(rec?.iabTeachingList || []);
      setSchoolList(rec?.schoolTeachingList || []);
      setExternalList(rec?.externalTeachingList || []);
      setRecordUpdatedAt(rec?.updatedAt || rec?.createdAt || null);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal memuatkan rekod pengalaman mengajar.';
      showToast('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStaffId) {
      loadTeachingRecords(selectedStaffId);
    }
  }, [selectedStaffId]);

  const parseYears = (raw: string): number => {
    const num = Number(raw);
    if (!Number.isFinite(num)) return 0;
    return Math.max(0, Math.min(60, Math.round(num * 10) / 10));
  };

  const persistLists = async (next: {
    iabTeachingList: TeachingIabEntry[];
    schoolTeachingList: TeachingSchoolEntry[];
    externalTeachingList: TeachingExternalEntry[];
  }) => {
    if (!selectedStaffId) return;
    const saved = await saveTeachingExperience({
      staffId: selectedStaffId,
      uid: isOwnRecord ? userAccount.uid : activeProfile?.uid || '',
      centerId: activeProfile?.centerId || userAccount.centerId || '',
      departmentId: activeProfile?.departmentId || userAccount.departmentId || '',
      iabTeachingList: next.iabTeachingList,
      schoolTeachingList: next.schoolTeachingList,
      externalTeachingList: next.externalTeachingList,
    });
    setIabList(saved.iabTeachingList);
    setSchoolList(saved.schoolTeachingList);
    setExternalList(saved.externalTeachingList);
    setRecordUpdatedAt((prev: unknown) => saved.updatedAt || saved.createdAt || prev || new Date().toISOString());
  };

  // =========================================================
  // BAHAGIAN A: PENGALAMAN MENGAJAR DI IAB
  // =========================================================
  const openAddIab = () => {
    setEditingIabId(null);
    setIabModule('');
    setIabType('');
    setIabYears('1');
    setIabModalOpen(true);
  };

  const openEditIab = (entry: TeachingIabEntry) => {
    setEditingIabId(entry.id);
    setIabModule(entry.moduleOrField);
    setIabType(entry.teachingType || iabTypeOptions[0] || IAB_TEACHING_TYPES[0]);
    setIabYears(String(entry.years ?? 0));
    setIabModalOpen(true);
  };

  const handleSaveIab = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!iabModule.trim() || !iabType.trim()) {
      showToast('error', 'Sila lengkapkan Bidang/Modul dan Jenis Pengajaran.');
      return;
    }
    setSaving(true);
    try {
      const nextEntry: TeachingIabEntry = {
        id: editingIabId || makeRecordId('TIAB'),
        moduleOrField: iabModule.trim(),
        teachingType: iabType,
        years: parseYears(iabYears),
        updatedAt: new Date().toISOString(),
      };
      const nextIab = editingIabId
        ? iabList.map((i) => (i.id === editingIabId ? nextEntry : i))
        : [...iabList, nextEntry];

      await persistLists({
        iabTeachingList: nextIab,
        schoolTeachingList: schoolList,
        externalTeachingList: externalList,
      });
      setIabModalOpen(false);
      showToast('success', 'Pengalaman mengajar di IAB berjaya disimpan.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menyimpan rekod.';
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  // =========================================================
  // BAHAGIAN B: PENGALAMAN MENGAJAR DI SEKOLAH
  // =========================================================
  const openAddSchool = () => {
    setEditingSchoolId(null);
    setSchoolSubject('');
    setSchoolYears('1');
    setSchoolModalOpen(true);
  };

  const openEditSchool = (entry: TeachingSchoolEntry) => {
    setEditingSchoolId(entry.id);
    setSchoolSubject(entry.subject);
    setSchoolYears(String(entry.years ?? 0));
    setSchoolModalOpen(true);
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schoolSubject.trim()) return;
    setSaving(true);
    try {
      const nextEntry: TeachingSchoolEntry = {
        id: editingSchoolId || makeRecordId('TSCH'),
        subject: schoolSubject.trim(),
        years: parseYears(schoolYears),
        updatedAt: new Date().toISOString(),
      };
      const nextSchool = editingSchoolId
        ? schoolList.map((i) => (i.id === editingSchoolId ? nextEntry : i))
        : [...schoolList, nextEntry];

      await persistLists({
        iabTeachingList: iabList,
        schoolTeachingList: nextSchool,
        externalTeachingList: externalList,
      });
      setSchoolModalOpen(false);
      showToast('success', 'Pengalaman mengajar di sekolah berjaya disimpan.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menyimpan rekod.';
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  // =========================================================
  // BAHAGIAN C: PENGALAMAN MENGAJAR SELAIN DI IAB & SEKOLAH
  // =========================================================
  const openAddExternal = () => {
    setEditingExtId(null);
    setExtInstitution('');
    setExtModule('');
    setExtType('');
    setExtYears('1');
    setExtModalOpen(true);
  };

  const openEditExternal = (entry: TeachingExternalEntry) => {
    setEditingExtId(entry.id);
    setExtInstitution(entry.institution);
    setExtModule(entry.moduleOrField);
    setExtType(entry.teachingType || externalTypeOptions[0] || EXTERNAL_TEACHING_TYPES[0]);
    setExtYears(String(entry.years ?? 0));
    setExtModalOpen(true);
  };

  const handleSaveExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extInstitution.trim() || !extModule.trim() || !extType.trim()) {
      showToast('error', 'Sila lengkapkan Institusi, Bidang/Modul dan Jenis Pengajaran.');
      return;
    }
    setSaving(true);
    try {
      const nextEntry: TeachingExternalEntry = {
        id: editingExtId || makeRecordId('TEXT'),
        institution: extInstitution.trim(),
        moduleOrField: extModule.trim(),
        teachingType: extType,
        years: parseYears(extYears),
        updatedAt: new Date().toISOString(),
      };
      const nextExternal = editingExtId
        ? externalList.map((i) => (i.id === editingExtId ? nextEntry : i))
        : [...externalList, nextEntry];

      await persistLists({
        iabTeachingList: iabList,
        schoolTeachingList: schoolList,
        externalTeachingList: nextExternal,
      });
      setExtModalOpen(false);
      showToast('success', 'Pengalaman mengajar selain di IAB & sekolah berjaya disimpan.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menyimpan rekod.';
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  const requestDelete = (
    section: 'iab' | 'school' | 'external',
    id: string,
    label: string
  ) => {
    setConfirmState({
      open: true,
      title: 'Padam Pengalaman Mengajar',
      message: `Adakah anda pasti mahu memadam rekod "${label}"?`,
      onConfirm: async () => {
        setSaving(true);
        try {
          await persistLists({
            iabTeachingList:
              section === 'iab' ? iabList.filter((i) => i.id !== id) : iabList,
            schoolTeachingList:
              section === 'school' ? schoolList.filter((i) => i.id !== id) : schoolList,
            externalTeachingList:
              section === 'external' ? externalList.filter((i) => i.id !== id) : externalList,
          });
          showToast('success', 'Rekod pengalaman mengajar berjaya dipadamkan.');
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Gagal memadam rekod.';
          showToast('error', message);
        } finally {
          setSaving(false);
        }
      },
    });
  };

  const handleSaveCatalogModal = async (updatedByKey: Record<string, string[]>) => {
    if (!userAccount.isAdmin || !catalogModalKind) return;
    setSavingCatalog(true);
    try {
      if (catalogModalKind === 'iabType') {
        await saveSystemSettings({
          iabTeachingTypeCategories: updatedByKey.iabType || [],
        });
      } else if (catalogModalKind === 'schoolSubject') {
        await saveSystemSettings({
          schoolSubjectCategories: updatedByKey.schoolSubject || [],
        });
      } else if (catalogModalKind === 'externalType') {
        await saveSystemSettings({
          externalTeachingTypeCategories: updatedByKey.externalType || [],
        });
      }
      const latest = await getSystemSettings().catch(() => null);
      if (latest) setSysSettings(latest);
      await onSystemSettingsUpdated?.();
      showToast('success', 'Senarai pilihan berjaya dikemas kini.');
      setCatalogModalKind(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menyimpan senarai pilihan.';
      showToast('error', message);
    } finally {
      setSavingCatalog(false);
    }
  };

  const catalogModalConfig = useMemo((): {
    title: string;
    description: string;
    tabs: CatalogTabConfig[];
  } => {
    if (catalogModalKind === 'iabType') {
      return {
        title: 'Urus Jenis Pengajaran di IAB (Admin)',
        description: 'Tambah, sunting atau padam pilihan Jenis Pengajaran bagi Bahagian A.',
        tabs: [
          {
            key: 'iabType',
            label: 'Jenis Pengajaran IAB',
            placeholder: 'Contoh: Kolokium / Simposium',
            items: iabTypeOptions,
          },
        ],
      };
    }
    if (catalogModalKind === 'schoolSubject') {
      return {
        title: 'Urus Senarai Mata Pelajaran Sekolah (Admin)',
        description: 'Tambah, sunting atau padam pilihan Mata Pelajaran bagi Bahagian B.',
        tabs: [
          {
            key: 'schoolSubject',
            label: 'Mata Pelajaran',
            placeholder: 'Contoh: Kesusasteraan Melayu',
            items: schoolSubjectOptions,
          },
        ],
      };
    }
    return {
      title: 'Urus Jenis Pengajaran Luar (Admin)',
      description: 'Tambah, sunting atau padam pilihan Jenis Pengajaran bagi Bahagian C.',
      tabs: [
        {
          key: 'externalType',
          label: 'Jenis Pengajaran Luar',
          placeholder: 'Contoh: Pensyarah Jemputan / Mentor',
          items: externalTypeOptions,
        },
      ],
    };
  }, [catalogModalKind, iabTypeOptions, schoolSubjectOptions, externalTypeOptions]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <Briefcase className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">Pengalaman Mengajar</h1>
              <p className="text-xs text-slate-500 mt-1">
                Rekod pengalaman pengajaran di Institut Aminuddin Baki (IAB), sekolah serta institusi atau organisasi luar.
              </p>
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
          recordsLabel="Rekod Pengalaman Mengajar"
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' ? (
        <TeachingExperienceAnalyticsView
          userAccount={userAccount}
          profiles={profiles}
          organizations={organizations}
          departments={departments}
          onSelectStaff={(sid) => {
            setSelectedStaffId(sid);
            setActiveTab('records');
          }}
        />
      ) : loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
          <p className="text-xs text-slate-500">Memuatkan rekod pengalaman mengajar...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* BAHAGIAN A: PENGALAMAN MENGAJAR DI IAB */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <BookOpen className="w-5 h-5 text-[#C69738] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    BAHAGIAN A: PENGALAMAN MENGAJAR DI IAB
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Senarai bidang atau modul, jenis pengajaran dan tempoh pengalaman di IAB.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userAccount.isAdmin && canEdit && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('iabType')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5" /> Edit Jenis Pengajaran (Admin)
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddIab}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                )}
              </div>
            </div>

            {iabList.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                Tiada pengalaman mengajar di IAB direkodkan.
              </div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {(showAllIab ? iabList : iabList.slice(0, KEMASKINI_INITIAL_ROWS)).map(
                    (item, idx) => {
                      const isExpanded = Boolean(expandedRowIds[item.id]);
                      const kemaskiniLabel =
                        formatKemaskiniTimestamp(item.updatedAt || recordUpdatedAt) || '-';
                      return (
                        <div key={item.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-semibold text-slate-600">{item.teachingType}</span>
                              <span className="ml-2 font-mono-tabular text-slate-700">
                                ({item.years} tahun)
                              </span>
                            </div>
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() =>
                                setViewingDetail({
                                  title: 'Pengalaman Mengajar di IAB',
                                  onEdit: canEdit ? () => openEditIab(item) : undefined,
                                  fields: [
                                    { label: 'Bidang / Modul', value: item.moduleOrField, fullWidth: true },
                                    { label: 'Jenis Pengajaran', value: item.teachingType },
                                    { label: 'Tahun Pengalaman', value: `${item.years} tahun` },
                                    { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                  ],
                                })
                              }
                              onEdit={() => openEditIab(item)}
                              onDelete={() => requestDelete('iab', item.id, item.moduleOrField)}
                            />
                          </div>
                          <KemaskiniExpandableText
                            text={item.moduleOrField}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                            }
                            maxChars={70}
                            className="font-semibold text-[#0B1F3B]"
                          />
                          <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                            Kemaskini: {kemaskiniLabel}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>

                <div className="hidden lg:block">
                  <table className="w-full table-fixed text-left border-collapse text-xs">
                    <colgroup>
                      <col className="w-[6%]" />
                      <col className="w-[36%]" />
                      <col className="w-[20%]" />
                      <col className="w-[14%]" />
                      <col className="w-[14%]" />
                      <col className="w-[10%]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                        <th className="py-2.5 px-3">Bil.</th>
                        <th className="py-2.5 px-3">Bidang/Modul</th>
                        <th className="py-2.5 px-3">Jenis Pengajaran</th>
                        <th className="py-2.5 px-3">Tahun Pengalaman</th>
                        <th className="py-2.5 px-3">Kemaskini</th>
                        <th className="py-2.5 px-3 text-right">Tindakan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(showAllIab ? iabList : iabList.slice(0, KEMASKINI_INITIAL_ROWS)).map(
                        (item, idx) => {
                          const isExpanded = Boolean(expandedRowIds[item.id]);
                          const kemaskiniLabel =
                            formatKemaskiniTimestamp(item.updatedAt || recordUpdatedAt) || '-';
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-3 font-mono-tabular text-slate-500 align-top">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                <KemaskiniExpandableText
                                  text={item.moduleOrField}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={70}
                                  className="font-semibold text-[#0B1F3B]"
                                />
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 align-top break-words">
                                {item.teachingType}
                              </td>
                              <td className="py-2.5 px-3 font-mono-tabular text-slate-700 align-top">
                                {item.years} tahun
                              </td>
                              <td className="py-2.5 px-3 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                {kemaskiniLabel}
                              </td>
                              <td className="py-2.5 px-3 text-right align-top">
                                <KemaskiniIconActions
                                  canEdit={canEdit}
                                  onView={() =>
                                    setViewingDetail({
                                      title: 'Pengalaman Mengajar di IAB',
                                      onEdit: canEdit ? () => openEditIab(item) : undefined,
                                      fields: [
                                        { label: 'Bidang / Modul', value: item.moduleOrField, fullWidth: true },
                                        { label: 'Jenis Pengajaran', value: item.teachingType },
                                        { label: 'Tahun Pengalaman', value: `${item.years} tahun` },
                                        { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                      ],
                                    })
                                  }
                                  onEdit={() => openEditIab(item)}
                                  onDelete={() => requestDelete('iab', item.id, item.moduleOrField)}
                                />
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>

                <KemaskiniPaginationFooter
                  totalCount={iabList.length}
                  showAll={showAllIab}
                  onToggleShowAll={() => setShowAllIab((prev) => !prev)}
                  noun="rekod IAB"
                />
              </>
            )}
          </section>

          {/* BAHAGIAN B: PENGALAMAN MENGAJAR DI SEKOLAH */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <School className="w-5 h-5 text-[#C69738] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    BAHAGIAN B: PENGALAMAN MENGAJAR DI SEKOLAH
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekod mata pelajaran yang pernah diajar semasa berkhidmat di sekolah.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userAccount.isAdmin && canEdit && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('schoolSubject')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5" /> Edit Mata Pelajaran (Admin)
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddSchool}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                )}
              </div>
            </div>

            {schoolList.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                Tiada pengalaman mengajar di sekolah direkodkan.
              </div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {(showAllSchool ? schoolList : schoolList.slice(0, KEMASKINI_INITIAL_ROWS)).map(
                    (item, idx) => {
                      const isExpanded = Boolean(expandedRowIds[item.id]);
                      const kemaskiniLabel =
                        formatKemaskiniTimestamp(item.updatedAt || recordUpdatedAt) || '-';
                      return (
                        <div key={item.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-mono-tabular text-slate-700">
                                {item.years} tahun pengalaman
                              </span>
                            </div>
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() =>
                                setViewingDetail({
                                  title: 'Pengalaman Mengajar di Sekolah',
                                  onEdit: canEdit ? () => openEditSchool(item) : undefined,
                                  fields: [
                                    { label: 'Mata Pelajaran', value: item.subject, fullWidth: true },
                                    { label: 'Tahun Pengalaman', value: `${item.years} tahun` },
                                    { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                  ],
                                })
                              }
                              onEdit={() => openEditSchool(item)}
                              onDelete={() => requestDelete('school', item.id, item.subject)}
                            />
                          </div>
                          <KemaskiniExpandableText
                            text={item.subject}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                            }
                            maxChars={70}
                            className="font-semibold text-[#0B1F3B]"
                          />
                          <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                            Kemaskini: {kemaskiniLabel}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>

                <div className="hidden lg:block">
                  <table className="w-full table-fixed text-left border-collapse text-xs">
                    <colgroup>
                      <col className="w-[6%]" />
                      <col className="w-[52%]" />
                      <col className="w-[16%]" />
                      <col className="w-[16%]" />
                      <col className="w-[10%]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                        <th className="py-2.5 px-3">Bil.</th>
                        <th className="py-2.5 px-3">Mata Pelajaran</th>
                        <th className="py-2.5 px-3">Tahun Pengalaman</th>
                        <th className="py-2.5 px-3">Kemaskini</th>
                        <th className="py-2.5 px-3 text-right">Tindakan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(showAllSchool ? schoolList : schoolList.slice(0, KEMASKINI_INITIAL_ROWS)).map(
                        (item, idx) => {
                          const isExpanded = Boolean(expandedRowIds[item.id]);
                          const kemaskiniLabel =
                            formatKemaskiniTimestamp(item.updatedAt || recordUpdatedAt) || '-';
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-3 font-mono-tabular text-slate-500 align-top">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                <KemaskiniExpandableText
                                  text={item.subject}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={80}
                                  className="font-semibold text-[#0B1F3B]"
                                />
                              </td>
                              <td className="py-2.5 px-3 font-mono-tabular text-slate-700 align-top">
                                {item.years} tahun
                              </td>
                              <td className="py-2.5 px-3 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                {kemaskiniLabel}
                              </td>
                              <td className="py-2.5 px-3 text-right align-top">
                                <KemaskiniIconActions
                                  canEdit={canEdit}
                                  onView={() =>
                                    setViewingDetail({
                                      title: 'Pengalaman Mengajar di Sekolah',
                                      onEdit: canEdit ? () => openEditSchool(item) : undefined,
                                      fields: [
                                        { label: 'Mata Pelajaran', value: item.subject, fullWidth: true },
                                        { label: 'Tahun Pengalaman', value: `${item.years} tahun` },
                                        { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                      ],
                                    })
                                  }
                                  onEdit={() => openEditSchool(item)}
                                  onDelete={() => requestDelete('school', item.id, item.subject)}
                                />
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>

                <KemaskiniPaginationFooter
                  totalCount={schoolList.length}
                  showAll={showAllSchool}
                  onToggleShowAll={() => setShowAllSchool((prev) => !prev)}
                  noun="rekod sekolah"
                />
              </>
            )}
          </section>

          {/* BAHAGIAN C: PENGALAMAN MENGAJAR SELAIN DI IAB & SEKOLAH */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Building2 className="w-5 h-5 text-[#C69738] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    BAHAGIAN C: PENGALAMAN MENGAJAR SELAIN DI IAB &amp; SEKOLAH
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekod pengalaman mengajar di institusi, universiti, kolej, pusat latihan atau organisasi luar.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userAccount.isAdmin && canEdit && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('externalType')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5" /> Edit Jenis Pengajaran (Admin)
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddExternal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah
                  </button>
                )}
              </div>
            </div>

            {externalList.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                Tiada pengalaman mengajar selain di IAB &amp; sekolah direkodkan.
              </div>
            ) : (
              <>
                <div className="lg:hidden divide-y divide-slate-200">
                  {(showAllExt ? externalList : externalList.slice(0, KEMASKINI_INITIAL_ROWS)).map(
                    (item, idx) => {
                      const isExpanded = Boolean(expandedRowIds[item.id]);
                      const kemaskiniLabel =
                        formatKemaskiniTimestamp(item.updatedAt || recordUpdatedAt) || '-';
                      return (
                        <div key={item.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-semibold text-slate-700">{item.teachingType}</span>
                              <span className="ml-2 font-mono-tabular text-slate-600">
                                ({item.years} tahun)
                              </span>
                            </div>
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() =>
                                setViewingDetail({
                                  title: 'Pengalaman Mengajar Selain Di IAB & Sekolah',
                                  onEdit: canEdit ? () => openEditExternal(item) : undefined,
                                  fields: [
                                    { label: 'Institusi / Organisasi', value: item.institution, fullWidth: true },
                                    { label: 'Bidang / Modul', value: item.moduleOrField, fullWidth: true },
                                    { label: 'Jenis Pengajaran', value: item.teachingType },
                                    { label: 'Tahun Pengalaman', value: `${item.years} tahun` },
                                    { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                  ],
                                })
                              }
                              onEdit={() => openEditExternal(item)}
                              onDelete={() =>
                                requestDelete(
                                  'external',
                                  item.id,
                                  `${item.institution} — ${item.moduleOrField}`
                                )
                              }
                            />
                          </div>
                          <KemaskiniExpandableText
                            text={item.institution}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                            }
                            maxChars={70}
                            className="font-semibold text-[#0B1F3B]"
                          />
                          <KemaskiniExpandableText
                            text={item.moduleOrField}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                            }
                            maxChars={70}
                            className="text-slate-700"
                          />
                          <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                            Kemaskini: {kemaskiniLabel}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>

                <div className="hidden lg:block">
                  <table className="w-full table-fixed text-left border-collapse text-xs">
                    <colgroup>
                      <col className="w-[5%]" />
                      <col className="w-[24%]" />
                      <col className="w-[23%]" />
                      <col className="w-[15%]" />
                      <col className="w-[11%]" />
                      <col className="w-[12%]" />
                      <col className="w-[10%]" />
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                        <th className="py-2.5 px-2.5">Bil.</th>
                        <th className="py-2.5 px-2.5">Institusi / Organisasi</th>
                        <th className="py-2.5 px-2.5">Bidang/Modul</th>
                        <th className="py-2.5 px-2.5">Jenis Pengajaran</th>
                        <th className="py-2.5 px-2.5">Tahun</th>
                        <th className="py-2.5 px-2.5">Kemaskini</th>
                        <th className="py-2.5 px-2.5 text-right">Tindakan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {(showAllExt ? externalList : externalList.slice(0, KEMASKINI_INITIAL_ROWS)).map(
                        (item, idx) => {
                          const isExpanded = Boolean(expandedRowIds[item.id]);
                          const kemaskiniLabel =
                            formatKemaskiniTimestamp(item.updatedAt || recordUpdatedAt) || '-';
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-2.5 font-mono-tabular text-slate-500 align-top">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-2.5 align-top">
                                <KemaskiniExpandableText
                                  text={item.institution}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={60}
                                  className="font-semibold text-[#0B1F3B]"
                                />
                              </td>
                              <td className="py-2.5 px-2.5 align-top">
                                <KemaskiniExpandableText
                                  text={item.moduleOrField}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={60}
                                  className="text-slate-800"
                                />
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-700 align-top break-words">
                                {item.teachingType}
                              </td>
                              <td className="py-2.5 px-2.5 font-mono-tabular text-slate-700 align-top">
                                {item.years} tahun
                              </td>
                              <td className="py-2.5 px-2.5 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                {kemaskiniLabel}
                              </td>
                              <td className="py-2.5 px-2.5 text-right align-top">
                                <KemaskiniIconActions
                                  canEdit={canEdit}
                                  onView={() =>
                                    setViewingDetail({
                                      title: 'Pengalaman Mengajar Selain Di IAB & Sekolah',
                                      onEdit: canEdit ? () => openEditExternal(item) : undefined,
                                      fields: [
                                        { label: 'Institusi / Organisasi', value: item.institution, fullWidth: true },
                                        { label: 'Bidang / Modul', value: item.moduleOrField, fullWidth: true },
                                        { label: 'Jenis Pengajaran', value: item.teachingType },
                                        { label: 'Tahun Pengalaman', value: `${item.years} tahun` },
                                        { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                      ],
                                    })
                                  }
                                  onEdit={() => openEditExternal(item)}
                                  onDelete={() =>
                                    requestDelete(
                                      'external',
                                      item.id,
                                      `${item.institution} — ${item.moduleOrField}`
                                    )
                                  }
                                />
                              </td>
                            </tr>
                          );
                        }
                      )}
                    </tbody>
                  </table>
                </div>

                <KemaskiniPaginationFooter
                  totalCount={externalList.length}
                  showAll={showAllExt}
                  onToggleShowAll={() => setShowAllExt((prev) => !prev)}
                  noun="rekod luar"
                />
              </>
            )}
          </section>
        </div>
      )}

      <KemaskiniRecordDetailModal
        open={Boolean(viewingDetail)}
        title={viewingDetail?.title || ''}
        subtitle={activeProfile?.fullName || undefined}
        fields={viewingDetail?.fields || []}
        onClose={() => setViewingDetail(null)}
        onEdit={viewingDetail?.onEdit}
      />

      {/* MODAL BAHAGIAN A: DI IAB */}
      {iabModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                {editingIabId
                  ? 'Edit Pengalaman Mengajar di IAB'
                  : 'Tambah Pengalaman Mengajar di IAB'}
              </h3>
              <button
                type="button"
                onClick={() => setIabModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveIab} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bidang/Modul *</label>
                <input
                  type="text"
                  required
                  value={iabModule}
                  onChange={(e) => setIabModule(e.target.value)}
                  placeholder="Contoh: Kepimpinan Instruksional / Modul AI"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jenis Pengajaran *
                </label>
                <select
                  required
                  value={iabType}
                  onChange={(e) => setIabType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">--Pilih Jenis Pengajaran--</option>
                  {iabType && !iabTypeOptions.includes(iabType) && (
                    <option value={iabType}>{iabType}</option>
                  )}
                  {iabTypeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tahun Pengalaman *
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  step="0.5"
                  required
                  value={iabYears}
                  onChange={(e) => setIabYears(e.target.value)}
                  placeholder="Tahun pengalaman mengajar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setIabModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-600 hover:text-slate-900"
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
        </div>
      )}

      {/* MODAL BAHAGIAN B: DI SEKOLAH */}
      {schoolModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                {editingSchoolId
                  ? 'Edit Pengalaman Mengajar di Sekolah'
                  : 'Tambah Pengalaman Mengajar di Sekolah'}
              </h3>
              <button
                type="button"
                onClick={() => setSchoolModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSchool} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Mata Pelajaran *
                </label>
                <select
                  required
                  value={schoolSubject}
                  onChange={(e) => setSchoolSubject(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Pilih Mata Pelajaran --</option>
                  {schoolSubject && !schoolSubjectOptions.includes(schoolSubject) && (
                    <option value={schoolSubject}>{schoolSubject}</option>
                  )}
                  {schoolSubjectOptions.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tahun Pengalaman *
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  step="0.5"
                  required
                  value={schoolYears}
                  onChange={(e) => setSchoolYears(e.target.value)}
                  placeholder="Tahun pengalaman mengajar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setSchoolModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-600 hover:text-slate-900"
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
        </div>
      )}

      {/* MODAL BAHAGIAN C: SELAIN DI IAB & SEKOLAH */}
      {extModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                {editingExtId
                  ? 'Edit Pengalaman Mengajar Selain Di IAB & Sekolah'
                  : 'Tambah Pengalaman Mengajar Selain Di IAB & Sekolah'}
              </h3>
              <button
                type="button"
                onClick={() => setExtModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
                aria-label="Tutup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveExternal} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Institusi / Organisasi *
                </label>
                <input
                  type="text"
                  required
                  value={extInstitution}
                  onChange={(e) => setExtInstitution(e.target.value)}
                  placeholder="Nama institusi, universiti, kolej, pusat latihan atau organisasi"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bidang/Modul *</label>
                <input
                  type="text"
                  required
                  value={extModule}
                  onChange={(e) => setExtModule(e.target.value)}
                  placeholder="Contoh: Pengurusan Organisasi & Data"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jenis Pengajaran *
                </label>
                <select
                  required
                  value={extType}
                  onChange={(e) => setExtType(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">--Pilih Jenis Pengajaran--</option>
                  {extType && !externalTypeOptions.includes(extType) && (
                    <option value={extType}>{extType}</option>
                  )}
                  {externalTypeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Tahun Pengalaman *
                </label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  step="0.5"
                  required
                  value={extYears}
                  onChange={(e) => setExtYears(e.target.value)}
                  placeholder="Tahun pengalaman mengajar"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setExtModalOpen(false)}
                  className="px-4 py-2 text-xs text-slate-600 hover:text-slate-900"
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
        </div>
      )}

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.message}
        confirmLabel="Padam"
        variant="danger"
        onCancel={() => setConfirmState((s) => ({ ...s, open: false }))}
        onConfirm={async () => {
          const fn = confirmState.onConfirm;
          setConfirmState((s) => ({ ...s, open: false }));
          await fn();
        }}
      />

      {userAccount.isAdmin && (
        <AdminCatalogModal
          open={Boolean(catalogModalKind)}
          title={catalogModalConfig.title}
          description={catalogModalConfig.description}
          tabs={catalogModalConfig.tabs}
          saving={savingCatalog}
          onClose={() => setCatalogModalKind(null)}
          onSave={handleSaveCatalogModal}
        />
      )}
    </div>
  );
};
