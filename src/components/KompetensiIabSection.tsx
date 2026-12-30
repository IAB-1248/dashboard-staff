import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  Check,
  CheckCircle2,
  Edit3,
  Eye,
  FileText,
  Lock,
  Plus,
  Save,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AdminCatalogModal } from './AdminCatalogModal';
import { ConfirmDialog } from './ConfirmDialog';
import {
  KEMASKINI_INITIAL_ROWS,
  KemaskiniExpandableText,
  KemaskiniIconActions,
  KemaskiniPaginationFooter,
  KemaskiniRecordDetailModal,
  toggleRowExpansion,
} from './KemaskiniTableControls';
import { PdfPreviewViewer } from './PdfPreviewViewer';
import { useToast } from './Toast';
import { auth } from '../lib/firebase';
import {
  DEFAULT_IAB_MODULES,
  DEFAULT_PUBLICATION_YEARS,
  IAB_CERT_DEFINITIONS,
  IAB_MODULE_CONTRIBUTIONS,
  buildSafeDriveFilePrefix,
  formatKemaskiniTimestamp,
} from '../lib/constants';
import {
  deleteDriveFileApi,
  fetchDriveFileBlob,
  uploadFileToDriveApi,
} from '../services/apiClient';
import {
  makeRecordId,
  saveCertificateMetadata,
  saveIabCompetencies,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  IabCertItem,
  IabCertKey,
  IabCertStatus,
  IabCompetencyRecord,
  IabModuleContribution,
  IabModuleContributionRole,
  SystemSetting,
} from '../types/iab';

