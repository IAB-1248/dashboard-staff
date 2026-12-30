import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Edit3,
  ExternalLink,
  Eye,
  Lightbulb,
  Loader2,
  Plus,
  Save,
  Settings,
  Sparkles,
  Trophy,
  Upload,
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
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { AchievementsAnalyticsView } from '../components/analytics/ProfileAndCareerAnalytics';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import {
  APC_AWARD_PRESETS,
  DEFAULT_OTHER_ACHIEVEMENT_YEARS,
  INNOVATION_LEVELS,
  INNOVATION_ROLES,
  INNOVATION_TYPES,
  OTHER_ACHIEVEMENT_LEVELS,
  OTHER_ACHIEVEMENT_ROLES,
  OTHER_ACHIEVEMENT_TYPES,
  buildSafeDriveFilePrefix,
  formatKemaskiniTimestamp,
} from '../lib/constants';
import {
  deleteDriveFileApi,
  fetchDriveFileBlob,
  getDriveStatus,
  uploadFileToDriveApi,
  type DriveStatusResponse,
} from '../services/apiClient';
import {
  getStaffAchievements,
  getSystemSettings,
  makeRecordId,
  saveCertificateMetadata,
  saveStaffAchievements,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  AchievementResearchRecord,
  ApcAwardRecord,
  Certificate,
  Department,
  InnovationRecord,
  OrganizationCenter,
  OtherAchievementRecord,
  StaffAchievementsRecord,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../types/iab';

interface PencapaianPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  sysSettings?: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

const YEAR_OPTIONS = DEFAULT_OTHER_ACHIEVEMENT_YEARS;
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

function formatSafeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export const PencapaianPage: React.FC<PencapaianPageProps> = ({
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

  const [record, setRecord] = useState<StaffAchievementsRecord | null>(null);
  const [driveStatus, setDriveStatus] = useState<DriveStatusResponse | null>(null);
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(propSysSettings || null);
  const [catalogModalKind, setCatalogModalKind] = useState<null | 'apc' | 'innovation' | 'other'>(
    null
  );
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Preview Modal
  const [previewModal, setPreviewModal] = useState<{
    title: string;
    blobUrl: string;
    mimeType: string;
    fileName?: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [showAllApc, setShowAllApc] = useState(false);
  const [showAllInv, setShowAllInv] = useState(false);
  const [showAllOther, setShowAllOther] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [viewingDetail, setViewingDetail] = useState<{
    title: string;
    fields: DetailFieldItem[];
    onEdit?: () => void;
  } | null>(null);

  // Confirm delete dialog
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

  // BAHAGIAN A: APC Modal state
  const [apcModalOpen, setApcModalOpen] = useState(false);
  const [editingApcId, setEditingApcId] = useState<string | null>(null);
  const [apcPreset, setApcPreset] = useState<string>('');
  const [apcCustomName, setApcCustomName] = useState('');
  const [apcYear, setApcYear] = useState('');
  const [apcExistingDriveId, setApcExistingDriveId] = useState('');
  const [apcExistingCertId, setApcExistingCertId] = useState('');
  const [apcExistingFileName, setApcExistingFileName] = useState('');
  const [apcFile, setApcFile] = useState<File | null>(null);
  const [apcFormError, setApcFormError] = useState('');

  // BAHAGIAN B: Inovasi Modal state
  const [invModalOpen, setInvModalOpen] = useState(false);
  const [editingInvId, setEditingInvId] = useState<string | null>(null);
  const [invName, setInvName] = useState('');
  const [invType, setInvType] = useState<string>('');
  const [invRole, setInvRole] = useState<string>('');
  const [invLevel, setInvLevel] = useState<string>('');
  const [invRecognition, setInvRecognition] = useState('');
  const [invYear, setInvYear] = useState('');
  const [invUrl, setInvUrl] = useState('');
  const [invExistingDriveId, setInvExistingDriveId] = useState('');
  const [invExistingFileName, setInvExistingFileName] = useState('');
  const [invFile, setInvFile] = useState<File | null>(null);
  const [invFormError, setInvFormError] = useState('');

  // BAHAGIAN C: Lain-lain Pencapaian Modal state
  const [otherModalOpen, setOtherModalOpen] = useState(false);
  const [editingOtherId, setEditingOtherId] = useState<string | null>(null);
  const [othTitle, setOthTitle] = useState('');
  const [othType, setOthType] = useState<string>('');
  const [othDesc, setOthDesc] = useState('');
  const [othRole, setOthRole] = useState<string>('');
  const [othOrg, setOthOrg] = useState('');
  const [othLevel, setOthLevel] = useState<string>('');
  const [othDateOrYear, setOthDateOrYear] = useState('');
  const [othImpact, setOthImpact] = useState('');
  const [othUrl, setOthUrl] = useState('');
  const [othNotes, setOthNotes] = useState('');
  const [othExistingDriveId, setOthExistingDriveId] = useState('');
  const [othExistingFileName, setOthExistingFileName] = useState('');
  const [othFile, setOthFile] = useState<File | null>(null);
  const [othFormError, setOthFormError] = useState('');

  useEffect(() => {
    if (propSysSettings) {
      setSysSettings(propSysSettings);
    } else {
      getSystemSettings()
        .then(setSysSettings)
        .catch(() => null);
    }
  }, [propSysSettings]);

  const apcOptions = useMemo(
    () =>
      sysSettings?.apcAwardCategories?.length
        ? sysSettings.apcAwardCategories
        : APC_AWARD_PRESETS,
    [sysSettings?.apcAwardCategories]
  );



  const innovationTypeOptions = useMemo(
    () =>
      sysSettings?.innovationTypeCategories?.length
        ? sysSettings.innovationTypeCategories
        : INNOVATION_TYPES,
    [sysSettings?.innovationTypeCategories]
  );

  const innovationRoleOptions = useMemo(
    () =>
      sysSettings?.innovationRoleCategories?.length
        ? sysSettings.innovationRoleCategories
        : INNOVATION_ROLES,
    [sysSettings?.innovationRoleCategories]
  );

  const innovationLevelOptions = useMemo(
    () =>
      sysSettings?.innovationLevelCategories?.length
        ? sysSettings.innovationLevelCategories
        : INNOVATION_LEVELS,
    [sysSettings?.innovationLevelCategories]
  );

  const otherTypeOptions = useMemo(
    () =>
      sysSettings?.otherAchievementTypeCategories?.length
        ? sysSettings.otherAchievementTypeCategories
        : OTHER_ACHIEVEMENT_TYPES,
    [sysSettings?.otherAchievementTypeCategories]
  );

  const otherRoleOptions = useMemo(
    () =>
      sysSettings?.otherAchievementRoleCategories?.length
        ? sysSettings.otherAchievementRoleCategories
        : OTHER_ACHIEVEMENT_ROLES,
    [sysSettings?.otherAchievementRoleCategories]
  );

  const otherLevelOptions = useMemo(
    () =>
      sysSettings?.otherAchievementLevelCategories?.length
        ? sysSettings.otherAchievementLevelCategories
        : OTHER_ACHIEVEMENT_LEVELS,
    [sysSettings?.otherAchievementLevelCategories]
  );

  const otherYearOptions = useMemo(
    () =>
      sysSettings?.otherAchievementYearCategories?.length
        ? sysSettings.otherAchievementYearCategories
        : DEFAULT_OTHER_ACHIEVEMENT_YEARS,
    [sysSettings?.otherAchievementYearCategories]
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

  const activeProfile = useMemo(
    () => profiles.find((p) => p.staffId === selectedStaffId) || null,
    [profiles, selectedStaffId]
  );
  const isOwnRecord = selectedStaffId === userAccount.staffId;
  const canEdit = isOwnRecord || (userAccount.isAdmin && adminEditMode);

  const loadData = async (staffIdToLoad: string) => {
    if (!staffIdToLoad) return;
    setLoading(true);
    try {
      const [ach, drv] = await Promise.all([
        getStaffAchievements(staffIdToLoad),
        getDriveStatus().catch(() => null),
      ]);
      setRecord(ach);
      if (drv) setDriveStatus(drv);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal memuatkan rekod pencapaian pegawai.';
      showToast('error', message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStaffId) {
      loadData(selectedStaffId);
    }
  }, [selectedStaffId]);

  const apcList = record?.apcAwards || [];
  const innovationList = record?.innovations || [];
  const researchList = record?.researchOutputs || [];
  const otherList = record?.otherAchievements || [];

  const existingApcNames = useMemo(() => {
    const set = new Set<string>();
    for (const item of apcList) {
      if (editingApcId && item.id === editingApcId) continue;
      if (item.awardName) set.add(item.awardName.trim().toLowerCase());
    }
    return set;
  }, [apcList, editingApcId]);

  const availableApcOptions = useMemo(() => {
    return apcOptions.filter((opt) => !existingApcNames.has(opt.trim().toLowerCase()));
  }, [apcOptions, existingApcNames]);

  const persistAchievements = async (next: {
    apcAwards: ApcAwardRecord[];
    innovations: InnovationRecord[];
    researchOutputs: AchievementResearchRecord[];
    otherAchievements: OtherAchievementRecord[];
  }) => {
    const targetUid = isOwnRecord ? userAccount.uid : activeProfile?.uid || '';
    const centerId = activeProfile?.centerId || userAccount.centerId || '';
    const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
    const saved = await saveStaffAchievements({
      staffId: selectedStaffId,
      uid: targetUid,
      centerId,
      departmentId,
      ...next,
    });
    setRecord((prev) => ({
      ...saved,
      createdAt: prev?.createdAt ?? saved.createdAt,
      updatedAt: prev?.updatedAt ?? saved.updatedAt,
    }));
  };

  const uploadEvidenceToDrive = async (
    file: File,
    category: Certificate['category']
  ): Promise<{ fileId: string; folderId: string; fileName: string; mimeType: string; size: number }> => {
    if (!ALLOWED_MIME_TYPES.includes(file.type) && !file.name.toLowerCase().endsWith('.pdf')) {
      throw new Error('Format fail tidak disokong. Sila muat naik PDF, JPG atau PNG sahaja.');
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error('Saiz fail melebihi had maksimum 15 MB.');
    }
    const latestDrive = driveStatus || (await getDriveStatus().catch(() => null));
    if (latestDrive) setDriveStatus(latestDrive);
    if (latestDrive && latestDrive.status !== 'connected') {
      throw new Error(
        'Storan Google Drive sistem belum disambungkan oleh Pentadbir. Sila hubungi Pentadbir untuk menyambungkan Google Drive sebelum memuat naik fail.'
      );
    }

    const resolvedStaffName = activeProfile?.fullName?.trim() || userAccount.displayName || '';
    const resolvedStaffEmail = activeProfile?.officialEmail?.trim() || userAccount.email || '';
    const prefix = buildSafeDriveFilePrefix(
      resolvedStaffName,
      resolvedStaffEmail,
      selectedStaffId
    );
    return uploadFileToDriveApi({
      file,
      fileName: `${prefix}_${file.name}`,
      staffId: selectedStaffId,
      staffName: resolvedStaffName,
      staffEmail: resolvedStaffEmail,
      category,
    });
  };

  const handleOpenPreview = async (driveFileId: string, title: string) => {
    if (!driveFileId) return;
    setLoadingPreviewId(driveFileId);
    try {
      const { blobUrl, mimeType, fileName } = await fetchDriveFileBlob(driveFileId);
      setPreviewModal({ title, blobUrl, mimeType, fileName });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Gagal membuka paparan fail daripada Google Drive.';
      showToast('error', message);
    } finally {
      setLoadingPreviewId(null);
    }
  };

  // =========================================================
  // BAHAGIAN A: APC HANDLERS
  // =========================================================
  const openAddApc = () => {
    setEditingApcId(null);
    setApcPreset('');
    setApcCustomName('');
    setApcYear('');
    setApcExistingDriveId('');
    setApcExistingCertId('');
    setApcExistingFileName('');
    setApcFile(null);
    setApcFormError('');
    setApcModalOpen(true);
  };

  const openEditApc = (item: ApcAwardRecord) => {
    setEditingApcId(item.id);
    if (apcOptions.includes(item.awardName)) {
      setApcPreset(item.awardName);
      setApcCustomName('');
    } else {
      setApcPreset('Lain-lain');
      setApcCustomName(item.awardName);
    }
    setApcYear(item.year || String(new Date().getFullYear()));
    setApcExistingDriveId(item.certificateDriveFileId || '');
    setApcExistingCertId(item.certificateId || '');
    setApcExistingFileName(item.fileName || '');
    setApcFile(null);
    setApcFormError('');
    setApcModalOpen(true);
  };

  const handleSaveApc = async (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedAwardName =
      apcPreset === 'Lain-lain' ? apcCustomName.trim() : apcPreset.trim();
    if (!resolvedAwardName) {
      setApcFormError('Sila nyatakan nama anugerah APC.');
      return;
    }
    const duplicate = apcList.find(
      (item) =>
        item.awardName.trim().toLowerCase() === resolvedAwardName.toLowerCase() &&
        item.id !== editingApcId
    );
    if (duplicate) {
      setApcFormError(
        `Anugerah "${resolvedAwardName}" telah wujud dalam rekod APC anda. Anda tidak boleh mengisi nama anugerah yang sama dua kali.`
      );
      return;
    }
    if (!apcYear.trim()) {
      setApcFormError('Sila pilih tahun penerimaan APC.');
      return;
    }
    if (!apcFile && !apcExistingDriveId) {
      setApcFormError('Sila muat naik fail sijil APC terlebih dahulu.');
      return;
    }

    setSaving(true);
    setApcFormError('');
    let uploadedDriveId = '';
    try {
      let certId = apcExistingCertId;
      let certDriveId = apcExistingDriveId;
      let fileName = apcExistingFileName;
      const certTitle = `${resolvedAwardName} (${apcYear.trim()})`;

      if (apcFile) {
        const up = await uploadEvidenceToDrive(apcFile, 'Sijil Pengiktirafan');
        uploadedDriveId = up.fileId;
        certDriveId = up.fileId;
        fileName = up.fileName;

        const targetUid =
          activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || userAccount.uid;
        const centerId = activeProfile?.centerId || userAccount.centerId || '';
        const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
        certId = makeRecordId('CERT');
        await saveCertificateMetadata(
          {
            id: certId,
            staffId: selectedStaffId,
            uid: targetUid,
            centerId,
            departmentId,
            title: certTitle,
            category: 'Sijil Pengiktirafan',
            certificateDate: `${apcYear.trim()}-01-01`,
            driveFileId: up.fileId,
            driveFolderId: up.folderId,
            fileName: up.fileName,
            mimeType: up.mimeType,
            fileSize: up.size,
            uploadedBy: userAccount.uid,
            status: 'active',
          },
          true
        );
      }

      const nextEntry: ApcAwardRecord = {
        id: editingApcId || makeRecordId('APC'),
        awardName: resolvedAwardName,
        year: apcYear.trim(),
        certificateId: certId,
        certificateTitle: certTitle,
        certificateDriveFileId: certDriveId,
        fileName,
        updatedAt: new Date().toISOString(),
      };

      const nextList = editingApcId
        ? apcList.map((item) => (item.id === editingApcId ? nextEntry : item))
        : [...apcList, nextEntry];

      await persistAchievements({
        apcAwards: nextList,
        innovations: innovationList,
        researchOutputs: researchList,
        otherAchievements: otherList,
      });

      setApcModalOpen(false);
      showToast('success', 'Rekod Anugerah Perkhidmatan Cemerlang (APC) berjaya disimpan.');
    } catch (err: unknown) {
      if (uploadedDriveId) {
        await deleteDriveFileApi(uploadedDriveId).catch(() => {});
      }
      const message = err instanceof Error ? err.message : 'Gagal menyimpan rekod APC.';
      setApcFormError(message);
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  // =========================================================
  // BAHAGIAN B: INOVASI HANDLERS
  // =========================================================
  const openAddInnovation = () => {
    setEditingInvId(null);
    setInvName('');
    setInvType('');
    setInvRole('');
    setInvLevel('');
    setInvRecognition('');
    setInvYear('');
    setInvUrl('');
    setInvExistingDriveId('');
    setInvExistingFileName('');
    setInvFile(null);
    setInvFormError('');
    setInvModalOpen(true);
  };

  const openEditInnovation = (item: InnovationRecord) => {
    setEditingInvId(item.id);
    setInvName(item.projectName);
    setInvType(item.innovationType || '');
    setInvRole(item.role || '');
    setInvLevel(item.level || '');
    setInvRecognition(item.recognition || '');
    setInvYear(item.year || '');
    setInvUrl(item.evidenceUrl || '');
    setInvExistingDriveId(item.evidenceDriveFileId || '');
    setInvExistingFileName(item.evidenceFileName || '');
    setInvFile(null);
    setInvFormError('');
    setInvModalOpen(true);
  };

  const handleSaveInnovation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim()) {
      setInvFormError('Sila masukkan nama inovasi atau projek.');
      return;
    }
    if (!invType.trim() || !invRole.trim() || !invLevel.trim() || !invYear.trim()) {
      setInvFormError('Sila pilih Jenis Inovasi, Peranan Pegawai, Peringkat dan Tahun.');
      return;
    }
    if (!invFile && !invExistingDriveId) {
      setInvFormError('Sila muat naik fail bukti inovasi (Laporan / Gambar / Sijil) terlebih dahulu.');
      return;
    }

    setSaving(true);
    setInvFormError('');
    let uploadedDriveId = '';
    try {
      let driveId = invExistingDriveId;
      let fileName = invExistingFileName;
      if (invFile) {
        const up = await uploadEvidenceToDrive(invFile, 'Sijil Pengiktirafan');
        uploadedDriveId = up.fileId;
        driveId = up.fileId;
        fileName = up.fileName;

        const targetUid =
          activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || userAccount.uid;
        const centerId = activeProfile?.centerId || userAccount.centerId || '';
        const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
        await saveCertificateMetadata(
          {
            id: makeRecordId('CERT'),
            staffId: selectedStaffId,
            uid: targetUid,
            centerId,
            departmentId,
            title: `Inovasi: ${invName.trim()} (${invYear.trim()})`,
            category: 'Sijil Pengiktirafan',
            certificateDate: `${invYear.trim()}-01-01`,
            driveFileId: up.fileId,
            driveFolderId: up.folderId,
            fileName: up.fileName,
            mimeType: up.mimeType,
            fileSize: up.size,
            uploadedBy: userAccount.uid,
            status: 'active',
          },
          true
        );
      }

      const nextEntry: InnovationRecord = {
        id: editingInvId || makeRecordId('INV'),
        projectName: invName.trim(),
        innovationType: invType,
        role: invRole,
        level: invLevel,
        recognition: invRecognition.trim(),
        year: invYear.trim(),
        evidenceUrl: invUrl.trim(),
        evidenceDriveFileId: driveId,
        evidenceFileName: fileName,
        updatedAt: new Date().toISOString(),
      };

      const nextList = editingInvId
        ? innovationList.map((item) => (item.id === editingInvId ? nextEntry : item))
        : [...innovationList, nextEntry];

      await persistAchievements({
        apcAwards: apcList,
        innovations: nextList,
        researchOutputs: researchList,
        otherAchievements: otherList,
      });

      setInvModalOpen(false);
      showToast('success', 'Rekod inovasi, kreativiti & penambahbaikan berjaya disimpan.');
    } catch (err: unknown) {
      if (uploadedDriveId) {
        await deleteDriveFileApi(uploadedDriveId).catch(() => {});
      }
      const message = err instanceof Error ? err.message : 'Gagal menyimpan rekod inovasi.';
      setInvFormError(message);
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  // =========================================================
  // BAHAGIAN C: LAIN-LAIN PENCAPAIAN HANDLERS
  // =========================================================
  const openAddOther = () => {
    setEditingOtherId(null);
    setOthTitle('');
    setOthType('');
    setOthDesc('');
    setOthRole('');
    setOthOrg('');
    setOthLevel('');
    setOthDateOrYear('');
    setOthImpact('');
    setOthUrl('');
    setOthNotes('');
    setOthExistingDriveId('');
    setOthExistingFileName('');
    setOthFile(null);
    setOthFormError('');
    setOtherModalOpen(true);
  };

  const openEditOther = (item: OtherAchievementRecord) => {
    setEditingOtherId(item.id);
    setOthTitle(item.title);
    setOthType(item.achievementType || '');
    setOthDesc(item.description || '');
    setOthRole(item.role || '');
    setOthOrg(item.organization || '');
    setOthLevel(item.level || '');
    setOthDateOrYear(item.dateOrYear || '');
    setOthImpact(item.impact || '');
    setOthUrl(item.evidenceUrl || '');
    setOthNotes(item.notes || '');
    setOthExistingDriveId(item.evidenceDriveFileId || '');
    setOthExistingFileName(item.evidenceFileName || '');
    setOthFile(null);
    setOthFormError('');
    setOtherModalOpen(true);
  };

  const handleSaveOther = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!othTitle.trim()) {
      setOthFormError('Sila masukkan nama atau tajuk pencapaian.');
      return;
    }
    if (!othType.trim() || !othRole.trim() || !othLevel.trim() || !othDateOrYear.trim()) {
      setOthFormError(
        'Sila pilih Jenis Pencapaian, Peranan Pegawai, Peringkat dan Tahun.'
      );
      return;
    }
    if (!othUrl.trim() && !othFile && !othExistingDriveId) {
      setOthFormError(
        'Sila masukkan Pautan URL atau muat naik dokumen bukti pencapaian (salah satu wajib diisi, atau kedua-duanya sekali).'
      );
      return;
    }

    setSaving(true);
    setOthFormError('');
    let uploadedDriveId = '';
    try {
      let driveId = othExistingDriveId;
      let fileName = othExistingFileName;
      if (othFile) {
        const up = await uploadEvidenceToDrive(othFile, 'Sijil Pengiktirafan');
        uploadedDriveId = up.fileId;
        driveId = up.fileId;
        fileName = up.fileName;

        const targetUid =
          activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || userAccount.uid;
        const centerId = activeProfile?.centerId || userAccount.centerId || '';
        const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
        await saveCertificateMetadata(
          {
            id: makeRecordId('CERT'),
            staffId: selectedStaffId,
            uid: targetUid,
            centerId,
            departmentId,
            title: `Pencapaian: ${othTitle.trim()} (${othDateOrYear.trim()})`,
            category: 'Sijil Pengiktirafan',
            certificateDate: /^\d{4}$/.test(othDateOrYear.trim())
              ? `${othDateOrYear.trim()}-01-01`
              : new Date().toISOString().slice(0, 10),
            driveFileId: up.fileId,
            driveFolderId: up.folderId,
            fileName: up.fileName,
            mimeType: up.mimeType,
            fileSize: up.size,
            uploadedBy: userAccount.uid,
            status: 'active',
          },
          true
        );
      }

      const nextEntry: OtherAchievementRecord = {
        id: editingOtherId || makeRecordId('OTHA'),
        title: othTitle.trim(),
        achievementType: othType,
        description: othDesc.trim(),
        role: othRole,
        organization: othOrg.trim(),
        level: othLevel,
        dateOrYear: othDateOrYear.trim(),
        impact: othImpact.trim(),
        evidenceUrl: othUrl.trim(),
        evidenceDriveFileId: driveId,
        evidenceFileName: fileName,
        notes: othNotes.trim(),
        updatedAt: new Date().toISOString(),
      };

      const nextList = editingOtherId
        ? otherList.map((item) => (item.id === editingOtherId ? nextEntry : item))
        : [...otherList, nextEntry];

      await persistAchievements({
        apcAwards: apcList,
        innovations: innovationList,
        researchOutputs: researchList,
        otherAchievements: nextList,
      });

      setOtherModalOpen(false);
      showToast('success', 'Rekod pencapaian & pengiktirafan berjaya disimpan.');
    } catch (err: unknown) {
      if (uploadedDriveId) {
        await deleteDriveFileApi(uploadedDriveId).catch(() => {});
      }
      const message =
        err instanceof Error ? err.message : 'Gagal menyimpan rekod pencapaian lain.';
      setOthFormError(message);
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  const requestDelete = (
    section: 'apc' | 'inv' | 'other',
    id: string,
    label: string
  ) => {
    setConfirmState({
      open: true,
      title: 'Padam Rekod Pencapaian',
      message: `Adakah anda pasti mahu memadam rekod "${label}"?`,
      onConfirm: async () => {
        setSaving(true);
        try {
          await persistAchievements({
            apcAwards: section === 'apc' ? apcList.filter((i) => i.id !== id) : apcList,
            innovations:
              section === 'inv' ? innovationList.filter((i) => i.id !== id) : innovationList,
            researchOutputs: researchList,
            otherAchievements:
              section === 'other' ? otherList.filter((i) => i.id !== id) : otherList,
          });
          showToast('success', 'Rekod berjaya dipadamkan.');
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
      if (catalogModalKind === 'apc') {
        await saveSystemSettings({
          apcAwardCategories: updatedByKey.apc || [],
        });
      } else if (catalogModalKind === 'innovation') {
        await saveSystemSettings({
          innovationTypeCategories: updatedByKey.innovationType || [],
          innovationRoleCategories: updatedByKey.innovationRole || [],
          innovationLevelCategories: updatedByKey.innovationLevel || [],
        });
      } else if (catalogModalKind === 'other') {
        await saveSystemSettings({
          otherAchievementTypeCategories: updatedByKey.otherType || [],
          otherAchievementRoleCategories: updatedByKey.otherRole || [],
          otherAchievementLevelCategories: updatedByKey.otherLevel || [],
          otherAchievementYearCategories: updatedByKey.otherYear || [],
        });
      }
      const latest = await getSystemSettings().catch(() => null);
      if (latest) setSysSettings(latest);
      await onSystemSettingsUpdated?.();
      showToast('success', 'Senarai pilihan pencapaian berjaya dikemas kini.');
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
    if (catalogModalKind === 'apc') {
      return {
        title: 'Urus Senarai Nama Anugerah APC (Admin)',
        description: 'Tambah, sunting atau padam pilihan Nama Anugerah APC bagi Bahagian A.',
        tabs: [
          {
            key: 'apc',
            label: 'Nama Anugerah APC',
            placeholder: 'Contoh: APC Kali Kelima',
            items: apcOptions,
          },
        ],
      };
    }
    if (catalogModalKind === 'other') {
      return {
        title: 'Urus Senarai Pilihan Lain-lain Pencapaian (Admin)',
        description:
          'Urus pilihan Jenis Pencapaian, Peranan Pegawai, Peringkat dan Tahun bagi Bahagian C.',
        tabs: [
          {
            key: 'otherType',
            label: 'Jenis Pencapaian',
            placeholder: 'Contoh: Pencapaian dalam bidang kepimpinan',
            items: otherTypeOptions,
          },
          {
            key: 'otherRole',
            label: 'Peranan Pegawai',
            placeholder: 'Contoh: Penyelaras',
            items: otherRoleOptions,
          },
          {
            key: 'otherLevel',
            label: 'Peringkat',
            placeholder: 'Contoh: Zon / Bahagian',
            items: otherLevelOptions,
          },
          {
            key: 'otherYear',
            label: 'Tahun',
            placeholder: 'Contoh: 2026',
            items: otherYearOptions,
          },
        ],
      };
    }
    return {
      title: 'Urus Senarai Pilihan Inovasi (Admin)',
      description: 'Urus pilihan Jenis Inovasi, Peranan Pegawai dan Peringkat bagi Bahagian B.',
      tabs: [
        {
          key: 'innovationType',
          label: 'Jenis Inovasi',
          placeholder: 'Contoh: Pedagogi / Pengurusan',
          items: innovationTypeOptions,
        },
        {
          key: 'innovationRole',
          label: 'Peranan Pegawai',
          placeholder: 'Contoh: Penasihat / Pembangun',
          items: innovationRoleOptions,
        },
        {
          key: 'innovationLevel',
          label: 'Peringkat',
          placeholder: 'Contoh: Institut / Kementerian',
          items: innovationLevelOptions,
        },
      ],
    };
  }, [
    catalogModalKind,
    apcOptions,
    innovationTypeOptions,
    innovationRoleOptions,
    innovationLevelOptions,
    otherTypeOptions,
    otherRoleOptions,
    otherLevelOptions,
    otherYearOptions,
  ]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">Pencapaian</h1>
              <p className="text-xs text-slate-500 mt-1">
                Rekod rasmi Anugerah Perkhidmatan Cemerlang (APC), inovasi serta pengiktirafan profesional pegawai.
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
          recordsLabel="Rekod Pencapaian"
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' ? (
        <AchievementsAnalyticsView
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
          <p className="text-xs text-slate-500">Memuatkan rekod pencapaian pegawai...</p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* BAHAGIAN A: APC */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Award className="w-5 h-5 text-[#C69738] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    BAHAGIAN A: ANUGERAH PERKHIDMATAN CEMERLANG (APC)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekod anugerah rasmi atas kecemerlangan prestasi dan perkhidmatan.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userAccount.isAdmin && canEdit && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('apc')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5" /> Edit Senarai APC (Admin)
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddApc}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah APC
                  </button>
                )}
              </div>
            </div>

            {apcList.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                Tiada rekod Anugerah Perkhidmatan Cemerlang (APC) didaftarkan.
              </div>
            ) : (() => {
              const sortedApc = [...apcList].sort(
                (a, b) => Number(b.year || 0) - Number(a.year || 0)
              );
              const visibleApc = showAllApc
                ? sortedApc
                : sortedApc.slice(0, KEMASKINI_INITIAL_ROWS);
              return (
                <>
                  <div className="lg:hidden divide-y divide-slate-200">
                    {visibleApc.map((item, idx) => {
                      const kemaskiniLabel =
                        formatKemaskiniTimestamp(
                          item.updatedAt || record?.updatedAt || record?.createdAt
                        ) || '-';
                      return (
                        <div key={item.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-semibold text-[#0B1F3B]">{item.awardName}</span>
                              <span className="ml-2 font-mono-tabular text-slate-600">
                                ({item.year})
                              </span>
                            </div>
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() =>
                                setViewingDetail({
                                  title: 'Rekod Anugerah Perkhidmatan Cemerlang (APC)',
                                  onEdit: canEdit ? () => openEditApc(item) : undefined,
                                  fields: [
                                    { label: 'Nama Anugerah', value: item.awardName, fullWidth: true },
                                    { label: 'Tahun Anugerah', value: item.year },
                                    {
                                      label: 'Bukti',
                                      value: item.certificateDriveFileId ? (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            handleOpenPreview(
                                              item.certificateDriveFileId || '',
                                              `${item.awardName} (${item.year})`
                                            )
                                          }
                                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                        >
                                          <Eye className="w-3.5 h-3.5" />
                                          Preview
                                        </button>
                                      ) : (
                                        'Tiada'
                                      ),
                                    },
                                    { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                  ],
                                })
                              }
                              onEdit={() => openEditApc(item)}
                              onDelete={() => requestDelete('apc', item.id, item.awardName)}
                            />
                          </div>
                          {item.certificateDriveFileId && (
                            <button
                              type="button"
                              disabled={loadingPreviewId === item.certificateDriveFileId}
                              onClick={() =>
                                handleOpenPreview(
                                  item.certificateDriveFileId || '',
                                  `${item.awardName} (${item.year})`
                                )
                              }
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline disabled:opacity-50"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              {loadingPreviewId === item.certificateDriveFileId
                                ? 'Membuka...'
                                : 'Preview'}
                            </button>
                          )}
                          <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                            Kemaskini: {kemaskiniLabel}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden lg:block">
                    <table className="w-full table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[6%]" />
                        <col className="w-[40%]" />
                        <col className="w-[12%]" />
                        <col className="w-[17%]" />
                        <col className="w-[15%]" />
                        <col className="w-[10%]" />
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                          <th className="py-2.5 px-3">Bil.</th>
                          <th className="py-2.5 px-3">Nama Anugerah</th>
                          <th className="py-2.5 px-3">Tahun</th>
                          <th className="py-2.5 px-3">Bukti</th>
                          <th className="py-2.5 px-3">Kemaskini</th>
                          <th className="py-2.5 px-3 text-right">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {visibleApc.map((item, idx) => {
                          const kemaskiniLabel =
                            formatKemaskiniTimestamp(
                              item.updatedAt || record?.updatedAt || record?.createdAt
                            ) || '-';
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-3 font-mono-tabular text-slate-500 align-top">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-[#0B1F3B] align-top break-words">
                                {item.awardName}
                              </td>
                              <td className="py-2.5 px-3 font-mono-tabular text-slate-700 align-top">
                                {item.year}
                              </td>
                              <td className="py-2.5 px-3 align-top">
                                {item.certificateDriveFileId ? (
                                  <button
                                    type="button"
                                    disabled={loadingPreviewId === item.certificateDriveFileId}
                                    onClick={() =>
                                      handleOpenPreview(
                                        item.certificateDriveFileId || '',
                                        `${item.awardName} (${item.year})`
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] hover:underline disabled:opacity-50"
                                  >
                                    <Eye className="w-3.5 h-3.5 shrink-0" />
                                    {loadingPreviewId === item.certificateDriveFileId
                                      ? 'Membuka...'
                                      : 'Preview'}
                                  </button>
                                ) : (
                                  <span className="text-slate-400">Tiada</span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                {kemaskiniLabel}
                              </td>
                              <td className="py-2.5 px-3 text-right align-top">
                                <KemaskiniIconActions
                                  canEdit={canEdit}
                                  onView={() =>
                                    setViewingDetail({
                                      title: 'Rekod Anugerah Perkhidmatan Cemerlang (APC)',
                                      onEdit: canEdit ? () => openEditApc(item) : undefined,
                                      fields: [
                                        { label: 'Nama Anugerah', value: item.awardName, fullWidth: true },
                                        { label: 'Tahun Anugerah', value: item.year },
                                        {
                                          label: 'Bukti',
                                          value: item.certificateDriveFileId ? (
                                            <button
                                              type="button"
                                              disabled={loadingPreviewId === item.certificateDriveFileId}
                                              onClick={() =>
                                                handleOpenPreview(
                                                  item.certificateDriveFileId || '',
                                                  `${item.awardName} (${item.year})`
                                                )
                                              }
                                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline disabled:opacity-50"
                                            >
                                              <Eye className="w-3.5 h-3.5" />
                                              Preview
                                            </button>
                                          ) : (
                                            'Tiada'
                                          ),
                                        },
                                        { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                      ],
                                    })
                                  }
                                  onEdit={() => openEditApc(item)}
                                  onDelete={() => requestDelete('apc', item.id, item.awardName)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <KemaskiniPaginationFooter
                    totalCount={sortedApc.length}
                    showAll={showAllApc}
                    onToggleShowAll={() => setShowAllApc((prev) => !prev)}
                    noun="rekod APC"
                  />
                </>
              );
            })()}
          </section>

          {/* BAHAGIAN B: INOVASI, KREATIVITI & PENAMBAHBAIKAN */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Lightbulb className="w-5 h-5 text-[#C69738] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    BAHAGIAN B: Inovasi, Kreativiti & Penambahbaikan
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekod inovasi, projek kreatif, penambahbaikan proses kerja dan hasil inovasi.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userAccount.isAdmin && canEdit && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('innovation')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5" /> Edit Senarai Inovasi (Admin)
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddInnovation}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Inovasi
                  </button>
                )}
              </div>
            </div>

            {innovationList.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                Tiada rekod inovasi, kreativiti & penambahbaikan didaftarkan.
              </div>
            ) : (() => {
              const visibleInv = showAllInv
                ? innovationList
                : innovationList.slice(0, KEMASKINI_INITIAL_ROWS);
              return (
                <>
                  <div className="lg:hidden divide-y divide-slate-200">
                    {visibleInv.map((item, idx) => {
                      const isExpanded = Boolean(expandedRowIds[item.id]);
                      const kemaskiniLabel =
                        formatKemaskiniTimestamp(
                          item.updatedAt || record?.updatedAt || record?.createdAt
                        ) || '-';
                      return (
                        <div key={item.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-semibold text-[#9D741E]">{item.level}</span>
                              <span className="ml-1.5 font-mono-tabular text-slate-600">
                                ({item.year})
                              </span>
                            </div>
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() =>
                                setViewingDetail({
                                  title: item.projectName,
                                  onEdit: canEdit ? () => openEditInnovation(item) : undefined,
                                  fields: [
                                    { label: 'Nama Inovasi / Projek', value: item.projectName, fullWidth: true },
                                    { label: 'Peranan Pegawai', value: item.role },
                                    { label: 'Peringkat', value: item.level },
                                    { label: 'Tahun', value: item.year },
                                    { label: 'Pengiktirafan', value: item.recognition || 'Tidak Berkenaan', fullWidth: true },
                                    {
                                      label: 'Bukti',
                                      value:
                                        item.evidenceDriveFileId || item.evidenceUrl ? (
                                          <div className="flex flex-wrap items-center gap-3">
                                            {item.evidenceDriveFileId && (
                                              <button
                                                type="button"
                                                disabled={loadingPreviewId === item.evidenceDriveFileId}
                                                onClick={() =>
                                                  handleOpenPreview(item.evidenceDriveFileId!, item.projectName)
                                                }
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                                Preview
                                              </button>
                                            )}
                                            {item.evidenceUrl && (
                                              <a
                                                href={formatSafeExternalUrl(item.evidenceUrl)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                              >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                                Preview
                                              </a>
                                            )}
                                          </div>
                                        ) : (
                                          'Tiada'
                                        ),
                                      fullWidth: true,
                                    },
                                    { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                  ],
                                })
                              }
                              onEdit={() => openEditInnovation(item)}
                              onDelete={() => requestDelete('inv', item.id, item.projectName)}
                            />
                          </div>

                          <KemaskiniExpandableText
                            text={item.projectName}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                            }
                            maxChars={75}
                            className="font-semibold text-[#0B1F3B]"
                          />

                          <div className="text-slate-700">
                            <span className="text-slate-500">Peranan:</span> {item.role} ·{' '}
                            <span className="text-slate-500">Pengiktirafan:</span>{' '}
                            {item.recognition || 'Tidak Berkenaan'}
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            {item.evidenceDriveFileId && (
                              <button
                                type="button"
                                disabled={loadingPreviewId === item.evidenceDriveFileId}
                                onClick={() =>
                                  handleOpenPreview(item.evidenceDriveFileId!, item.projectName)
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Preview
                              </button>
                            )}
                            {item.evidenceUrl && (
                              <a
                                href={formatSafeExternalUrl(item.evidenceUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Preview
                              </a>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                            Kemaskini: {kemaskiniLabel}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden lg:block">
                    <table className="w-full table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[4%]" />
                        <col className="w-[22%]" />
                        <col className="w-[11%]" />
                        <col className="w-[10%]" />
                        <col className="w-[15%]" />
                        <col className="w-[7%]" />
                        <col className="w-[9%]" />
                        <col className="w-[12%]" />
                        <col className="w-[10%]" />
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                          <th className="py-2.5 px-2">Bil.</th>
                          <th className="py-2.5 px-2">Nama Inovasi / Projek</th>
                          <th className="py-2.5 px-2">Peranan</th>
                          <th className="py-2.5 px-2">Peringkat</th>
                          <th className="py-2.5 px-2">Pengiktirafan</th>
                          <th className="py-2.5 px-2">Tahun</th>
                          <th className="py-2.5 px-2">Bukti</th>
                          <th className="py-2.5 px-2">Kemaskini</th>
                          <th className="py-2.5 px-2 text-right">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {visibleInv.map((item, idx) => {
                          const isExpanded = Boolean(expandedRowIds[item.id]);
                          const kemaskiniLabel =
                            formatKemaskiniTimestamp(
                              item.updatedAt || record?.updatedAt || record?.createdAt
                            ) || '-';
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-2 font-mono-tabular text-slate-500 align-top">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-2 align-top">
                                <KemaskiniExpandableText
                                  text={item.projectName}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={55}
                                  className="font-semibold text-[#0B1F3B]"
                                />
                              </td>
                              <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                {item.role}
                              </td>
                              <td className="py-2.5 px-2 text-slate-700 align-top break-words">
                                {item.level}
                              </td>
                              <td className="py-2.5 px-2 text-slate-700 align-top">
                                <KemaskiniExpandableText
                                  text={item.recognition || 'Tidak Berkenaan'}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={45}
                                />
                              </td>
                              <td className="py-2.5 px-2 font-mono-tabular text-slate-700 align-top">
                                {item.year}
                              </td>
                              <td className="py-2.5 px-2 align-top">
                                <div className="flex flex-col items-start gap-1">
                                  {item.evidenceDriveFileId && (
                                    <button
                                      type="button"
                                      disabled={loadingPreviewId === item.evidenceDriveFileId}
                                      onClick={() =>
                                        handleOpenPreview(item.evidenceDriveFileId!, item.projectName)
                                      }
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                                    >
                                      <Eye className="w-3 h-3 shrink-0" />
                                      Preview
                                    </button>
                                  )}
                                  {item.evidenceUrl && (
                                    <a
                                      href={formatSafeExternalUrl(item.evidenceUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                                    >
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                      Preview
                                    </a>
                                  )}
                                  {!item.evidenceDriveFileId && !item.evidenceUrl && (
                                    <span className="text-slate-400">Tiada</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                                {kemaskiniLabel}
                              </td>
                              <td className="py-2.5 px-2 text-right align-top">
                                <KemaskiniIconActions
                                  canEdit={canEdit}
                                  onView={() =>
                                    setViewingDetail({
                                      title: item.projectName,
                                      onEdit: canEdit ? () => openEditInnovation(item) : undefined,
                                      fields: [
                                        { label: 'Nama Inovasi / Projek', value: item.projectName, fullWidth: true },
                                        { label: 'Peranan Pegawai', value: item.role },
                                        { label: 'Peringkat', value: item.level },
                                        { label: 'Tahun', value: item.year },
                                        { label: 'Pengiktirafan', value: item.recognition || 'Tidak Berkenaan', fullWidth: true },
                                        {
                                          label: 'Bukti',
                                          value:
                                            item.evidenceDriveFileId || item.evidenceUrl ? (
                                              <div className="flex flex-wrap items-center gap-3">
                                                {item.evidenceDriveFileId && (
                                                  <button
                                                    type="button"
                                                    disabled={loadingPreviewId === item.evidenceDriveFileId}
                                                    onClick={() =>
                                                      handleOpenPreview(item.evidenceDriveFileId!, item.projectName)
                                                    }
                                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                                  >
                                                    <Eye className="w-3.5 h-3.5" />
                                                    Preview
                                                  </button>
                                                )}
                                                {item.evidenceUrl && (
                                                  <a
                                                    href={formatSafeExternalUrl(item.evidenceUrl)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                                  >
                                                    <ExternalLink className="w-3.5 h-3.5" />
                                                    Preview
                                                  </a>
                                                )}
                                              </div>
                                            ) : (
                                              'Tiada'
                                            ),
                                          fullWidth: true,
                                        },
                                        { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                      ],
                                    })
                                  }
                                  onEdit={() => openEditInnovation(item)}
                                  onDelete={() => requestDelete('inv', item.id, item.projectName)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <KemaskiniPaginationFooter
                    totalCount={innovationList.length}
                    showAll={showAllInv}
                    onToggleShowAll={() => setShowAllInv((prev) => !prev)}
                    noun="rekod inovasi"
                  />
                </>
              );
            })()}
          </section>

          {/* BAHAGIAN C: LAIN-LAIN PENCAPAIAN / PENGIKTIRAFAN */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Sparkles className="w-5 h-5 text-[#C69738] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wide">
                    BAHAGIAN C: Lain-lain Pencapaian / Pengiktirafan
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Rekod pencapaian peribadi profesional, sukan, seni dan budaya, teknologi, keusahawanan, kesukarelawanan dan pencapaian khas.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {userAccount.isAdmin && canEdit && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('other')}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Edit Senarai Pencapaian Lain (Admin)
                  </button>
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={openAddOther}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Pencapaian Lain
                  </button>
                )}
              </div>
            </div>

            {otherList.length === 0 ? (
              <div className="py-8 px-4 text-center text-xs text-slate-500">
                Tiada rekod pencapaian atau pengiktirafan lain didaftarkan.
              </div>
            ) : (() => {
              const visibleOther = showAllOther
                ? otherList
                : otherList.slice(0, KEMASKINI_INITIAL_ROWS);
              return (
                <>
                  <div className="lg:hidden divide-y divide-slate-200">
                    {visibleOther.map((item, idx) => {
                      const isExpanded = Boolean(expandedRowIds[item.id]);
                      const kemaskiniLabel =
                        formatKemaskiniTimestamp(
                          item.updatedAt || record?.updatedAt || record?.createdAt
                        ) || '-';
                      return (
                        <div key={item.id} className="p-4 space-y-2 text-xs">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-mono-tabular text-slate-400 mr-1.5">
                                {idx + 1}.
                              </span>
                              <span className="font-semibold text-[#9D741E]">
                                {item.achievementType}
                              </span>
                              <span className="mx-1 text-slate-300">·</span>
                              <span className="text-slate-600">{item.level}</span>
                              <span className="ml-1.5 font-mono-tabular text-slate-600">
                                ({item.dateOrYear})
                              </span>
                            </div>
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() =>
                                setViewingDetail({
                                  title: item.title,
                                  onEdit: canEdit ? () => openEditOther(item) : undefined,
                                  fields: [
                                    { label: 'Nama Pencapaian', value: item.title, fullWidth: true },
                                    { label: 'Keterangan', value: item.description || '-', fullWidth: true },
                                    { label: 'Jenis Pencapaian', value: item.achievementType },
                                    { label: 'Peranan Pegawai', value: item.role },
                                    { label: 'Organisasi / Institusi', value: item.organization || '-' },
                                    { label: 'Peringkat', value: item.level },
                                    { label: 'Tahun', value: item.dateOrYear },
                                    {
                                      label: 'Bukti',
                                      value:
                                        item.evidenceDriveFileId || item.evidenceUrl ? (
                                          <div className="flex flex-wrap items-center gap-3">
                                            {item.evidenceDriveFileId && (
                                              <button
                                                type="button"
                                                disabled={loadingPreviewId === item.evidenceDriveFileId}
                                                onClick={() =>
                                                  handleOpenPreview(item.evidenceDriveFileId!, item.title)
                                                }
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                              >
                                                <Eye className="w-3.5 h-3.5" />
                                                Preview
                                              </button>
                                            )}
                                            {item.evidenceUrl && (
                                              <a
                                                href={formatSafeExternalUrl(item.evidenceUrl)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                              >
                                                <ExternalLink className="w-3.5 h-3.5" />
                                                Preview
                                              </a>
                                            )}
                                          </div>
                                        ) : (
                                          'Tiada'
                                        ),
                                      fullWidth: true,
                                    },
                                    { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                  ],
                                })
                              }
                              onEdit={() => openEditOther(item)}
                              onDelete={() => requestDelete('other', item.id, item.title)}
                            />
                          </div>

                          <KemaskiniExpandableText
                            text={[item.title, item.description].filter(Boolean).join('\n')}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                            }
                            maxChars={75}
                            className="font-semibold text-[#0B1F3B]"
                          />

                          <div className="text-slate-700">
                            <span className="text-slate-500">Peranan:</span> {item.role} ·{' '}
                            <span className="text-slate-500">Organisasi:</span>{' '}
                            {item.organization || '-'}
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            {item.evidenceDriveFileId && (
                              <button
                                type="button"
                                disabled={loadingPreviewId === item.evidenceDriveFileId}
                                onClick={() =>
                                  handleOpenPreview(item.evidenceDriveFileId!, item.title)
                                }
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Preview
                              </button>
                            )}
                            {item.evidenceUrl && (
                              <a
                                href={formatSafeExternalUrl(item.evidenceUrl)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Preview
                              </a>
                            )}
                          </div>

                          <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                            Kemaskini: {kemaskiniLabel}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden lg:block">
                    <table className="w-full table-fixed text-left border-collapse text-xs">
                      <colgroup>
                        <col className="w-[4%]" />
                        <col className="w-[18%]" />
                        <col className="w-[11%]" />
                        <col className="w-[10%]" />
                        <col className="w-[12%]" />
                        <col className="w-[9%]" />
                        <col className="w-[9%]" />
                        <col className="w-[8%]" />
                        <col className="w-[10%]" />
                        <col className="w-[9%]" />
                      </colgroup>
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[10px]">
                          <th className="py-2.5 px-1.5">Bil.</th>
                          <th className="py-2.5 px-1.5">Nama Pencapaian</th>
                          <th className="py-2.5 px-1.5">Jenis</th>
                          <th className="py-2.5 px-1.5">Peranan</th>
                          <th className="py-2.5 px-1.5">Organisasi</th>
                          <th className="py-2.5 px-1.5">Peringkat</th>
                          <th className="py-2.5 px-1.5">Tahun</th>
                          <th className="py-2.5 px-1.5">Bukti</th>
                          <th className="py-2.5 px-1.5">Kemaskini</th>
                          <th className="py-2.5 px-1.5 text-right">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 text-[11px]">
                        {visibleOther.map((item, idx) => {
                          const isExpanded = Boolean(expandedRowIds[item.id]);
                          const kemaskiniLabel =
                            formatKemaskiniTimestamp(
                              item.updatedAt || record?.updatedAt || record?.createdAt
                            ) || '-';
                          return (
                            <tr key={item.id} className="hover:bg-slate-50/60">
                              <td className="py-2.5 px-1.5 font-mono-tabular text-slate-500 align-top">
                                {idx + 1}.
                              </td>
                              <td className="py-2.5 px-1.5 align-top">
                                <KemaskiniExpandableText
                                  text={[item.title, item.description].filter(Boolean).join('\n')}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={45}
                                  className="font-semibold text-[#0B1F3B]"
                                />
                              </td>
                              <td className="py-2.5 px-1.5 text-slate-700 align-top break-words">
                                {item.achievementType}
                              </td>
                              <td className="py-2.5 px-1.5 text-slate-700 align-top break-words">
                                {item.role}
                              </td>
                              <td className="py-2.5 px-1.5 text-slate-700 align-top">
                                <KemaskiniExpandableText
                                  text={item.organization || '-'}
                                  expanded={isExpanded}
                                  onToggle={() =>
                                    setExpandedRowIds((prev) => toggleRowExpansion(prev, item.id))
                                  }
                                  maxChars={40}
                                />
                              </td>
                              <td className="py-2.5 px-1.5 text-slate-700 align-top break-words">
                                {item.level}
                              </td>
                              <td className="py-2.5 px-1.5 font-mono-tabular text-slate-700 align-top break-words">
                                {item.dateOrYear}
                              </td>
                              <td className="py-2.5 px-1.5 align-top">
                                <div className="flex flex-col items-start gap-1">
                                  {item.evidenceDriveFileId && (
                                    <button
                                      type="button"
                                      disabled={loadingPreviewId === item.evidenceDriveFileId}
                                      onClick={() =>
                                        handleOpenPreview(item.evidenceDriveFileId!, item.title)
                                      }
                                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                                    >
                                      <Eye className="w-3 h-3 shrink-0" />
                                      Preview
                                    </button>
                                  )}
                                  {item.evidenceUrl && (
                                    <a
                                      href={formatSafeExternalUrl(item.evidenceUrl)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                                    >
                                      <ExternalLink className="w-3 h-3 shrink-0" />
                                      Preview
                                    </a>
                                  )}
                                  {!item.evidenceDriveFileId && !item.evidenceUrl && (
                                    <span className="text-slate-400">Tiada</span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2.5 px-1.5 text-[10px] text-slate-500 font-mono-tabular align-top break-words">
                                {kemaskiniLabel}
                              </td>
                              <td className="py-2.5 px-1.5 text-right align-top">
                                <KemaskiniIconActions
                                  canEdit={canEdit}
                                  onView={() =>
                                    setViewingDetail({
                                      title: item.title,
                                      onEdit: canEdit ? () => openEditOther(item) : undefined,
                                      fields: [
                                        { label: 'Nama Pencapaian', value: item.title, fullWidth: true },
                                        { label: 'Keterangan', value: item.description || '-', fullWidth: true },
                                        { label: 'Jenis Pencapaian', value: item.achievementType },
                                        { label: 'Peranan Pegawai', value: item.role },
                                        { label: 'Organisasi / Institusi', value: item.organization || '-' },
                                        { label: 'Peringkat', value: item.level },
                                        { label: 'Tahun', value: item.dateOrYear },
                                        {
                                          label: 'Bukti',
                                          value:
                                            item.evidenceDriveFileId || item.evidenceUrl ? (
                                              <div className="flex flex-wrap items-center gap-3">
                                                {item.evidenceDriveFileId && (
                                                  <button
                                                    type="button"
                                                    disabled={loadingPreviewId === item.evidenceDriveFileId}
                                                    onClick={() =>
                                                      handleOpenPreview(item.evidenceDriveFileId!, item.title)
                                                    }
                                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                                  >
                                                    <Eye className="w-3.5 h-3.5" />
                                                    Preview
                                                  </button>
                                                )}
                                                {item.evidenceUrl && (
                                                  <a
                                                    href={formatSafeExternalUrl(item.evidenceUrl)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B1F3B] underline"
                                                  >
                                                    <ExternalLink className="w-3.5 h-3.5" />
                                                    Preview
                                                  </a>
                                                )}
                                              </div>
                                            ) : (
                                              'Tiada'
                                            ),
                                          fullWidth: true,
                                        },
                                        { label: 'Kemaskini Terakhir', value: kemaskiniLabel, fullWidth: true },
                                      ],
                                    })
                                  }
                                  onEdit={() => openEditOther(item)}
                                  onDelete={() => requestDelete('other', item.id, item.title)}
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  <KemaskiniPaginationFooter
                    totalCount={otherList.length}
                    showAll={showAllOther}
                    onToggleShowAll={() => setShowAllOther((prev) => !prev)}
                    noun="rekod pencapaian lain"
                  />
                </>
              );
            })()}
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

      {/* ========================================================= */}
      {/* MODAL BAHAGIAN A: APC                                     */}
      {/* ========================================================= */}
      {apcModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                {editingApcId ? 'Edit Rekod APC' : 'Tambah Rekod Anugerah Perkhidmatan Cemerlang (APC)'}
              </h3>
              <button
                type="button"
                onClick={() => setApcModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveApc} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Anugerah *</label>
                <select
                  required
                  value={apcPreset}
                  onChange={(e) => setApcPreset(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">--Pilih Nama Anugerah--</option>
                  {availableApcOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  {editingApcId && !availableApcOptions.includes(apcPreset) && apcPreset && apcPreset !== 'Lain-lain' && (
                    <option value={apcPreset}>{apcPreset}</option>
                  )}
                  {!availableApcOptions.includes('Lain-lain') && (
                    <option value="Lain-lain">Lain-lain (Nyatakan)</option>
                  )}
                </select>
                {apcPreset === 'Lain-lain' && (
                  <input
                    type="text"
                    required
                    value={apcCustomName}
                    onChange={(e) => setApcCustomName(e.target.value)}
                    placeholder="Contoh: APC Kali Kelima"
                    className="mt-2 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tahun Anugerah *</label>
                <select
                  required
                  value={apcYear}
                  onChange={(e) => setApcYear(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                >
                  <option value="">--Pilih Tahun--</option>
                  {apcYear && !YEAR_OPTIONS.includes(apcYear) && (
                    <option value={apcYear}>{apcYear}</option>
                  )}
                  {YEAR_OPTIONS.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Muat Naik Sijil APC *
                </label>
                {apcExistingDriveId && !apcFile && (
                  <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                    <span className="text-slate-700 truncate">
                      Sijil sedia ada: {apcExistingFileName || apcExistingDriveId}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleOpenPreview(apcExistingDriveId, 'Sijil APC')}
                      className="text-[#0B1F3B] font-semibold hover:underline shrink-0"
                    >
                      Preview
                    </button>
                  </div>
                )}
                <label className="flex items-center justify-center gap-2 px-3 py-2.5 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4 text-slate-500" />
                  <span className="text-slate-600">
                    {apcFile ? apcFile.name : 'Muat Naik Sijil APC (Wajib · PDF / JPG / PNG, maks 15MB)'}
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) => setApcFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              </div>

              {apcFormError && (
                <p className="text-xs text-red-600 font-medium">{apcFormError}</p>
              )}

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setApcModalOpen(false)}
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
                  {saving ? 'Menyimpan...' : 'Simpan APC'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL BAHAGIAN B: INOVASI                                 */}
      {/* ========================================================= */}
      {invModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                {editingInvId
                  ? 'Edit Rekod Inovasi'
                  : 'Tambah Inovasi, Kreativiti & Penambahbaikan'}
              </h3>
              <button
                type="button"
                onClick={() => setInvModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveInnovation} className="p-5 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Inovasi / Projek *
                  </label>
                  <input
                    type="text"
                    required
                    value={invName}
                    onChange={(e) => setInvName(e.target.value)}
                    placeholder="Contoh: Sistem Analitik Kepimpinan Digital"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Jenis Inovasi *</label>
                  <select
                    required
                    value={invType}
                    onChange={(e) => setInvType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Jenis Inovasi--</option>
                    {invType && !innovationTypeOptions.includes(invType) && (
                      <option value={invType}>{invType}</option>
                    )}
                    {innovationTypeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Peranan Pegawai *</label>
                  <select
                    required
                    value={invRole}
                    onChange={(e) => setInvRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Peranan Pegawai--</option>
                    {invRole && !innovationRoleOptions.includes(invRole) && (
                      <option value={invRole}>{invRole}</option>
                    )}
                    {innovationRoleOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Peringkat *</label>
                  <select
                    required
                    value={invLevel}
                    onChange={(e) => setInvLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Peringkat--</option>
                    {invLevel && !innovationLevelOptions.includes(invLevel) && (
                      <option value={invLevel}>{invLevel}</option>
                    )}
                    {innovationLevelOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={invYear}
                    onChange={(e) => setInvYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  >
                    <option value="">--Pilih Tahun--</option>
                    {invYear && !YEAR_OPTIONS.includes(invYear) && (
                      <option value={invYear}>{invYear}</option>
                    )}
                    {YEAR_OPTIONS.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Pengiktirafan (Anugerah / Pingat / Kedudukan atau Penyertaan)
                  </label>
                  <input
                    type="text"
                    value={invRecognition}
                    onChange={(e) => setInvRecognition(e.target.value)}
                    placeholder="Contoh: Pingat Emas KIK / Anugerah Inovasi KPM"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Pautan Bukti (URL jika ada)
                  </label>
                  <input
                    type="text"
                    value={invUrl}
                    onChange={(e) => setInvUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Muat Naik Bukti (Laporan / Gambar / Sijil) *
                  </label>
                  {invExistingDriveId && !invFile && (
                    <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                      <span className="text-slate-700 truncate">
                        Fail sedia ada: {invExistingFileName || invExistingDriveId}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(invExistingDriveId, invName || 'Bukti Inovasi')}
                        className="text-[#0B1F3B] font-semibold hover:underline shrink-0"
                      >
                        Preview
                      </button>
                    </div>
                  )}
                  <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                    <Upload className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-600">
                      {invFile ? invFile.name : 'Pilih fail bukti (Wajib · PDF / JPG / PNG, maks 15MB)'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => setInvFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {invFormError && (
                <p className="text-xs text-red-600 font-medium">{invFormError}</p>
              )}

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setInvModalOpen(false)}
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
                  {saving ? 'Menyimpan...' : 'Simpan Inovasi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL BAHAGIAN C: LAIN-LAIN PENCAPAIAN                    */}
      {/* ========================================================= */}
      {otherModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                {editingOtherId
                  ? 'Edit Lain-lain Pencapaian / Pengiktirafan'
                  : 'Tambah Lain-lain Pencapaian / Pengiktirafan'}
              </h3>
              <button
                type="button"
                onClick={() => setOtherModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveOther} className="p-5 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    1. Nama Pencapaian *
                  </label>
                  <input
                    type="text"
                    required
                    value={othTitle}
                    onChange={(e) => setOthTitle(e.target.value)}
                    placeholder="Nama atau tajuk pencapaian"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    2. Jenis Pencapaian *
                  </label>
                  <select
                    required
                    value={othType}
                    onChange={(e) => setOthType(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Jenis Pencapaian--</option>
                    {othType && !otherTypeOptions.includes(othType) && (
                      <option value={othType}>{othType}</option>
                    )}
                    {otherTypeOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    3. Keterangan Pencapaian
                  </label>
                  <textarea
                    rows={2}
                    value={othDesc}
                    onChange={(e) => setOthDesc(e.target.value)}
                    placeholder="Huraian ringkas tentang pencapaian"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    4. Peranan Pegawai *
                  </label>
                  <select
                    required
                    value={othRole}
                    onChange={(e) => setOthRole(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Peranan Pegawai--</option>
                    {othRole && !otherRoleOptions.includes(othRole) && (
                      <option value={othRole}>{othRole}</option>
                    )}
                    {otherRoleOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    5. Organisasi / Institusi
                  </label>
                  <input
                    type="text"
                    value={othOrg}
                    onChange={(e) => setOthOrg(e.target.value)}
                    placeholder="Nama organisasi atau institusi berkaitan"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">6. Peringkat *</label>
                  <select
                    required
                    value={othLevel}
                    onChange={(e) => setOthLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Peringkat--</option>
                    {othLevel && !otherLevelOptions.includes(othLevel) && (
                      <option value={othLevel}>{othLevel}</option>
                    )}
                    {otherLevelOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    7. Tahun *
                  </label>
                  <select
                    required
                    value={othDateOrYear}
                    onChange={(e) => setOthDateOrYear(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white font-mono-tabular"
                  >
                    <option value="">--Pilih Tahun--</option>
                    {othDateOrYear && !otherYearOptions.includes(othDateOrYear) && (
                      <option value={othDateOrYear}>{othDateOrYear}</option>
                    )}
                    {otherYearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    8. Bukti Pencapaian (Pautan URL &amp; Muat Naik Dokumen) *
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Wajib isi salah satu: Pautan URL atau Muat Naik Dokumen (disyorkan isi kedua-duanya sekali jika ada).
                  </p>
                  <input
                    type="text"
                    value={othUrl}
                    onChange={(e) => setOthUrl(e.target.value)}
                    placeholder="Pautan URL (cth: https://...)"
                    className="mb-2 w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                  {othExistingDriveId && !othFile && (
                    <div className="mb-2 flex items-center justify-between gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                      <span className="text-slate-700 truncate">
                        Fail sedia ada: {othExistingFileName || othExistingDriveId}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleOpenPreview(othExistingDriveId, othTitle || 'Bukti Pencapaian')
                        }
                        className="text-[#0B1F3B] font-semibold hover:underline shrink-0"
                      >
                        Preview
                      </button>
                    </div>
                  )}
                  <label className="flex items-center justify-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                    <Upload className="w-4 h-4 text-slate-500" />
                    <span className="text-slate-600">
                      {othFile ? othFile.name : 'Muat naik Sijil / Surat / Gambar / Dokumen'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png"
                      onChange={(e) => setOthFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {othFormError && (
                <p className="text-xs text-red-600 font-medium">{othFormError}</p>
              )}

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setOtherModalOpen(false)}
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
                  {saving ? 'Menyimpan...' : 'Simpan Pencapaian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Certificate / Evidence Preview Modal */}
      {previewModal && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl max-w-4xl w-full h-[92dvh] sm:h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[#0B1F3B] truncate">{previewModal.title}</h3>
              <button
                type="button"
                onClick={() => {
                  if (previewModal.blobUrl) URL.revokeObjectURL(previewModal.blobUrl);
                  setPreviewModal(null);
                }}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg touch-manipulation"
                aria-label="Tutup paparan bukti"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(previewModal.mimeType || '').toLowerCase().includes('pdf') ||
            (previewModal.fileName || '').toLowerCase().endsWith('.pdf') ||
            (previewModal.title || '').toLowerCase().endsWith('.pdf') ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <PdfPreviewViewer
                  blobUrl={previewModal.blobUrl}
                  title={previewModal.title}
                  fileName={previewModal.fileName}
                />
              </div>
            ) : (
              <div className="flex-1 bg-slate-100 p-3 sm:p-4 flex items-center justify-center overflow-auto">
                <img
                  src={previewModal.blobUrl}
                  alt={previewModal.title}
                  className="max-w-full max-h-full object-contain rounded-lg shadow"
                />
              </div>
            )}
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
