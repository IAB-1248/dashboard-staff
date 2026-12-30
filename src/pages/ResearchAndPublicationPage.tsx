import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BookOpen,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  FlaskConical,
  Loader2,
  Plus,
  Save,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AdminCatalogModal } from '../components/AdminCatalogModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  KEMASKINI_INITIAL_ROWS,
  KemaskiniExpandableText,
  KemaskiniIconActions,
  KemaskiniPaginationFooter,
  KemaskiniRecordDetailModal,
  toggleRowExpansion,
} from '../components/KemaskiniTableControls';
import { AnalyticsTabBar } from '../components/ModuleAnalyticsPrimitives';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import { ResearchPublicationAnalyticsView } from '../components/analytics/FunctionsAnalytics';
import {
  DEFAULT_PUBLICATION_YEARS,
  FUNCTION_LEVEL_OPTIONS,
  RESEARCH_PUBLICATION_TYPES,
  WRITING_PUBLICATION_TYPES,
  buildSafeDriveFilePrefix,
  formatBytes,
  formatKemaskiniTimestamp,
  hasValidAchievement,
  sortPublicationsDefault,
} from '../lib/constants';
import {
  deleteDriveFileApi,
  fetchDriveFileBlob,
  getDriveStatus,
  uploadFileToDriveApi,
  type DriveStatusResponse,
} from '../services/apiClient';
import {
  addOrUpdatePublication,
  deletePublication,
  getStaffProfileBundle,
  getSystemSettings,
  makeRecordId,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  Department,
  OrganizationCenter,
  Publication,
  PublicationType,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../types/iab';

const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

function formatSafeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function getEmbeddablePreviewUrl(rawUrl: string): {
  mode: 'image' | 'iframe';
  src: string;
} {
  const clean = formatSafeExternalUrl(rawUrl);
  if (/\.(png|jpe?g|gif|webp|bmp|svg)(\?.*)?$/i.test(clean)) {
    return { mode: 'image', src: clean };
  }
  const driveFileMatch = /drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i.exec(clean);
  if (driveFileMatch) {
    return {
      mode: 'iframe',
      src: `https://drive.google.com/file/d/${driveFileMatch[1]}/preview`,
    };
  }
  const driveOpenMatch = /drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/i.exec(clean);
  if (driveOpenMatch) {
    return {
      mode: 'iframe',
      src: `https://drive.google.com/file/d/${driveOpenMatch[1]}/preview`,
    };
  }
  return { mode: 'iframe', src: clean };
}

function formatPublicationAchievement(raw?: string): string {
  if (!raw || !hasValidAchievement(raw)) return 'Penyertaan';
  return raw.trim();
}

interface ResearchAndPublicationPageProps {
  mode: 'penyelidikan' | 'penerbitan';
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  sysSettings: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

export const ResearchAndPublicationPage: React.FC<ResearchAndPublicationPageProps> = ({
  mode,
  userAccount,
  profiles,
  organizations = [],
  departments = [],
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
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(initialSettings);

  const [targetProfile, setTargetProfile] = useState<StaffProfile | null>(null);
  const [publications, setPublications] = useState<Publication[]>([]);

  const allowedTypes = useMemo(() => {
    if (mode === 'penyelidikan') {
      return sysSettings?.researchCategoryCategories?.length
        ? sysSettings.researchCategoryCategories
        : [...RESEARCH_PUBLICATION_TYPES];
    }
    return sysSettings?.writingCategoryCategories?.length
      ? sysSettings.writingCategoryCategories
      : [...WRITING_PUBLICATION_TYPES];
  }, [mode, sysSettings?.researchCategoryCategories, sysSettings?.writingCategoryCategories]);

  const allowedLevels = useMemo(() => {
    if (mode === 'penyelidikan') {
      return sysSettings?.researchLevelCategories?.length
        ? sysSettings.researchLevelCategories
        : [...FUNCTION_LEVEL_OPTIONS];
    }
    return sysSettings?.writingLevelCategories?.length
      ? sysSettings.writingLevelCategories
      : [...FUNCTION_LEVEL_OPTIONS];
  }, [mode, sysSettings?.researchLevelCategories, sysSettings?.writingLevelCategories]);

  const [pubSort, setPubSort] = useState<{
    key: 'default' | 'type' | 'level' | 'title' | 'year' | 'achievement';
    dir: 'asc' | 'desc';
  }>({ key: 'default', dir: 'asc' });

  // Add/Edit Modal
  const [showPubForm, setShowPubForm] = useState(false);
  const [editingPubId, setEditingPubId] = useState<string | null>(null);
  const [pType, setPType] = useState<PublicationType>('');
  const [pLevel, setPLevel] = useState<string>('');
  const [pTitle, setPTitle] = useState('');
  const [pVenue, setPVenue] = useState('');
  const [pYear, setPYear] = useState('');
  const [pAchievement, setPAchievement] = useState('Penyertaan');
  const [pUrl, setPUrl] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pubFile, setPubFile] = useState<File | null>(null);
  const [existingDriveId, setExistingDriveId] = useState('');
  const [existingFileName, setExistingFileName] = useState('');
  const [existingMimeType, setExistingMimeType] = useState('');
  const [existingFileSize, setExistingFileSize] = useState(0);
  const [driveStatus, setDriveStatus] = useState<DriveStatusResponse | null>(null);
  const [savingPub, setSavingPub] = useState(false);
  const [deletingPub, setDeletingPub] = useState<Publication | null>(null);
  const [viewingPub, setViewingPub] = useState<Publication | null>(null);
  const [showAllPubs, setShowAllPubs] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    kind: 'blob' | 'url';
    title: string;
    blobUrl?: string;
    mimeType?: string;
    fileName?: string;
    externalUrl?: string;
  } | null>(null);

  // Admin Catalog Modal
  const [adminCatalogOpen, setAdminCatalogOpen] = useState(false);

  useEffect(() => {
    getDriveStatus().then(setDriveStatus).catch(() => setDriveStatus(null));
  }, []);

  useEffect(() => {
    return () => {
      if (previewModal?.blobUrl) {
        URL.revokeObjectURL(previewModal.blobUrl);
      }
    };
  }, [previewModal]);

  useEffect(() => {
    setSysSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    setPType('');
    setPLevel('');
    setPubSort({ key: 'default', dir: 'asc' });
    setActiveTab('records');
  }, [mode, allowedTypes, allowedLevels]);

  useEffect(() => {
    if (!selectedStaffId && userAccount.staffId) {
      setSelectedStaffId(userAccount.staffId);
    }
  }, [userAccount.staffId, selectedStaffId]);

  const [adminEditMode, setAdminEditMode] = useState(false);

  useEffect(() => {
    setAdminEditMode(false);
  }, [selectedStaffId, mode]);

  const activeProfile =
    profiles.find((p) => p.staffId === selectedStaffId) || targetProfile;
  const isOwnRecord = selectedStaffId === userAccount.staffId;
  const canEdit = isOwnRecord || (userAccount.isAdmin && adminEditMode);

  const currentYear = String(new Date().getFullYear());

  const pubYearOptions = useMemo(() => {
    if (sysSettings?.publicationYears?.length) {
      return sysSettings.publicationYears;
    }
    return DEFAULT_PUBLICATION_YEARS.includes(currentYear)
      ? DEFAULT_PUBLICATION_YEARS
      : [...DEFAULT_PUBLICATION_YEARS, currentYear];
  }, [sysSettings?.publicationYears, currentYear]);

  const filteredPublications = useMemo(() => {
    const allowedSet = new Set<PublicationType>(allowedTypes);
    return publications.filter((p) => allowedSet.has(p.type));
  }, [publications, allowedTypes]);

  const sortedPublications = useMemo(() => {
    const base = sortPublicationsDefault(filteredPublications);
    if (pubSort.key === 'default') return base;
    const factor = pubSort.dir === 'asc' ? 1 : -1;
    return [...base].sort((a, b) => {
      if (pubSort.key === 'year') {
        const yrA = parseInt(String(a.year || '0'), 10) || 0;
        const yrB = parseInt(String(b.year || '0'), 10) || 0;
        return (yrA - yrB) * factor;
      }
      if (pubSort.key === 'achievement') {
        const aHas = hasValidAchievement(a.achievement) ? 1 : 0;
        const bHas = hasValidAchievement(b.achievement) ? 1 : 0;
        if (aHas !== bHas) return (aHas - bHas) * factor;
        return String(a.achievement || '').localeCompare(String(b.achievement || '')) * factor;
      }
      if (pubSort.key === 'type') {
        return a.type.localeCompare(b.type) * factor;
      }
      if (pubSort.key === 'level') {
        return String(a.level || '').localeCompare(String(b.level || '')) * factor;
      }
      return a.title.localeCompare(b.title) * factor;
    });
  }, [filteredPublications, pubSort]);

  const loadData = async (staffIdToLoad: string) => {
    if (!staffIdToLoad) return;
    setLoading(true);
    try {
      const bundle = await getStaffProfileBundle(staffIdToLoad, userAccount);
      setTargetProfile(bundle.profile);
      setPublications(bundle.publications);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal memuatkan rekod.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStaffId) {
      loadData(selectedStaffId);
    }
  }, [selectedStaffId]);

  const handlePubFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      showToast('error', 'Format fail tidak disokong. Sila muat naik fail PDF, JPG, atau PNG.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      showToast('error', 'Saiz fail melebihi had maksimum 15 MB.');
      return;
    }
    setPubFile(file);
  };

  const handlePreviewDriveFile = async (
    driveFileId: string,
    title: string,
    mimeType?: string,
    fileName?: string,
    loadingKey = 'drive'
  ) => {
    if (!driveFileId) return;
    setLoadingPreviewId(loadingKey);
    try {
      const res = await fetchDriveFileBlob(driveFileId);
      setPreviewModal({
        kind: 'blob',
        title: fileName || title,
        blobUrl: res.blobUrl,
        mimeType: res.mimeType || mimeType || 'application/pdf',
        fileName: fileName || res.fileName,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memaparkan fail bukti daripada Google Drive.';
      showToast('error', msg);
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handlePreviewLocalFile = (file: File) => {
    const blobUrl = URL.createObjectURL(file);
    setPreviewModal({
      kind: 'blob',
      title: file.name,
      blobUrl,
      mimeType: file.type || 'application/pdf',
      fileName: file.name,
    });
  };

  const handlePreviewExternalUrl = (rawUrl: string, title: string) => {
    const safeUrl = formatSafeExternalUrl(rawUrl);
    if (!safeUrl) {
      showToast('error', 'Pautan URL tidak sah untuk pratonton.');
      return;
    }
    setPreviewModal({
      kind: 'url',
      title: title || 'Bukti',
      externalUrl: safeUrl,
    });
  };

  const resetPubFormFields = () => {
    setEditingPubId(null);
    setPType('');
    setPLevel('');
    setPTitle('');
    setPVenue('');
    setPYear('');
    setPAchievement('Penyertaan');
    setPUrl('');
    setPDesc('');
    setPubFile(null);
    setExistingDriveId('');
    setExistingFileName('');
    setExistingMimeType('');
    setExistingFileSize(0);
  };

  const handleSavePublication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedStaffId) return;
    if (!pType.trim() || !pLevel.trim() || !pTitle.trim() || !pYear.trim()) {
      showToast('error', 'Sila lengkapkan Kategori, Peringkat, Tajuk dan Tahun.');
      return;
    }
    const rawUrlTrimmed = pUrl.trim();
    const safeUrl = rawUrlTrimmed ? formatSafeExternalUrl(rawUrlTrimmed) : '';
    if (rawUrlTrimmed && !safeUrl) {
      showToast('error', 'Format pautan URL bukti tidak sah (gunakan http:// atau https://).');
      return;
    }
    if (!safeUrl && !pubFile && !existingDriveId) {
      showToast(
        'error',
        'Sila muat naik dokumen bukti (PDF/JPG/PNG) atau masukkan pautan URL (salah satu wajib, kedua-duanya lebih baik).'
      );
      return;
    }

    setSavingPub(true);
    let newlyUploadedDriveId = '';
    try {
      const targetUid = activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || '';
      const existingPub = editingPubId ? publications.find((p) => p.id === editingPubId) : null;

      let nextDriveId = existingDriveId;
      let nextFileName = existingFileName;
      let nextMimeType = existingMimeType;
      let nextFileSize = existingFileSize;

      if (pubFile) {
        const staffNameForPrefix = activeProfile?.fullName || selectedStaffId;
        const prefix = buildSafeDriveFilePrefix(staffNameForPrefix, selectedStaffId);
        const tag = mode === 'penyelidikan' ? 'Penyelidikan' : 'Penerbitan';
        const uploaded = await uploadFileToDriveApi({
          file: pubFile,
          fileName: `${prefix}_${tag}_${pubFile.name}`,
          staffId: selectedStaffId,
          staffName: staffNameForPrefix,
          staffEmail: activeProfile?.officialEmail || userAccount.email,
          category: 'PUBLICATION',
        });
        newlyUploadedDriveId = uploaded.fileId;
        nextDriveId = uploaded.fileId;
        nextFileName = uploaded.fileName || pubFile.name;
        nextMimeType = uploaded.mimeType || pubFile.type;
        nextFileSize = uploaded.size || pubFile.size;
      }

      const oldDriveId = existingPub?.evidenceDriveFileId || '';
      await addOrUpdatePublication(
        {
          id: editingPubId || makeRecordId('PUB'),
          staffId: selectedStaffId,
          uid: targetUid,
          centerId: activeProfile?.centerId || userAccount.centerId || '',
          departmentId: activeProfile?.departmentId || userAccount.departmentId || '',
          type: pType,
          level: pLevel.trim(),
          title: pTitle.trim(),
          publisherOrVenue: pVenue.trim(),
          year: pYear.trim(),
          achievement: pAchievement.trim() || 'Penyertaan',
          url: safeUrl,
          evidenceDriveFileId: nextDriveId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
          description: pDesc.trim(),
          status: 'active',
        },
        !editingPubId,
        Boolean(existingPub && existingPub.uid === '' && targetUid)
      );

      if (oldDriveId && oldDriveId !== nextDriveId) {
        await deleteDriveFileApi(oldDriveId).catch(() => {});
      }

      showToast(
        'success',
        mode === 'penyelidikan'
          ? 'Rekod penyelidikan & inovasi berjaya disimpan.'
          : 'Rekod penerbitan berjaya disimpan.'
      );
      setShowPubForm(false);
      resetPubFormFields();
      await loadData(selectedStaffId);
    } catch (err: any) {
      if (newlyUploadedDriveId) {
        await deleteDriveFileApi(newlyUploadedDriveId, true).catch(() => {});
      }
      showToast('error', err?.message || 'Gagal menyimpan rekod.');
    } finally {
      setSavingPub(false);
    }
  };

  const HeaderIcon = mode === 'penyelidikan' ? FlaskConical : BookOpen;
  const pageTitle =
    mode === 'penyelidikan' ? 'Fungsi 3: Penyelidikan' : 'Fungsi 4: Penerbitan';
  const pageDescription =
    mode === 'penyelidikan'
      ? 'Penyelidikan – Menjalankan kajian dan penyelidikan berkaitan kepimpinan serta pengurusan pendidikan bagi menyokong keputusan berasaskan data dan amalan terbaik.'
      : 'Penerbitan – Menerbitkan bahan ilmiah, jurnal, modul, dan sumber rujukan dalam bidang kepimpinan dan pengurusan pendidikan.';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3 max-w-3xl">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">{pageTitle}</h1>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">{pageDescription}</p>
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
          recordsLabel={mode === 'penyelidikan' ? 'Rekod Fungsi 3' : 'Rekod Fungsi 4'}
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' ? (
        <ResearchPublicationAnalyticsView
          mode={mode}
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
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3B]">
              {mode === 'penyelidikan'
                ? 'Rekod Penyelidikan, Inovasi & Pengiktirafan'
                : 'Rekod Penerbitan Bahan Ilmiah, Jurnal, Modul & Sumber Rujukan'}
              {activeProfile?.fullName ? ` — ${activeProfile.fullName}` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              Rekod dengan Pencapaian dipaparkan di bahagian atas secara lalai. Klik tajuk lajur jadual untuk susunan.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pubSort.key !== 'default' && (
              <button
                type="button"
                onClick={() => setPubSort({ key: 'default', dir: 'asc' })}
                className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Reset Susunan Lalai
              </button>
            )}
            {userAccount.isAdmin && canEdit && (
              <button
                type="button"
                onClick={() => setAdminCatalogOpen(true)}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                <Settings className="w-3.5 h-3.5" /> Edit Senarai Pilihan (Admin)
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  resetPubFormFields();
                  setShowPubForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Rekod
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
            <p className="text-xs text-slate-500">Memuatkan rekod...</p>
          </div>
        ) : sortedPublications.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-xl">
            <HeaderIcon className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">
              {mode === 'penyelidikan'
                ? 'Tiada penyelidikan atau inovasi direkodkan'
                : 'Tiada penerbitan bahan ilmiah direkodkan'}
            </p>
          </div>
        ) : (() => {
          const visiblePubs = showAllPubs
            ? sortedPublications
            : sortedPublications.slice(0, KEMASKINI_INITIAL_ROWS);
          const openEditPubModal = (p: Publication) => {
            setEditingPubId(p.id);
            setPType(p.type);
            setPLevel(p.level || allowedLevels[0] || FUNCTION_LEVEL_OPTIONS[0]);
            setPTitle(p.title);
            setPVenue(p.publisherOrVenue || '');
            setPYear(p.year);
            setPAchievement(formatPublicationAchievement(p.achievement));
            setPUrl(p.url || '');
            setPDesc(p.description || '');
            setPubFile(null);
            setExistingDriveId(p.evidenceDriveFileId || '');
            setExistingFileName(p.evidenceFileName || '');
            setExistingMimeType(p.evidenceMimeType || '');
            setExistingFileSize(p.evidenceFileSize || 0);
            setShowPubForm(true);
          };

          const renderEvidencePreview = (p: Publication) => {
            const safeUrl = p.url ? formatSafeExternalUrl(p.url) : '';
            const hasAny = Boolean(p.evidenceDriveFileId || safeUrl);
            if (!hasAny) {
              return <span className="text-slate-400">-</span>;
            }
            return (
              <div className="flex flex-wrap items-center gap-1.5">
                {p.evidenceDriveFileId && (
                  <button
                    type="button"
                    disabled={loadingPreviewId === p.id}
                    onClick={() =>
                      handlePreviewDriveFile(
                        p.evidenceDriveFileId || '',
                        p.title,
                        p.evidenceMimeType,
                        p.evidenceFileName,
                        p.id
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline hover:text-[#9D741E] disabled:opacity-50"
                  >
                    {loadingPreviewId === p.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Eye className="w-3 h-3 shrink-0" />
                    )}
                    <span>Preview</span>
                  </button>
                )}
                {safeUrl && (
                  <button
                    type="button"
                    onClick={() => handlePreviewExternalUrl(safeUrl, `Bukti — ${p.title}`)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 underline hover:text-emerald-950"
                  >
                    <ExternalLink className="w-3 h-3 shrink-0" />
                    <span>Preview</span>
                  </button>
                )}
              </div>
            );
          };

          return (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              {/* Mobile & Tablet Card View */}
              <div className="lg:hidden divide-y divide-slate-200">
                {visiblePubs.map((p, idx) => {
                  const isExpanded = Boolean(expandedRowIds[p.id]);
                  const kemaskiniLabel = formatKemaskiniTimestamp(p.updatedAt || p.createdAt) || '-';
                  return (
                    <div key={p.id} className="p-4 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono-tabular font-semibold text-slate-400 mr-1.5">
                            {idx + 1}.
                          </span>
                          <span className="text-xs font-bold text-[#9D741E]">{p.type}</span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-xs text-slate-600">{p.level || '-'}</span>
                          <span className="ml-1.5 text-xs font-mono-tabular text-slate-600">
                            ({p.year})
                          </span>
                        </div>
                        <KemaskiniIconActions
                          canEdit={canEdit}
                          onView={() => setViewingPub(p)}
                          onEdit={() => openEditPubModal(p)}
                          onDelete={() => setDeletingPub(p)}
                        />
                      </div>

                      <KemaskiniExpandableText
                        text={[p.title, p.publisherOrVenue].filter(Boolean).join('\n')}
                        expanded={isExpanded}
                        onToggle={() =>
                          setExpandedRowIds((prev) => toggleRowExpansion(prev, p.id))
                        }
                        maxChars={75}
                        className="font-bold text-[#0B1F3B] text-xs"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                        <div>
                          <span className="text-slate-500">Pencapaian: </span>
                          {hasValidAchievement(p.achievement) ? (
                            <span className="font-semibold text-emerald-800">{p.achievement}</span>
                          ) : (
                            <span className="text-slate-500">Penyertaan</span>
                          )}
                        </div>
                        {renderEvidencePreview(p)}
                      </div>

                      <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                        Kemaskini: {kemaskiniLabel}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop 1-Page Table View */}
              <div className="hidden lg:block">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col className="w-[5%]" />
                    <col className="w-[12%]" />
                    <col className="w-[10%]" />
                    <col className="w-[24%]" />
                    <col className="w-[7%]" />
                    <col className="w-[12%]" />
                    <col className="w-[8%]" />
                    <col className="w-[12%]" />
                    <col className="w-[10%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-2">Bil.</th>
                      {(
                        [
                          ['type', 'Kategori'],
                          ['level', 'Peringkat'],
                          ['title', 'Tajuk'],
                          ['year', 'Tahun'],
                          ['achievement', 'Pencapaian'],
                        ] as const
                      ).map(([colKey, label]) => {
                        const active = pubSort.key === colKey;
                        const SortIcon = !active
                          ? ArrowUpDown
                          : pubSort.dir === 'asc'
                          ? ArrowUp
                          : ArrowDown;
                        return (
                          <th key={colKey} className="py-2.5 px-2">
                            <button
                              type="button"
                              onClick={() =>
                                setPubSort((prev) =>
                                  prev.key === colKey
                                    ? { key: colKey, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
                                    : {
                                        key: colKey,
                                        dir:
                                          colKey === 'year' || colKey === 'achievement'
                                            ? 'desc'
                                            : 'asc',
                                      }
                                )
                              }
                              className={`inline-flex items-center gap-1 font-semibold uppercase tracking-wider hover:text-[#0B1F3B] ${
                                active ? 'text-[#0B1F3B]' : 'text-slate-500'
                              }`}
                            >
                              {label}
                              <SortIcon className="w-3 h-3 shrink-0" />
                            </button>
                          </th>
                        );
                      })}
                      <th className="py-2.5 px-2">Bukti</th>
                      <th className="py-2.5 px-2">Kemaskini</th>
                      <th className="py-2.5 px-2 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visiblePubs.map((p, idx) => {
                      const isExpanded = Boolean(expandedRowIds[p.id]);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-2 font-mono-tabular font-semibold text-slate-500 align-top">
                            {idx + 1}.
                          </td>
                          <td className="py-2.5 px-2 font-semibold text-[#9D741E] align-top break-words">
                            {p.type}
                          </td>
                          <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                            {p.level || '-'}
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            <KemaskiniExpandableText
                              text={[p.title, p.publisherOrVenue].filter(Boolean).join('\n')}
                              expanded={isExpanded}
                              onToggle={() =>
                                setExpandedRowIds((prev) => toggleRowExpansion(prev, p.id))
                              }
                              maxChars={75}
                              className="font-bold text-[#0B1F3B]"
                            />
                          </td>
                          <td className="py-2.5 px-2 font-mono-tabular text-slate-700 align-top">
                            {p.year}
                          </td>
                          <td className="py-2.5 px-2 align-top break-words">
                            {hasValidAchievement(p.achievement) ? (
                              <KemaskiniExpandableText
                                text={p.achievement}
                                expanded={isExpanded}
                                onToggle={() =>
                                  setExpandedRowIds((prev) => toggleRowExpansion(prev, p.id))
                                }
                                maxChars={45}
                                className="font-semibold text-emerald-800"
                              />
                            ) : (
                              <span className="text-slate-500">Penyertaan</span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 align-top">
                            {renderEvidencePreview(p)}
                          </td>
                          <td className="py-2.5 px-2 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                            {formatKemaskiniTimestamp(p.updatedAt || p.createdAt) || '-'}
                          </td>
                          <td className="py-2.5 px-2 text-right align-top">
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() => setViewingPub(p)}
                              onEdit={() => openEditPubModal(p)}
                              onDelete={() => setDeletingPub(p)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <KemaskiniPaginationFooter
                totalCount={sortedPublications.length}
                showAll={showAllPubs}
                onToggleShowAll={() => setShowAllPubs((prev) => !prev)}
                noun={mode === 'penyelidikan' ? 'rekod penyelidikan' : 'rekod penerbitan'}
              />
            </div>
          );
        })()}
        </div>
      )}

      <KemaskiniRecordDetailModal
        open={Boolean(viewingPub)}
        title={viewingPub?.title || ''}
        subtitle={activeProfile?.fullName || undefined}
        onClose={() => setViewingPub(null)}
        onEdit={
          canEdit && viewingPub
            ? () => {
                setEditingPubId(viewingPub.id);
                setPType(viewingPub.type);
                setPLevel(
                  viewingPub.level || allowedLevels[0] || FUNCTION_LEVEL_OPTIONS[0]
                );
                setPTitle(viewingPub.title);
                setPVenue(viewingPub.publisherOrVenue || '');
                setPYear(viewingPub.year);
                setPAchievement(formatPublicationAchievement(viewingPub.achievement));
                setPUrl(viewingPub.url || '');
                setPDesc(viewingPub.description || '');
                setPubFile(null);
                setExistingDriveId(viewingPub.evidenceDriveFileId || '');
                setExistingFileName(viewingPub.evidenceFileName || '');
                setExistingMimeType(viewingPub.evidenceMimeType || '');
                setExistingFileSize(viewingPub.evidenceFileSize || 0);
                setShowPubForm(true);
              }
            : undefined
        }
        fields={
          viewingPub
            ? [
                { label: 'Kategori', value: viewingPub.type },
                { label: 'Peringkat', value: viewingPub.level || '-' },
                { label: 'Tajuk', value: viewingPub.title, fullWidth: true },
                {
                  label: mode === 'penyelidikan' ? 'Penganjur / Geran' : 'Penerbit / Persidangan',
                  value: viewingPub.publisherOrVenue || '-',
                  fullWidth: true,
                },
                { label: 'Tahun', value: viewingPub.year },
                {
                  label: 'Pencapaian',
                  value: formatPublicationAchievement(viewingPub.achievement),
                },
                {
                  label: 'Bukti',
                  value: (() => {
                    const safeUrl = viewingPub.url ? formatSafeExternalUrl(viewingPub.url) : '';
                    if (!viewingPub.evidenceDriveFileId && !safeUrl) {
                      return 'Tiada';
                    }
                    return (
                      <div className="flex flex-wrap items-center gap-2">
                        {viewingPub.evidenceDriveFileId && (
                          <button
                            type="button"
                            disabled={loadingPreviewId === viewingPub.id}
                            onClick={() =>
                              handlePreviewDriveFile(
                                viewingPub.evidenceDriveFileId || '',
                                viewingPub.title,
                                viewingPub.evidenceMimeType,
                                viewingPub.evidenceFileName,
                                viewingPub.id
                              )
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline disabled:opacity-50"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                        )}
                        {safeUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              handlePreviewExternalUrl(safeUrl, `Bukti — ${viewingPub.title}`)
                            }
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 underline"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            Preview
                          </button>
                        )}
                      </div>
                    );
                  })(),
                  fullWidth: true,
                },
                {
                  label: 'Kemaskini Terakhir',
                  value: formatKemaskiniTimestamp(viewingPub.updatedAt || viewingPub.createdAt) || '-',
                  fullWidth: true,
                },
              ]
            : []
        }
      />

      <ConfirmDialog
        open={Boolean(deletingPub)}
        title={mode === 'penyelidikan' ? 'Padam Rekod Penyelidikan' : 'Padam Rekod Penerbitan'}
        description={`Sahkan pemadaman rekod "${deletingPub?.title || ''}"?`}
        confirmLabel="Padam"
        onConfirm={async () => {
          if (!deletingPub) return;
          if (deletingPub.evidenceDriveFileId) {
            await deleteDriveFileApi(deletingPub.evidenceDriveFileId, true).catch(() => {});
          }
          await deletePublication(deletingPub.id, selectedStaffId);
          showToast('success', 'Rekod dipadam.');
          setDeletingPub(null);
          await loadData(selectedStaffId);
        }}
        onCancel={() => setDeletingPub(null)}
      />

      {showPubForm && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!savingPub) setShowPubForm(false);
          }}
        >
          <form
            onSubmit={handleSavePublication}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingPubId
                  ? mode === 'penyelidikan'
                    ? 'Kemas Kini Rekod Penyelidikan'
                    : 'Kemas Kini Rekod Penerbitan'
                  : mode === 'penyelidikan'
                  ? 'Tambah Rekod Penyelidikan'
                  : 'Tambah Rekod Penerbitan'}
              </h4>
              <button
                type="button"
                disabled={savingPub}
                onClick={() => setShowPubForm(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup borang"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
                  <select
                    required
                    value={pType}
                    onChange={(e) => setPType(e.target.value as PublicationType)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Kategori--</option>
                    {pType && !allowedTypes.includes(pType) && (
                      <option value={pType}>{pType}</option>
                    )}
                    {allowedTypes.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Peringkat *</label>
                  <select
                    required
                    value={pLevel}
                    onChange={(e) => setPLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Peringkat --</option>
                    {pLevel && !allowedLevels.includes(pLevel) && (
                      <option value={pLevel}>{pLevel}</option>
                    )}
                    {allowedLevels.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tajuk *</label>
                  <input
                    type="text"
                    required
                    value={pTitle}
                    onChange={(e) => setPTitle(e.target.value)}
                    placeholder={
                      mode === 'penyelidikan'
                        ? 'cth: Kajian Impak Kepimpinan Digital di Sekolah'
                        : 'cth: Modul Pengurusan Kepimpinan Berasaskan AI'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={pYear}
                    onChange={(e) => setPYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {pYear && !pubYearOptions.includes(pYear) && <option value={pYear}>{pYear}</option>}
                    {pubYearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Pencapaian</label>
                  <input
                    type="text"
                    value={pAchievement}
                    onChange={(e) => setPAchievement(e.target.value)}
                    placeholder="cth: Pingat Emas / Penyertaan"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {mode === 'penyelidikan' ? 'Penganjur / Geran' : 'Penerbit / Persidangan'}
                  </label>
                  <input
                    type="text"
                    value={pVenue}
                    onChange={(e) => setPVenue(e.target.value)}
                    placeholder={
                      mode === 'penyelidikan'
                        ? 'cth: IAB / KPM / Pertandingan Inovasi'
                        : 'cth: Jurnal IAB / Penerbit IAB'
                    }
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                  <div>
                    <p className="text-xs font-bold text-[#0B1F3B]">Bukti Sokongan *</p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Sila muat naik dokumen bukti (PDF/JPG/PNG) atau masukkan pautan URL (salah satu wajib, kedua-duanya lebih baik).
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Muat Naik Dokumen Bukti (PDF / JPG / PNG, maks. 15 MB)
                    </label>
                    {driveStatus && driveStatus.status !== 'connected' && (
                      <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mb-2">
                        Google Drive sistem belum disambungkan. Anda masih boleh menyimpan rekod menggunakan pautan URL bukti.
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap">
                        <Upload className="w-3.5 h-3.5" />
                        <span>{pubFile || existingDriveId ? 'Ganti Fail' : 'Pilih Fail'}</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          onChange={handlePubFileChange}
                          className="hidden"
                        />
                      </label>

                      {pubFile && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          <FileText className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate max-w-[200px]">
                            {pubFile.name} ({formatBytes(pubFile.size)})
                          </span>
                          <button
                            type="button"
                            onClick={() => handlePreviewLocalFile(pubFile)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] underline"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => setPubFile(null)}
                            className="text-red-600 hover:text-red-800"
                            aria-label="Buang fail dipilih"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {!pubFile && existingDriveId && (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                          <FileText className="w-3.5 h-3.5 text-[#C69738] shrink-0" />
                          <span className="truncate max-w-[200px]">
                            {existingFileName || 'Fail sedia ada'}
                          </span>
                          <button
                            type="button"
                            disabled={loadingPreviewId === 'modal-existing'}
                            onClick={() =>
                              handlePreviewDriveFile(
                                existingDriveId,
                                pTitle || 'Bukti',
                                existingMimeType,
                                existingFileName,
                                'modal-existing'
                              )
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] underline disabled:opacity-50"
                          >
                            <Eye className="w-3 h-3" />
                            Preview
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setExistingDriveId('');
                              setExistingFileName('');
                              setExistingMimeType('');
                              setExistingFileSize(0);
                            }}
                            className="text-red-600 hover:text-red-800"
                            title="Buang fail sedia ada"
                            aria-label="Buang fail sedia ada"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Pautan URL
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        value={pUrl}
                        onChange={(e) => setPUrl(e.target.value)}
                        maxLength={2000}
                        placeholder="https://..."
                        className="flex-1 px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-lg"
                      />
                      {pUrl.trim() && (
                        <button
                          type="button"
                          onClick={() =>
                            handlePreviewExternalUrl(pUrl, `Bukti — ${pTitle || 'Pautan'}`)
                          }
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Preview</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingPub}
                onClick={() => setShowPubForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPub}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingPub ? 'Menyimpan...' : 'Simpan Rekod'}
              </button>
            </div>
          </form>
        </div>
      )}

      {previewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full h-[92dvh] sm:h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3 bg-[#0B1F3B] text-white flex items-center justify-between gap-4">
              <p className="text-sm font-bold truncate">{previewModal.title}</p>
              <div className="flex items-center gap-2 shrink-0">
                {previewModal.kind === 'url' && previewModal.externalUrl && (
                  <a
                    href={previewModal.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#C69738] hover:bg-[#b5862c] text-[#0B1F3B] rounded-lg transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Buka di Tab Baharu</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setPreviewModal(null)}
                  className="text-slate-300 hover:text-white p-1.5 rounded-md touch-manipulation"
                  aria-label="Tutup preview"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {previewModal.kind === 'blob' && previewModal.blobUrl ? (
              (previewModal.mimeType || '').toLowerCase().startsWith('image/') ? (
                <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-auto p-3 sm:p-4">
                  <img
                    src={previewModal.blobUrl}
                    alt={previewModal.title}
                    className="max-w-full max-h-full object-contain rounded"
                  />
                </div>
              ) : (
                <div className="flex-1 min-h-0 overflow-hidden">
                  <PdfPreviewViewer
                    blobUrl={previewModal.blobUrl}
                    title={previewModal.title}
                    fileName={previewModal.fileName}
                  />
                </div>
              )
            ) : previewModal.externalUrl ? (
              (() => {
                const embed = getEmbeddablePreviewUrl(previewModal.externalUrl);
                if (embed.mode === 'image') {
                  return (
                    <div className="flex-1 bg-slate-100 flex items-center justify-center overflow-auto p-3 sm:p-4">
                      <img
                        src={embed.src}
                        alt={previewModal.title}
                        className="max-w-full max-h-full object-contain rounded"
                      />
                    </div>
                  );
                }
                return (
                  <div className="flex-1 flex flex-col min-h-0 bg-slate-100">
                    <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                      <span>
                        Jika paparan preview tidak muncul kerana sekatan laman luar, sila klik &quot;Buka di Tab Baharu&quot;.
                      </span>
                      <a
                        href={previewModal.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline text-[#0B1F3B]"
                      >
                        {previewModal.externalUrl}
                      </a>
                    </div>
                    <iframe
                      src={embed.src}
                      title={previewModal.title}
                      className="flex-1 w-full border-0 bg-white"
                      sandbox="allow-same-origin allow-scripts allow-popups allow-forms"
                    />
                  </div>
                );
              })()
            ) : null}
          </div>
        </div>
      )}

      {userAccount.isAdmin && (
        <AdminCatalogModal
          open={adminCatalogOpen}
          onClose={() => setAdminCatalogOpen(false)}
          title={
            mode === 'penyelidikan'
              ? 'Urus Senarai Pilihan Penyelidikan (Admin)'
              : 'Urus Senarai Pilihan Penerbitan (Admin)'
          }
          description="Tambah, sunting atau padam pilihan Kategori, Peringkat dan Tahun."
          tabs={[
            {
              key: 'category',
              label: 'Kategori',
              placeholder:
                mode === 'penyelidikan' ? 'Contoh: Penyelidikan' : 'Contoh: Artikel Jurnal',
              items: allowedTypes,
            },
            {
              key: 'level',
              label: 'Peringkat',
              placeholder: 'Contoh: Kebangsaan',
              items: allowedLevels,
            },
            {
              key: 'year',
              label: 'Tahun',
              placeholder: 'Contoh: 2027',
              items: pubYearOptions,
            },
          ]}
          onSave={async (updatedByKey) => {
            try {
              const payload =
                mode === 'penyelidikan'
                  ? {
                      researchCategoryCategories: updatedByKey.category || [],
                      researchLevelCategories: updatedByKey.level || [],
                      publicationYears: updatedByKey.year || [],
                    }
                  : {
                      writingCategoryCategories: updatedByKey.category || [],
                      writingLevelCategories: updatedByKey.level || [],
                      publicationYears: updatedByKey.year || [],
                    };
              await saveSystemSettings(payload);
              const updated = await getSystemSettings().catch(() => null);
              if (updated) setSysSettings(updated);
              await onSystemSettingsUpdated?.();
              showToast('success', 'Senarai pilihan berjaya dikemas kini.');
              setAdminCatalogOpen(false);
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