interface KompetensiIabSectionProps {
  staffId: string;
  uid: string;
  centerId: string;
  departmentId: string;
  staffName: string;
  staffEmail?: string;
  record: IabCompetencyRecord | null;
  canEdit: boolean;
  isAdmin: boolean;
  sysSettings: SystemSetting | null;
  onRecordSaved: (next: IabCompetencyRecord) => void;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

const MAX_CERT_SIZE_MB = 15;
const ALLOWED_CERT_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

function buildDefaultCerts(
  existing?: IabCertItem[],
  defaultYear = String(new Date().getFullYear())
): IabCertItem[] {
  const byKey = new Map((existing || []).map((c) => [c.key, c]));
  return IAB_CERT_DEFINITIONS.map((def) => {
    const found = byKey.get(def.key);
    const status: IabCertStatus = found?.status === 'Ada' ? 'Ada' : 'Tiada';
    return {
      key: def.key,
      label: def.label,
      status,
      passYear: status === 'Ada' ? String(found?.passYear || '').trim() || defaultYear : defaultYear,
      driveFileId: status === 'Ada' ? String(found?.driveFileId || '').trim() : '',
      fileName: status === 'Ada' ? String(found?.fileName || '').trim() : '',
      mimeType: status === 'Ada' ? String(found?.mimeType || '').trim() : '',
      certificateId: status === 'Ada' ? String(found?.certificateId || '').trim() : '',
      updatedAt: found?.updatedAt,
    };
  });
}

export const KompetensiIabSection: React.FC<KompetensiIabSectionProps> = ({
  staffId,
  uid,
  centerId,
  departmentId,
  staffName,
  staffEmail,
  record,
  canEdit,
  isAdmin,
  sysSettings,
  onRecordSaved,
  onSystemSettingsUpdated,
}) => {
  const { showToast } = useToast();
  const currentYear = String(new Date().getFullYear());

  const [certs, setCerts] = useState<IabCertItem[]>(() =>
    buildDefaultCerts(record?.certifications, currentYear)
  );
  const [modules, setModules] = useState<IabModuleContribution[]>(() => record?.modules || []);
  const [saving, setSaving] = useState(false);

  // Bahagian A edit popup modal state
  const [partAModalOpen, setPartAModalOpen] = useState(false);

  // Pending file uploads & file preview state for Bahagian A
  const [pendingFiles, setPendingFiles] = useState<Partial<Record<IabCertKey, File>>>({});
  const [uploadingCerts, setUploadingCerts] = useState(false);
  const [loadingPreviewKey, setLoadingPreviewKey] = useState<IabCertKey | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{
    title: string;
    blobUrl: string;
    mimeType: string;
    fileName: string;
  } | null>(null);

  // Module popup modal state
  const [showModModal, setShowModModal] = useState(false);
  const [editingModId, setEditingModId] = useState<string | null>(null);
  const [modName, setModName] = useState('');
  const [modYear, setModYear] = useState('');
  const [modContribution, setModContribution] = useState<IabModuleContributionRole>('');
  const [modActiveStatus, setModActiveStatus] = useState<'' | 'Aktif' | 'Tidak Aktif'>('');

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<IabModuleContribution | null>(null);

  // Admin module list editor modal
  const [showAdminListModal, setShowAdminListModal] = useState(false);
  const [newAdminModule, setNewAdminModule] = useState('');
  const [editingAdminModIdx, setEditingAdminModIdx] = useState<number | null>(null);
  const [editingAdminModVal, setEditingAdminModVal] = useState('');
  const [savingAdminList, setSavingAdminList] = useState(false);

  // Admin Sumbangan list editor modal
  const [showContribCatalogModal, setShowContribCatalogModal] = useState(false);
  const [savingContribList, setSavingContribList] = useState(false);
  const [showAllModules, setShowAllModules] = useState(false);
  const [expandedModRows, setExpandedModRows] = useState<Record<string, boolean>>({});
  const [viewingMod, setViewingMod] = useState<IabModuleContribution | null>(null);

  useEffect(() => {
    setCerts(buildDefaultCerts(record?.certifications, currentYear));
    setModules(record?.modules || []);
    setPendingFiles({});
  }, [record, staffId, currentYear]);

  useEffect(() => {
    return () => {
      if (previewDoc?.blobUrl) {
        URL.revokeObjectURL(previewDoc.blobUrl);
      }
    };
  }, [previewDoc]);

  const moduleOptions =
    sysSettings?.iabModules && sysSettings.iabModules.length > 0
      ? sysSettings.iabModules
      : DEFAULT_IAB_MODULES;

  const contributionOptions = useMemo(() => {
    if (sysSettings?.iabModuleContributions && sysSettings.iabModuleContributions.length > 0) {
      return sysSettings.iabModuleContributions;
    }
    return IAB_MODULE_CONTRIBUTIONS;
  }, [sysSettings?.iabModuleContributions]);

  const yearOptions = useMemo(() => {
    if (sysSettings?.publicationYears && sysSettings.publicationYears.length > 0) {
      return sysSettings.publicationYears;
    }
    return DEFAULT_PUBLICATION_YEARS.includes(currentYear)
      ? DEFAULT_PUBLICATION_YEARS
      : [...DEFAULT_PUBLICATION_YEARS, currentYear].sort();
  }, [sysSettings?.publicationYears, currentYear]);

  const recordUpdatedAt = record?.updatedAt || record?.createdAt || null;

  const isPrerequisiteMet = (key: IabCertKey, list: IabCertItem[]): boolean => {
    const def = IAB_CERT_DEFINITIONS.find((d) => d.key === key);
    if (!def?.requires || def.requires.length === 0) return true;
    const statusByKey = new Map(list.map((c) => [c.key, c.status]));
    return def.requires.every((reqKey) => statusByKey.get(reqKey) === 'Ada');
  };

  const applyCertCascade = (nextList: IabCertItem[]): IabCertItem[] => {
    const clone = nextList.map((c) => ({ ...c }));
    const getStatus = (k: IabCertKey) => clone.find((c) => c.key === k)?.status === 'Ada';
    const clearItem = (k: IabCertKey) => {
      const target = clone.find((c) => c.key === k);
      if (target) {
        target.status = 'Tiada';
        target.passYear = currentYear;
        target.driveFileId = '';
        target.fileName = '';
        target.mimeType = '';
        target.certificateId = '';
      }
    };
    if (!getStatus('certifiedCoach')) clearItem('certifiedMasterCoach');
    if (!getStatus('certifiedTrainer')) clearItem('certifiedMasterTrainer');
    const allFive =
      getStatus('certifiedCoach') &&
      getStatus('certifiedMasterCoach') &&
      getStatus('certifiedTrainer') &&
      getStatus('certifiedMasterTrainer') &&
      getStatus('certifiedAccessor');
    if (!allFive) clearItem('konsultanIab');
    return clone;
  };

  const handleCertStatusChange = (key: IabCertKey, status: IabCertStatus) => {
    if (!canEdit) return;
    if (status === 'Ada' && !isPrerequisiteMet(key, certs)) {
      const def = IAB_CERT_DEFINITIONS.find((d) => d.key === key);
      showToast('error', `Prasyarat tidak dipenuhi untuk ${def?.label || key}.`);
      return;
    }
    const updated = certs.map((c) =>
      c.key === key
        ? {
            ...c,
            status,
            passYear: c.passYear || currentYear,
            ...(status === 'Tiada'
              ? { driveFileId: '', fileName: '', mimeType: '', certificateId: '' }
              : {}),
          }
        : c
    );
    const cascaded = applyCertCascade(updated);
    setCerts(cascaded);
    setPendingFiles((prev) => {
      const next = { ...prev };
      for (const c of cascaded) {
        if (c.status === 'Tiada') {
          delete next[c.key];
        }
      }
      return next;
    });
  };

  const handleCertYearChange = (key: IabCertKey, passYear: string) => {
    if (!canEdit) return;
    setCerts((prev) => prev.map((c) => (c.key === key ? { ...c, passYear } : c)));
  };

  const handleSelectCertFile = (key: IabCertKey, file: File | null) => {
    if (!canEdit || !file) return;
    const isPdfByExt = file.name.toLowerCase().endsWith('.pdf');
    if (!ALLOWED_CERT_TYPES.includes(file.type) && !isPdfByExt) {
      showToast('error', 'Format fail tidak disokong. Sila muat naik fail PDF, JPG atau PNG sahaja.');
      return;
    }
    if (file.size > MAX_CERT_SIZE_MB * 1024 * 1024) {
      showToast('error', `Saiz fail melebihi had ${MAX_CERT_SIZE_MB} MB.`);
      return;
    }
    setPendingFiles((prev) => ({ ...prev, [key]: file }));
  };

  const handleClearCertFile = (key: IabCertKey) => {
    if (!canEdit) return;
    setPendingFiles((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setCerts((prev) =>
      prev.map((c) =>
        c.key === key
          ? { ...c, driveFileId: '', fileName: '', mimeType: '', certificateId: '' }
          : c
      )
    );
  };

  const handlePreviewCertFile = async (item: IabCertItem) => {
    const pending = pendingFiles[item.key];
    if (pending) {
      const blobUrl = URL.createObjectURL(pending);
      setPreviewDoc({
        title: `${item.label} — ${pending.name}`,
        blobUrl,
        mimeType: pending.type || (pending.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/png'),
        fileName: pending.name,
      });
      return;
    }

    if (!item.driveFileId) return;
    setLoadingPreviewKey(item.key);
    try {
      const res = await fetchDriveFileBlob(item.driveFileId, false);
      const resolvedName = item.fileName || res.fileName || item.label;
      const resolvedMime =
        item.mimeType && item.mimeType !== 'application/octet-stream'
          ? item.mimeType
          : res.mimeType || (resolvedName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
      setPreviewDoc({
        title: `${item.label} — ${resolvedName}`,
        blobUrl: res.blobUrl,
        mimeType: resolvedMime,
        fileName: resolvedName,
      });
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal membuka pratonton fail sijil daripada Google Drive.');
    } finally {
      setLoadingPreviewKey(null);
    }
  };

  const closePreview = () => {
    if (previewDoc?.blobUrl) URL.revokeObjectURL(previewDoc.blobUrl);
    setPreviewDoc(null);
  };

  const persistRecord = async (
    nextCerts: IabCertItem[],
    nextModules: IabModuleContribution[],
    toastMsg: string
  ) => {
    setSaving(true);
    try {
      const saved = await saveIabCompetencies({
        staffId,
        uid,
        centerId,
        departmentId,
        certifications: nextCerts,
        modules: nextModules,
      });
      onRecordSaved(saved);
      showToast('success', toastMsg);
      return true;
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal menyimpan rekod Kompetensi IAB.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const missingProofCerts = certs.filter(
    (c) => c.status === 'Ada' && !c.driveFileId && !pendingFiles[c.key]
  );
  const canSavePartA = missingProofCerts.length === 0;

  const openPartAModal = () => {
    if (!canEdit) return;
    setCerts(buildDefaultCerts(record?.certifications, currentYear));
    setPendingFiles({});
    setPartAModalOpen(true);
  };

  const closePartAModal = () => {
    if (saving || uploadingCerts) return;
    setCerts(buildDefaultCerts(record?.certifications, currentYear));
    setPendingFiles({});
    setPartAModalOpen(false);
  };

  const handleSavePartA = async () => {
    if (missingProofCerts.length > 0) {
      showToast(
        'error',
        `Sila muat naik fail bukti sijil sebelum menyimpan: ${missingProofCerts.map((c) => c.label).join(', ')}.`
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const prevByKey = new Map((record?.certifications || []).map((c) => [c.key, c]));

    const keysToUpload = certs
      .filter((c) => c.status === 'Ada' && Boolean(pendingFiles[c.key]))
      .map((c) => c.key);

    if (keysToUpload.length === 0) {
      const stampedCerts = certs.map((c) => {
        const prev = prevByKey.get(c.key);
        const changed =
          !prev ||
          prev.status !== c.status ||
          (c.status === 'Ada' &&
            ((prev.passYear || '') !== (c.passYear || '') ||
              (prev.driveFileId || '') !== (c.driveFileId || '') ||
              (prev.fileName || '') !== (c.fileName || '')));
        return changed ? { ...c, updatedAt: nowIso } : { ...c, updatedAt: prev?.updatedAt || c.updatedAt };
      });
      const ok = await persistRecord(
        stampedCerts,
        modules,
        'Rekod Bahagian A (Pensijilan IAB) berjaya disimpan.'
      );
      if (ok) {
        setCerts(stampedCerts);
        setPartAModalOpen(false);
      }
      return;
    }

    setUploadingCerts(true);
    const uploadedDriveIds: string[] = [];
    try {
      const nextCerts = certs.map((c) => ({ ...c }));
      const filePrefix = buildSafeDriveFilePrefix(staffName, staffEmail, staffId);
      const actorUid = auth.currentUser?.uid || uid || '';
      const effectiveUid = uid || actorUid;

      for (const key of keysToUpload) {
        const file = pendingFiles[key];
        const target = nextCerts.find((c) => c.key === key);
        if (!file || !target) continue;

        const uploadRes = await uploadFileToDriveApi({
          file,
          fileName: `${filePrefix}_IAB_${key}_${file.name}`,
          staffId,
          staffName,
          staffEmail,
          category: 'Sijil Kompetensi',
        });
        uploadedDriveIds.push(uploadRes.fileId);

        const certId = makeRecordId('CERT');
        if (effectiveUid && actorUid) {
          await saveCertificateMetadata(
            {
              id: certId,
              staffId,
              uid: effectiveUid,
              centerId,
              departmentId,
              title: `${target.label} (${target.passYear || currentYear})`,
              category: 'Sijil Kompetensi',
              certificateDate: `${target.passYear || currentYear}-01-01`,
              driveFileId: uploadRes.fileId,
              driveFolderId: uploadRes.folderId,
              fileName: uploadRes.fileName,
              mimeType: uploadRes.mimeType,
              fileSize: uploadRes.size,
              uploadedBy: actorUid,
              status: 'active',
            },
            true
          ).catch(() => {});
        }

        target.driveFileId = uploadRes.fileId;
        target.fileName = uploadRes.fileName;
        target.mimeType = uploadRes.mimeType;
        target.certificateId = certId;
        target.updatedAt = nowIso;
      }

      const stampedNextCerts = nextCerts.map((c) => {
        if (keysToUpload.includes(c.key)) return { ...c, updatedAt: nowIso };
        const prev = prevByKey.get(c.key);
        const changed =
          !prev ||
          prev.status !== c.status ||
          (c.status === 'Ada' &&
            ((prev.passYear || '') !== (c.passYear || '') ||
              (prev.driveFileId || '') !== (c.driveFileId || '') ||
              (prev.fileName || '') !== (c.fileName || '')));
        return changed ? { ...c, updatedAt: nowIso } : { ...c, updatedAt: prev?.updatedAt || c.updatedAt };
      });

      const ok = await persistRecord(
        stampedNextCerts,
        modules,
        'Rekod dan fail sijil Bahagian A (Pensijilan IAB) berjaya disimpan.'
      );
      if (ok) {
        setCerts(stampedNextCerts);
        setPendingFiles({});
        setPartAModalOpen(false);
      } else {
        for (const fileId of uploadedDriveIds) {
          await deleteDriveFileApi(fileId, true).catch(() => {});
        }
      }
    } catch (err: any) {
      for (const fileId of uploadedDriveIds) {
        await deleteDriveFileApi(fileId, true).catch(() => {});
      }
      showToast('error', err?.message || 'Muat naik fail sijil Bahagian A gagal.');
    } finally {
      setUploadingCerts(false);
    }
  };

  const openAddModModal = () => {
    setEditingModId(null);
    setModName('');
    setModYear('');
    setModContribution('');
    setModActiveStatus('');
    setShowModModal(true);
  };

  const openEditModModal = (m: IabModuleContribution) => {
    setEditingModId(m.id);
    setModName(m.moduleName);
    setModYear(m.year);
    setModContribution(m.contribution);
    setModActiveStatus(m.activeStatus);
    setShowModModal(true);
  };

  const handleSaveModuleModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modName.trim() || !modYear.trim() || !modActiveStatus || !modContribution.trim()) {
      showToast('error', 'Sila lengkapkan Nama Modul, Tahun, Status Aktif dan Sumbangan.');
      return;
    }
    const nextItem: IabModuleContribution = {
      id: editingModId || makeRecordId('MOD'),
      moduleName: modName.trim(),
      year: modYear.trim(),
      contribution: modContribution,
      activeStatus: modActiveStatus as 'Aktif' | 'Tidak Aktif',
      updatedAt: new Date().toISOString(),
    };
    const nextModules = editingModId
      ? modules.map((m) => (m.id === editingModId ? nextItem : m))
      : [...modules, nextItem];
    setModules(nextModules);
    setShowModModal(false);
    await persistRecord(
      certs,
      nextModules,
      'Rekod modul IAB berjaya disimpan.'
    );
  };

  const handleConfirmDeleteModule = async () => {
    if (!deleteTarget) return;
    const nextModules = modules.filter((m) => m.id !== deleteTarget.id);
    setModules(nextModules);
    setDeleteTarget(null);
    await persistRecord(certs, nextModules, 'Rekod modul telah dipadam.');
  };

  const handleUpdateAdminModules = async (updatedList: string[]): Promise<boolean> => {
    if (!isAdmin) return false;
    const cleaned = Array.from(new Set(updatedList.map((s) => s.trim()).filter(Boolean)));
    if (cleaned.length === 0) {
      showToast('error', 'Senarai Modul IAB mesti mengandungi sekurang-kurangnya satu modul.');
      return false;
    }
    setSavingAdminList(true);
    try {
      await saveSystemSettings({
        iabModules: cleaned,
      });
      await onSystemSettingsUpdated?.();
      showToast('success', 'Senarai Modul IAB berjaya dikemas kini.');
      return true;
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal mengemas kini senarai Modul IAB.');
      return false;
    } finally {
      setSavingAdminList(false);
    }
  };

  const handleSaveAdminContributions = async (updatedByKey: Record<string, string[]>) => {
    if (!isAdmin) return;
    const cleaned = Array.from(
      new Set((updatedByKey.contributions || []).map((s) => s.trim()).filter(Boolean))
    );
    if (cleaned.length === 0) {
      showToast('error', 'Senarai Sumbangan mesti mengandungi sekurang-kurangnya satu pilihan.');
      return;
    }
    setSavingContribList(true);
    try {
      await saveSystemSettings({
        iabModuleContributions: cleaned,
      });
      await onSystemSettingsUpdated?.();
      if (showModModal && !editingModId && modContribution && !cleaned.includes(modContribution)) {
        setModContribution(cleaned[0]);
      }
      showToast('success', 'Senarai Sumbangan berjaya dikemas kini.');
      setShowContribCatalogModal(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal mengemas kini senarai Sumbangan.');
    } finally {
      setSavingContribList(false);
    }
  };

  const certGroups: Array<{ title: string; group: 'Coach' | 'Trainer' | 'Assessor' | 'Konsultan' }> = [
    { title: '1. Laluan Kejurulatihan (Coach)', group: 'Coach' },
    { title: '2. Laluan Latihan (Trainer)', group: 'Trainer' },
    { title: '3. Laluan Penilaian (Assessor)', group: 'Assessor' },
    { title: '4. Laluan Perundingan (Konsultan)', group: 'Konsultan' },
  ];

  const adaCount = certs.filter((c) => c.status === 'Ada').length;

  return (
    <div className="space-y-6">
      {/* BAHAGIAN A */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#C69738]">
              Kompetensi IAB · {staffName}
            </p>
            <h2 className="text-base font-bold text-[#0B1F3B] mt-0.5 flex items-center gap-2">
              <Award className="w-5 h-5 text-[#0B1F3B]" />
              BAHAGIAN A: Pensijilan Profesional IAB &amp; Prasyarat
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Status pensijilan dan tahun lulus bagi laluan Coach, Trainer, Accessor dan Konsultan IAB ({adaCount}/6 diperakui).
            </p>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openPartAModal}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Kemaskini Bahagian A
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {certGroups.map((grp) => {
            const defs = IAB_CERT_DEFINITIONS.filter((d) => d.group === grp.group);
            return (
              <div key={grp.group} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40">
                <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-[#0B1F3B] uppercase tracking-wide">{grp.title}</h3>
                </div>
                <div className="divide-y divide-slate-200 bg-white">
                  {defs.map((def, idx) => {
                    const item = certs.find((c) => c.key === def.key) || {
                      key: def.key,
                      label: def.label,
                      status: 'Tiada' as const,
                      passYear: currentYear,
                    };
                    const prereqOk = isPrerequisiteMet(def.key, certs);
                    const hasAnyFile = Boolean(item.driveFileId);
                    const displayFileName = item.fileName || '';
                    return (
                      <div key={def.key} className="p-4 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs font-bold text-slate-400 tabular-nums">{idx + 1}.</span>
                              <span className="text-sm font-semibold text-[#0B1F3B]">{def.label}</span>
                              {item.status === 'Ada' && (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                              )}
                              {!prereqOk && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                                  <Lock className="w-3 h-3" />
                                  Perlu prasyarat
                                </span>
                              )}
                            </div>
                            {def.prerequisiteLabel && (
                              <p className="text-[11px] text-slate-500 mt-0.5 italic">
                                ({def.prerequisiteLabel})
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div>
                              <label className="sr-only">Status {def.label}</label>
                              <select
                                disabled
                                value={item.status}
                                className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-slate-100 text-[#0B1F3B] disabled:text-slate-600"
                              >
                                <option value="Tiada">Tiada</option>
                                <option value="Ada">Ada</option>
                              </select>
                            </div>

                            <div className="w-28">
                              <label className="sr-only">Tahun Lulus {def.label}</label>
                              <select
                                disabled
                                value={item.passYear || currentYear}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-slate-100 tabular-nums disabled:text-slate-600"
                              >
                                {item.passYear && !yearOptions.includes(item.passYear) && (
                                  <option value={item.passYear}>{item.passYear}</option>
                                )}
                                {yearOptions.map((y) => (
                                  <option key={y} value={y}>
                                    {y}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>

                        {(item.status === 'Ada' || hasAnyFile) && (
                          <div
                            className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                              hasAnyFile
                                ? 'bg-slate-50 border-slate-200'
                                : 'bg-amber-50/70 border-amber-300'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  hasAnyFile ? 'text-[#0B1F3B]' : 'text-amber-600'
                                }`}
                              />
                              {hasAnyFile ? (
                                <span className="text-slate-700 font-medium truncate">
                                  {displayFileName || 'Fail sijil dimuat naik'}
                                </span>
                              ) : (
                                <span className="text-amber-800 font-medium">
                                  Belum ada fail bukti sijil dimuat naik
                                </span>
                              )}
                            </div>

                            {hasAnyFile && (
                              <button
                                type="button"
                                onClick={() => handlePreviewCertFile(item)}
                                disabled={loadingPreviewKey === def.key}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-md disabled:opacity-50 shrink-0"
                              >
                                <Eye className="w-3 h-3" />
                                {loadingPreviewKey === def.key ? 'Membuka...' : 'Pratonton'}
                              </button>
                            )}
                          </div>
                        )}
                        <div className="flex justify-end pt-0.5 text-[11px] text-slate-500 font-mono-tabular">
                          Kemaskini:{' '}
                          {formatKemaskiniTimestamp(
                            item.updatedAt || (item.status === 'Ada' ? recordUpdatedAt : null)
                          ) || '-'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* BAHAGIAN B */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3B] flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#0B1F3B]" />
              BAHAGIAN B: PENGGUBAL / PEMBANGUN MODUL / CPD
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Senarai sumbangan pembangunan modul latihan dan program CPD IAB.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setShowAdminListModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Edit Senarai Modul (Admin)
                </button>
                <button
                  type="button"
                  onClick={() => setShowContribCatalogModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg whitespace-nowrap"
                >
                  <Settings className="w-3.5 h-3.5" />
                  Edit Senarai Sumbangan (Admin)
                </button>
              </>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={openAddModModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tambah
              </button>
            )}
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          {modules.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-500">
              Tiada rekod penggubal/pembangun modul direkodkan lagi.
            </div>
          ) : (
            (() => {
              const visibleModules = showAllModules
                ? modules
                : modules.slice(0, KEMASKINI_INITIAL_ROWS);
              return (
                <>
                  <div className="lg:hidden divide-y divide-slate-100">
                    {visibleModules.map((m, idx) => (
                      <div key={m.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-[11px] text-slate-500 font-semibold">
                              <span className="tabular-nums">#{idx + 1}</span>
                              <span>·</span>
                              <span className="tabular-nums">Tahun {m.year}</span>
                              <span>·</span>
                              <span
                                className={
                                  m.activeStatus === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'
                                }
                              >
                                {m.activeStatus}
                              </span>
                            </div>
                            <div className="mt-1 font-semibold text-sm text-[#0B1F3B]">
                              <KemaskiniExpandableText
                                text={m.moduleName}
                                expanded={Boolean(expandedModRows[`${m.id}-mod`])}
                                onToggle={() =>
                                  setExpandedModRows((prev) =>
                                    toggleRowExpansion(prev, `${m.id}-mod`)
                                  )
                                }
                                maxChars={65}
                              />
                            </div>
                          </div>
                          <KemaskiniIconActions
                            onView={() => setViewingMod(m)}
                            canEdit={canEdit}
                            onEdit={() => openEditModModal(m)}
                            onDelete={() => setDeleteTarget(m)}
                          />
                        </div>
                        <div className="text-xs text-slate-700">
                          <span className="font-semibold text-slate-500">Sumbangan: </span>
                          <KemaskiniExpandableText
                            text={m.contribution}
                            expanded={Boolean(expandedModRows[`${m.id}-contrib`])}
                            onToggle={() =>
                              setExpandedModRows((prev) =>
                                toggleRowExpansion(prev, `${m.id}-contrib`)
                              )
                            }
                            maxChars={60}
                            className="font-medium text-slate-800 inline"
                          />
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tabular">
                          Kemaskini: {formatKemaskiniTimestamp(m.updatedAt || recordUpdatedAt) || '-'}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden lg:block">
                    <table className="w-full table-fixed text-sm text-left">
                      <colgroup>
                        <col className="w-[5%]" />
                        <col className="w-[33%]" />
                        <col className="w-[8%]" />
                        <col className="w-[20%]" />
                        <col className="w-[10%]" />
                        <col className="w-[13%]" />
                        <col className="w-[11%]" />
                      </colgroup>
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-600">
                        <tr>
                          <th className="px-3 py-3 font-bold">Bil.</th>
                          <th className="px-3 py-3 font-bold">Nama Modul</th>
                          <th className="px-3 py-3 font-bold">Tahun</th>
                          <th className="px-3 py-3 font-bold">Sumbangan</th>
                          <th className="px-3 py-3 font-bold">Status Aktif</th>
                          <th className="px-3 py-3 font-bold">Kemaskini</th>
                          <th className="px-3 py-3 font-bold text-right">Tindakan</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleModules.map((m, idx) => (
                          <tr key={m.id} className="hover:bg-slate-50/70">
                            <td className="px-3 py-3 text-slate-500 font-semibold tabular-nums align-top">
                              {idx + 1}.
                            </td>
                            <td className="px-3 py-3 font-semibold text-[#0B1F3B] align-top">
                              <KemaskiniExpandableText
                                text={m.moduleName}
                                expanded={Boolean(expandedModRows[`${m.id}-mod`])}
                                onToggle={() =>
                                  setExpandedModRows((prev) =>
                                    toggleRowExpansion(prev, `${m.id}-mod`)
                                  )
                                }
                                maxChars={70}
                              />
                            </td>
                            <td className="px-3 py-3 text-slate-700 tabular-nums align-top">
                              {m.year}
                            </td>
                            <td className="px-3 py-3 text-slate-800 font-medium align-top">
                              <KemaskiniExpandableText
                                text={m.contribution}
                                expanded={Boolean(expandedModRows[`${m.id}-contrib`])}
                                onToggle={() =>
                                  setExpandedModRows((prev) =>
                                    toggleRowExpansion(prev, `${m.id}-contrib`)
                                  )
                                }
                                maxChars={55}
                              />
                            </td>
                            <td className="px-3 py-3 align-top">
                              <span
                                className={`text-xs font-semibold ${
                                  m.activeStatus === 'Aktif' ? 'text-emerald-700' : 'text-slate-500'
                                }`}
                              >
                                {m.activeStatus}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                              {formatKemaskiniTimestamp(m.updatedAt || recordUpdatedAt) || '-'}
                            </td>
                            <td className="px-3 py-3 text-right align-top">
                              <KemaskiniIconActions
                                onView={() => setViewingMod(m)}
                                canEdit={canEdit}
                                onEdit={() => openEditModModal(m)}
                                onDelete={() => setDeleteTarget(m)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <KemaskiniPaginationFooter
                    totalCount={modules.length}
                    showAll={showAllModules}
                    onToggleShowAll={() => setShowAllModules((prev) => !prev)}
                    noun="rekod modul"
                  />
                </>
              );
            })()
          )}
        </div>
      </div>

      {/* Add/Edit Module Popup Modal */}
      {showModModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-lg w-full bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B1F3B] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">
                {editingModId ? 'Kemaskini Rekod Modul / CPD' : 'Tambah Penggubal / Pembangun Modul / CPD'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModModal(false)}
                className="p-1 text-slate-300 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveModuleModal} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Modul *</label>
                <select
                  required
                  value={modName}
                  onChange={(e) => setModName(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">-- Pilih Nama Modul --</option>
                  {modName && !moduleOptions.includes(modName) && (
                    <option value={modName}>{modName}</option>
                  )}
                  {moduleOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun *</label>
                  <select
                    required
                    value={modYear}
                    onChange={(e) => setModYear(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white tabular-nums"
                  >
                    <option value="">-- Pilih Tahun --</option>
                    {modYear && !yearOptions.includes(modYear) && (
                      <option value={modYear}>{modYear}</option>
                    )}
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status Aktif *</label>
                  <select
                    required
                    value={modActiveStatus}
                    onChange={(e) =>
                      setModActiveStatus(e.target.value as '' | 'Aktif' | 'Tidak Aktif')
                    }
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">--Pilih Status Aktif--</option>
                    <option value="Aktif">Aktif</option>
                    <option value="Tidak Aktif">Tidak Aktif</option>
                  </select>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-semibold text-slate-700">Sumbangan *</label>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setShowContribCatalogModal(true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#0B1F3B] bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded"
                    >
                      <Settings className="w-3 h-3" />
                      Edit Sumbangan (Admin)
                    </button>
                  )}
                </div>
                <select
                  required
                  value={modContribution}
                  onChange={(e) => setModContribution(e.target.value as IabModuleContributionRole)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">--Pilih Sumbangan--</option>
                  {modContribution && !contributionOptions.includes(modContribution) && (
                    <option value={modContribution}>{modContribution}</option>
                  )}
                  {contributionOptions.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModModal(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
                >
                  {saving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Module List Popup Modal */}
      {showAdminListModal && isAdmin && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-[#0B1F3B] text-white flex items-center justify-between">
              <h3 className="text-sm font-bold">Urus Senarai Modul IAB (Admin)</h3>
              <button
                type="button"
                disabled={savingAdminList}
                onClick={() => {
                  setShowAdminListModal(false);
                  setEditingAdminModIdx(null);
                  setEditingAdminModVal('');
                }}
                className="p-1 text-slate-300 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newAdminModule}
                  onChange={(e) => setNewAdminModule(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const val = newAdminModule.trim();
                      if (!val || savingAdminList) return;
                      if (moduleOptions.some((x) => x.toLowerCase() === val.toLowerCase())) {
                        showToast('error', `"${val}" sudah wujud dalam senarai modul.`);
                        return;
                      }
                      const ok = await handleUpdateAdminModules([...moduleOptions, val]);
                      if (ok) setNewAdminModule('');
                    }
                  }}
                  placeholder="Nama modul baharu (cth: Modul AI)"
                  className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  disabled={savingAdminList || !newAdminModule.trim()}
                  onClick={async () => {
                    const val = newAdminModule.trim();
                    if (!val) return;
                    if (moduleOptions.some((x) => x.toLowerCase() === val.toLowerCase())) {
                      showToast('error', `"${val}" sudah wujud dalam senarai modul.`);
                      return;
                    }
                    const ok = await handleUpdateAdminModules([...moduleOptions, val]);
                    if (ok) setNewAdminModule('');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
                >
                  Tambah
                </button>
              </div>

              <div className="max-h-64 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                {moduleOptions.map((item, idx) => (
                  <div
                    key={`${idx}-${item}`}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    {editingAdminModIdx === idx ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <input
                          type="text"
                          value={editingAdminModVal}
                          onChange={(e) => setEditingAdminModVal(e.target.value)}
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              const val = editingAdminModVal.trim();
                              if (!val) {
                                showToast('error', 'Nama modul tidak boleh kosong.');
                                return;
                              }
                              const next = moduleOptions.map((x, i) => (i === idx ? val : x));
                              const ok = await handleUpdateAdminModules(next);
                              if (ok) {
                                setEditingAdminModIdx(null);
                                setEditingAdminModVal('');
                              }
                            } else if (e.key === 'Escape') {
                              setEditingAdminModIdx(null);
                              setEditingAdminModVal('');
                            }
                          }}
                          className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        />
                        <button
                          type="button"
                          disabled={savingAdminList}
                          onClick={async () => {
                            const val = editingAdminModVal.trim();
                            if (!val) {
                              showToast('error', 'Nama modul tidak boleh kosong.');
                              return;
                            }
                            const next = moduleOptions.map((x, i) => (i === idx ? val : x));
                            const ok = await handleUpdateAdminModules(next);
                            if (ok) {
                              setEditingAdminModIdx(null);
                              setEditingAdminModVal('');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 text-emerald-700 hover:text-emerald-900 font-semibold"
                          title="Simpan"
                        >
                          <Check className="w-3.5 h-3.5" /> Simpan
                        </button>
                        <button
                          type="button"
                          disabled={savingAdminList}
                          onClick={() => {
                            setEditingAdminModIdx(null);
                            setEditingAdminModVal('');
                          }}
                          className="p-1 text-slate-500 hover:text-slate-800"
                          title="Batal"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="font-medium text-slate-800 break-words flex-1">{item}</span>
                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            disabled={savingAdminList}
                            onClick={() => {
                              setEditingAdminModIdx(idx);
                              setEditingAdminModVal(item);
                            }}
                            className="inline-flex items-center gap-1 text-[#0B1F3B] hover:text-[#14325C] font-semibold"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            disabled={savingAdminList}
                            onClick={async () => {
                              await handleUpdateAdminModules(
                                moduleOptions.filter((_, i) => i !== idx)
                              );
                            }}
                            className="inline-flex items-center gap-1 text-red-600 hover:text-red-800 font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Padam
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingAdminList}
                  onClick={() => {
                    setShowAdminListModal(false);
                    setEditingAdminModIdx(null);
                    setEditingAdminModVal('');
                  }}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Kemaskini Bahagian A Popup Modal */}
      {partAModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={closePartAModal}
        >
          <div
            className="max-w-5xl w-full max-h-[90vh] bg-white rounded-xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-[#0B1F3B] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#F5D076]" />
                  Kemaskini BAHAGIAN A: Pensijilan Profesional IAB &amp; Prasyarat
                </h3>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Pilih status pensijilan, tahun lulus, dan muat naik fail bukti sijil (PDF/JPG/PNG) sebelum menyimpan.
                </p>
              </div>
              <button
                type="button"
                disabled={saving || uploadingCerts}
                onClick={closePartAModal}
                className="p-1 text-slate-300 hover:text-white rounded disabled:opacity-50"
                aria-label="Tutup borang kemaskini Bahagian A"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              {!canSavePartA && (
                <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Sila muat naik fail bukti sijil (PDF/JPG/PNG) untuk{' '}
                    <strong>{missingProofCerts.map((c) => c.label).join(', ')}</strong> sebelum dibenarkan menyimpan Bahagian A.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {certGroups.map((grp) => {
                  const defs = IAB_CERT_DEFINITIONS.filter((d) => d.group === grp.group);
                  return (
                    <div key={grp.group} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40">
                      <div className="px-4 py-2.5 bg-slate-100/80 border-b border-slate-200 flex items-center justify-between">
                        <h4 className="text-xs font-bold text-[#0B1F3B] uppercase tracking-wide">{grp.title}</h4>
                      </div>
                      <div className="divide-y divide-slate-200 bg-white">
                        {defs.map((def, idx) => {
                          const item = certs.find((c) => c.key === def.key) || {
                            key: def.key,
                            label: def.label,
                            status: 'Tiada' as const,
                            passYear: currentYear,
                          };
                          const prereqOk = isPrerequisiteMet(def.key, certs);
                          const pendingFile = pendingFiles[def.key];
                          const hasAnyFile = Boolean(pendingFile || item.driveFileId);
                          const displayFileName = pendingFile?.name || item.fileName || '';
                          return (
                            <div key={def.key} className="p-4 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-bold text-slate-400 tabular-nums">{idx + 1}.</span>
                                    <span className="text-sm font-semibold text-[#0B1F3B]">{def.label}</span>
                                    {item.status === 'Ada' && (
                                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                                    )}
                                    {!prereqOk && (
                                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                                        <Lock className="w-3 h-3" />
                                        Perlu prasyarat
                                      </span>
                                    )}
                                  </div>
                                  {def.prerequisiteLabel && (
                                    <p className="text-[11px] text-slate-500 mt-0.5 italic">
                                      ({def.prerequisiteLabel})
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <div>
                                    <label className="sr-only">Status {def.label}</label>
                                    <select
                                      disabled={saving || uploadingCerts || (!prereqOk && item.status !== 'Ada')}
                                      value={item.status}
                                      onChange={(e) =>
                                        handleCertStatusChange(def.key, e.target.value as IabCertStatus)
                                      }
                                      className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-[#0B1F3B] disabled:bg-slate-100 disabled:text-slate-400"
                                    >
                                      <option value="Tiada">Tiada</option>
                                      <option value="Ada" disabled={!prereqOk}>
                                        Ada
                                      </option>
                                    </select>
                                  </div>

                                  <div className="w-28">
                                    <label className="sr-only">Tahun Lulus {def.label}</label>
                                    <select
                                      disabled={saving || uploadingCerts || item.status !== 'Ada'}
                                      value={item.passYear || currentYear}
                                      onChange={(e) => handleCertYearChange(def.key, e.target.value)}
                                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white tabular-nums disabled:bg-slate-100 disabled:text-slate-400"
                                    >
                                      {item.passYear && !yearOptions.includes(item.passYear) && (
                                        <option value={item.passYear}>{item.passYear}</option>
                                      )}
                                      {yearOptions.map((y) => (
                                        <option key={y} value={y}>
                                          {y}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </div>
                              </div>

                              {(item.status === 'Ada' || hasAnyFile) && (
                                <div
                                  className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                                    hasAnyFile
                                      ? 'bg-slate-50 border-slate-200'
                                      : 'bg-amber-50/70 border-amber-300'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <FileText
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        hasAnyFile ? 'text-[#0B1F3B]' : 'text-amber-600'
                                      }`}
                                    />
                                    {hasAnyFile ? (
                                      <span className="text-slate-700 font-medium truncate">
                                        {displayFileName || 'Fail sijil dimuat naik'}
                                        {pendingFile && (
                                          <span className="ml-1.5 text-[11px] font-semibold text-amber-700">
                                            (Belum disimpan)
                                          </span>
                                        )}
                                      </span>
                                    ) : (
                                      <span className="text-amber-800 font-medium">
                                        Wajib muat naik bukti sijil (PDF/JPG/PNG)
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {hasAnyFile && (
                                      <button
                                        type="button"
                                        onClick={() => handlePreviewCertFile(item)}
                                        disabled={loadingPreviewKey === def.key}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-md disabled:opacity-50"
                                      >
                                        <Eye className="w-3 h-3" />
                                        {loadingPreviewKey === def.key ? 'Membuka...' : 'Pratonton'}
                                      </button>
                                    )}

                                    {item.status === 'Ada' && (
                                      <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-md cursor-pointer">
                                        <Upload className="w-3 h-3" />
                                        <span>{hasAnyFile ? 'Tukar Fail' : 'Muat Naik Fail'}</span>
                                        <input
                                          type="file"
                                          accept=".pdf,image/jpeg,image/jpg,image/png"
                                          disabled={saving || uploadingCerts}
                                          onChange={(e) => {
                                            const f = e.target.files?.[0] || null;
                                            handleSelectCertFile(def.key, f);
                                            e.target.value = '';
                                          }}
                                          className="hidden"
                                        />
                                      </label>
                                    )}

                                    {hasAnyFile && (
                                      <button
                                        type="button"
                                        onClick={() => handleClearCertFile(def.key)}
                                        disabled={saving || uploadingCerts}
                                        title="Buang fail sijil"
                                        className="p-1 text-red-600 hover:bg-red-50 rounded"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving || uploadingCerts}
                onClick={closePartAModal}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSavePartA}
                disabled={saving || uploadingCerts || !canSavePartA}
                title={
                  !canSavePartA
                    ? 'Sila muat naik fail bukti sijil bagi semua pensijilan berstatus Ada sebelum menyimpan.'
                    : undefined
                }
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-3.5 h-3.5" />
                {uploadingCerts
                  ? 'Memuat naik fail...'
                  : saving
                  ? 'Menyimpan...'
                  : 'Simpan Bahagian A'}
              </button>
            </div>
          </div>
        </div>
      )}

      {previewDoc && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/70 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl max-w-4xl w-full h-[92dvh] sm:h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-[#0B1F3B] truncate">{previewDoc.title}</h3>
              <button
                type="button"
                onClick={closePreview}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg touch-manipulation"
                aria-label="Tutup pratonton fail sijil"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(previewDoc.mimeType || '').toLowerCase().includes('pdf') ||
            (previewDoc.fileName || '').toLowerCase().endsWith('.pdf') ||
            (previewDoc.title || '').toLowerCase().endsWith('.pdf') ? (
              <div className="flex-1 min-h-0 overflow-hidden">
                <PdfPreviewViewer
                  blobUrl={previewDoc.blobUrl}
                  title={previewDoc.title}
                  fileName={previewDoc.fileName}
                />
              </div>
            ) : (
              <div className="flex-1 bg-slate-100 p-3 sm:p-4 flex items-center justify-center overflow-auto">
                <img
                  src={previewDoc.blobUrl}
                  alt={previewDoc.title}
                  className="max-w-full max-h-full object-contain rounded-lg shadow"
                />
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Padam Rekod Modul?"
        description={`Adakah anda pasti mahu memadam rekod modul "${deleteTarget?.moduleName || ''}" (${deleteTarget?.year || ''})?`}
        confirmLabel="Ya, Padam"
        variant="danger"
        onConfirm={handleConfirmDeleteModule}
        onCancel={() => setDeleteTarget(null)}
      />

      {isAdmin && (
        <AdminCatalogModal
          open={showContribCatalogModal}
          title="Edit Senarai Sumbangan Modul / CPD (Admin)"
          description="Tambah, kemaskini atau padam pilihan Sumbangan bagi Penggubal / Pembangun Modul / CPD."
          saving={savingContribList}
          tabs={[
            {
              key: 'contributions',
              label: 'Sumbangan',
              placeholder: 'Contoh: PENYELARAS MODUL',
              items: contributionOptions,
              minItems: 1,
            },
          ]}
          onClose={() => {
            if (!savingContribList) setShowContribCatalogModal(false);
          }}
          onSave={handleSaveAdminContributions}
        />
      )}
      <KemaskiniRecordDetailModal
        open={Boolean(viewingMod)}
        title={viewingMod?.moduleName || 'Butiran Rekod Modul / CPD'}
        subtitle="Penggubal / Pembangun Modul / CPD"
        fields={
          viewingMod
            ? [
                { label: 'Nama Modul', value: viewingMod.moduleName, fullWidth: true },
                { label: 'Tahun', value: viewingMod.year || '-' },
                { label: 'Status Aktif', value: viewingMod.activeStatus || '-' },
                { label: 'Sumbangan', value: viewingMod.contribution || '-', fullWidth: true },
                {
                  label: 'Kemaskini Terakhir',
                  value: formatKemaskiniTimestamp(viewingMod.updatedAt || recordUpdatedAt) || '-',
                  fullWidth: true,
                },
              ]
            : []
        }
        onClose={() => setViewingMod(null)}
        onEdit={canEdit && viewingMod ? () => openEditModModal(viewingMod) : undefined}
      />
    </div>
  );
};
