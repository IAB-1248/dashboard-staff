import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  FileText,
  Info,
  Link2,
  Plus,
  Save,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AdminDigitalTaxonomyModal } from './AdminDigitalTaxonomyModal';
import { BilingualText } from './BilingualText';
import { ConfirmDialog } from './ConfirmDialog';
import {
  KemaskiniIconActions,
  KemaskiniRecordDetailModal,
} from './KemaskiniTableControls';
import { SearchableSelect, type SearchableSelectOption } from './SearchableSelect';
import { useToast } from './Toast';
import {
  CUSTOM_SUBEXPERTISE_OPTION,
  DIGITAL_EVIDENCE_TYPES,
  DIGITAL_EXPERTISE_CATEGORY_DESCRIPTIONS,
  DIGITAL_EXPERTISE_DETAILS_HELPER,
  DIGITAL_EXPERTISE_DETAILS_PLACEHOLDER,
  DIGITAL_EXPERTISE_TAXONOMY,
  buildSafeDriveFilePrefix,
  formatBytes,
  formatKemaskiniTimestamp,
  normalizeKnownBiBmToBmBi,
  normalizeTaxonomyToBmBi,
} from '../lib/constants';
import {
  deleteDriveFileApi,
  fetchDriveFileBlob,
  uploadFileToDriveApi,
  type DriveStatusResponse,
} from '../services/apiClient';
import {
  createSubkepakaranProposal,
  deleteCertificateMetadata,
  deleteSingleDigitalExpertiseEntry,
  deleteSubkepakaranProposal,
  getSystemSettings,
  makeRecordId,
  saveCertificateMetadata,
  saveSingleDigitalExpertiseEntry,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  Certificate,
  DigitalEvidenceItem,
  DigitalExpertiseCategoryConfig,
  DigitalExpertiseEntry,
  StaffProfile,
  SubkepakaranProposal,
  SystemSetting,
  UserAccount,
} from '../types/iab';

interface StagedEvidenceItem {
  id: string;
  evidenceTypeCode: string;
  evidenceTypeLabel: string;
  url: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  certificateId: string;
  pendingFile?: File | null;
}

interface DigitalExpertiseSectionProps {
  selectedStaffId: string;
  activeProfile: StaffProfile | null;
  userAccount: UserAccount;
  isOwnRecord: boolean;
  canEdit: boolean;
  driveStatus: DriveStatusResponse | null;
  entries: DigitalExpertiseEntry[];
  proposals: SubkepakaranProposal[];
  onEntriesUpdated: (entries: DigitalExpertiseEntry[]) => void;
  onProposalCreated: (proposal: SubkepakaranProposal) => void;
  onProposalDeleted?: (proposalId: string) => void;
  onCertificateCreated: (cert: Certificate) => void;
  onOpenPreview: (preview: {
    title: string;
    blobUrl: string;
    mimeType: string;
    fileName?: string;
  }) => void;
  sysSettings?: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
  recordUpdatedAt?: unknown;
}

function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export const DigitalExpertiseSection: React.FC<DigitalExpertiseSectionProps> = ({
  selectedStaffId,
  activeProfile,
  userAccount,
  isOwnRecord,
  canEdit,
  driveStatus,
  entries,
  proposals,
  onEntriesUpdated,
  onProposalCreated,
  onProposalDeleted,
  onCertificateCreated,
  onOpenPreview,
  sysSettings = null,
  onSystemSettingsUpdated,
  recordUpdatedAt = null,
}) => {
  const { showToast } = useToast();

  // Modal state (STRICTLY 7 FIELDS)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null);
  const [deletingProposal, setDeletingProposal] = useState<SubkepakaranProposal | null>(null);
  const [deletingProposalBusy, setDeletingProposalBusy] = useState(false);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [adminTaxonomyModalOpen, setAdminTaxonomyModalOpen] = useState(false);
  const [savingTaxonomy, setSavingTaxonomy] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [viewingEntry, setViewingEntry] = useState<{
    entry: DigitalExpertiseEntry;
    index: number;
  } | null>(null);

  // Field 2 (Field 1 Kod Kategori derived automatically)
  const [categoryCode, setCategoryCode] = useState('');
  // Field 4 (Field 3 Kod Domain derived automatically)
  const [domainCode, setDomainCode] = useState('');
  // Field 5 (Subkepakaran + optional custom proposal text input when CUSTOM_SUBEXPERTISE_OPTION selected)
  const [subExpertiseChoice, setSubExpertiseChoice] = useState('');
  const [customSubExpertiseText, setCustomSubExpertiseText] = useState('');
  // Field 6 (Perincian Kepakaran)
  const [details, setDetails] = useState('');
  // Field 7 (Bukti atau Portfolio - repeatable multi-item)
  const [evidences, setEvidences] = useState<StagedEvidenceItem[]>([]);
  const [draftEvTypeCode, setDraftEvTypeCode] = useState('');
  const [draftEvUrl, setDraftEvUrl] = useState('');
  const [draftEvFile, setDraftEvFile] = useState<File | null>(null);
  const [draftEvError, setDraftEvError] = useState('');

  const activeTaxonomy = useMemo<DigitalExpertiseCategoryConfig[]>(() => {
    const raw = sysSettings?.digitalExpertiseTaxonomy?.length
      ? sysSettings.digitalExpertiseTaxonomy
      : DIGITAL_EXPERTISE_TAXONOMY;
    return normalizeTaxonomyToBmBi(raw);
  }, [sysSettings?.digitalExpertiseTaxonomy]);

  const categoryOptions = useMemo<SearchableSelectOption[]>(() => {
    const base = activeTaxonomy.map((c) => ({
      value: c.code,
      label: `${c.code} – ${c.name}`,
      hint: `Kod Kategori: ${c.code}`,
    }));
    if (categoryCode && !activeTaxonomy.some((c) => c.code === categoryCode)) {
      base.unshift({
        value: categoryCode,
        label: categoryCode,
        hint: 'Kod Kategori Tersimpan',
      });
    }
    return base;
  }, [activeTaxonomy, categoryCode]);

  const selectedCategory = useMemo(
    () => activeTaxonomy.find((c) => c.code === categoryCode) || null,
    [activeTaxonomy, categoryCode]
  );

  const selectedCategoryDescription = useMemo(() => {
    if (!selectedCategory) return null;
    return DIGITAL_EXPERTISE_CATEGORY_DESCRIPTIONS[selectedCategory.code] || null;
  }, [selectedCategory]);

  const domainOptions = useMemo<SearchableSelectOption[]>(() => {
    if (!selectedCategory) return [];
    return selectedCategory.domains.map((d) => ({
      value: d.code,
      label: `${d.code} – ${d.name}`,
      hint: `Kod Domain: ${d.code}`,
    }));
  }, [selectedCategory]);

  const selectedDomain = useMemo(
    () => selectedCategory?.domains.find((d) => d.code === domainCode) || null,
    [selectedCategory, domainCode]
  );

  const subExpertiseOptions = useMemo<SearchableSelectOption[]>(() => {
    if (!selectedDomain) return [];
    const base: SearchableSelectOption[] = selectedDomain.subExpertise.map((sub) => ({
      value: sub,
      label: sub,
    }));
    base.push({
      value: CUSTOM_SUBEXPERTISE_OPTION,
      label: CUSTOM_SUBEXPERTISE_OPTION,
      pinnedBottom: true,
    });
    return base;
  }, [selectedDomain]);

  const proposalById = useMemo(() => {
    const map = new Map<string, SubkepakaranProposal>();
    for (const p of proposals) {
      map.set(p.id, p);
    }
    return map;
  }, [proposals]);

  const resetModalFields = () => {
    setCategoryCode('');
    setDomainCode('');
    setSubExpertiseChoice('');
    setCustomSubExpertiseText('');
    setDetails('');
    setEvidences([]);
    setDraftEvTypeCode('');
    setDraftEvUrl('');
    setDraftEvFile(null);
    setDraftEvError('');
    setFormError('');
  };

  const openAddModal = () => {
    if (!canEdit) return;
    setEditingIndex(null);
    resetModalFields();
    setModalOpen(true);
  };

  const openEditModal = (entry: DigitalExpertiseEntry, index: number) => {
    if (!canEdit) return;
    setEditingIndex(index);
    setCategoryCode(entry.categoryCode);
    setDomainCode(entry.domainCode);

    const cat = activeTaxonomy.find((c) => c.code === entry.categoryCode);
    const dom = cat?.domains.find((d) => d.code === entry.domainCode);
    const normalizedSub = normalizeKnownBiBmToBmBi(entry.subExpertise);
    const matchedSub = dom?.subExpertise.includes(entry.subExpertise)
      ? entry.subExpertise
      : dom?.subExpertise.includes(normalizedSub)
      ? normalizedSub
      : null;

    if (entry.isCustomSubExpertise || !matchedSub) {
      setSubExpertiseChoice(CUSTOM_SUBEXPERTISE_OPTION);
      setCustomSubExpertiseText(entry.subExpertise);
    } else {
      setSubExpertiseChoice(matchedSub);
      setCustomSubExpertiseText('');
    }

    setDetails(entry.details);
    setEvidences(
      (entry.evidences || []).map((ev) => ({
        ...ev,
        pendingFile: null,
      }))
    );
    setDraftEvTypeCode('');
    setDraftEvUrl('');
    setDraftEvFile(null);
    setDraftEvError('');
    setFormError('');
    setModalOpen(true);
  };

  const handleCategoryChange = (nextCategoryCode: string) => {
    setCategoryCode(nextCategoryCode);
    // Reset Field 4 (and Field 3 Kod Domain) & Field 5 whenever Field 2 changes
    setDomainCode('');
    setSubExpertiseChoice('');
    setCustomSubExpertiseText('');
    setFormError('');
  };

  const handleDomainChange = (nextDomainCode: string) => {
    setDomainCode(nextDomainCode);
    // Reset Field 5 whenever Field 4 changes
    setSubExpertiseChoice('');
    setCustomSubExpertiseText('');
    setFormError('');
  };

  const validateEvidenceFile = (file: File): string | null => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
    if (!allowed.includes(file.type)) {
      return 'Format fail tidak disokong. Sila muat naik PDF, JPG atau PNG sahaja.';
    }
    if (file.size > 15 * 1024 * 1024) {
      return 'Saiz fail melebihi had 15 MB.';
    }
    if (driveStatus && driveStatus.status !== 'connected') {
      return 'Storan Google Drive belum disambungkan oleh Pentadbir. Sila gunakan pautan URL atau hubungi Pentadbir.';
    }
    return null;
  };

  const buildEvidenceFromDraft = (): {
    item: StagedEvidenceItem | null;
    error: string | null;
  } => {
    const rawUrl = draftEvUrl.trim();
    const hasFile = Boolean(draftEvFile);
    if (!rawUrl && !hasFile) {
      return {
        item: null,
        error: 'Sila masukkan pautan URL atau pilih fail dokumen untuk bukti/portfolio.',
      };
    }

    let normalizedUrl = '';
    if (rawUrl) {
      normalizedUrl = normalizeHttpUrl(rawUrl);
      if (!normalizedUrl) {
        return {
          item: null,
          error: 'Format pautan URL tidak sah. Sila masukkan URL yang sah (cth: https://...).',
        };
      }
    }

    if (draftEvFile) {
      const fileErr = validateEvidenceFile(draftEvFile);
      if (fileErr) {
        return { item: null, error: fileErr };
      }
    }

    const evType = DIGITAL_EVIDENCE_TYPES.find((t) => t.code === draftEvTypeCode);
    if (!evType) {
      return {
        item: null,
        error: 'Sila pilih Jenis Bukti / Portfolio.',
      };
    }

    return {
      item: {
        id: makeRecordId('DIGEV'),
        evidenceTypeCode: evType.code,
        evidenceTypeLabel: evType.label,
        url: normalizedUrl,
        driveFileId: '',
        fileName: draftEvFile ? draftEvFile.name : '',
        mimeType: draftEvFile ? draftEvFile.type : '',
        fileSize: draftEvFile ? draftEvFile.size : 0,
        certificateId: '',
        pendingFile: draftEvFile || null,
      },
      error: null,
    };
  };

  const handleAddEvidenceItem = () => {
    setDraftEvError('');
    if (evidences.length >= 20) {
      setDraftEvError('Had maksimum 20 item bukti/portfolio bagi setiap rekod kepakaran.');
      return;
    }
    const res = buildEvidenceFromDraft();
    if (res.error || !res.item) {
      setDraftEvError(res.error || 'Maklumat bukti tidak lengkap.');
      return;
    }
    setEvidences((prev) => [...prev, res.item!]);
    setDraftEvTypeCode('');
    setDraftEvUrl('');
    setDraftEvFile(null);
    setDraftEvError('');
  };

  const handleRemoveEvidenceItem = (evidenceId: string) => {
    setEvidences((prev) => prev.filter((item) => item.id !== evidenceId));
  };

  const handlePreviewEvidence = async (ev: {
    id: string;
    driveFileId: string;
    fileName: string;
    evidenceTypeLabel: string;
    pendingFile?: File | null;
  }) => {
    if (ev.pendingFile) {
      const blobUrl = URL.createObjectURL(ev.pendingFile);
      onOpenPreview({
        title: ev.fileName || ev.evidenceTypeLabel,
        blobUrl,
        mimeType: ev.pendingFile.type || 'application/octet-stream',
        fileName: ev.pendingFile.name || ev.fileName,
      });
      return;
    }
    if (!ev.driveFileId) return;
    setLoadingPreviewId(ev.id);
    try {
      const res = await fetchDriveFileBlob(ev.driveFileId, false);
      onOpenPreview({
        title: ev.fileName || ev.evidenceTypeLabel,
        blobUrl: res.blobUrl,
        mimeType: res.mimeType,
        fileName: res.fileName || ev.fileName,
      });
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal membuka fail bukti daripada Google Drive.');
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStaffId || !canEdit) return;
    setFormError('');
    setDraftEvError('');

    if (!selectedCategory) {
      const msg = 'Sila pilih Kategori Kepakaran.';
      setFormError(msg);
      showToast('error', msg);
      return;
    }

    if (!selectedDomain) {
      const msg = 'Sila pilih Domain Kepakaran.';
      setFormError(msg);
      showToast('error', msg);
      return;
    }

    const isCustomSub = subExpertiseChoice === CUSTOM_SUBEXPERTISE_OPTION;
    const resolvedSubExpertise = isCustomSub
      ? customSubExpertiseText.trim()
      : subExpertiseChoice.trim();

    if (!subExpertiseChoice || !resolvedSubExpertise) {
      const msg = isCustomSub
        ? 'Sila nyatakan cadangan subkepakaran baharu pada ruangan yang disediakan.'
        : 'Sila pilih Subkepakaran.';
      setFormError(msg);
      showToast('error', msg);
      return;
    }

    const trimmedDetails = details.trim();
    if (!trimmedDetails) {
      const msg = 'Sila isi Perincian Kepakaran.';
      setFormError(msg);
      showToast('error', msg);
      return;
    }

    let combinedEvidences = [...evidences];
    if (draftEvUrl.trim() || draftEvFile) {
      if (combinedEvidences.length >= 20) {
        const msg = 'Had maksimum 20 item bukti/portfolio bagi setiap rekod kepakaran.';
        setFormError(msg);
        showToast('error', msg);
        return;
      }
      const draftRes = buildEvidenceFromDraft();
      if (draftRes.error || !draftRes.item) {
        const msg = draftRes.error || 'Maklumat bukti/portfolio tidak sah.';
        setDraftEvError(msg);
        setFormError(msg);
        showToast('error', msg);
        return;
      }
      combinedEvidences = [...combinedEvidences, draftRes.item];
    }

    setSaving(true);
    const uploadedDriveIds: string[] = [];
    const createdCertIds: string[] = [];
    try {
      const centerId = activeProfile?.centerId || userAccount.centerId || '';
      const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
      const targetUid = isOwnRecord
        ? userAccount.uid
        : activeProfile?.uid || userAccount.uid;
      const resolvedStaffName =
        activeProfile?.fullName?.trim() || userAccount.displayName || selectedStaffId;
      const resolvedStaffEmail =
        activeProfile?.officialEmail?.trim() || userAccount.email || '';
      const filePrefix = buildSafeDriveFilePrefix(
        resolvedStaffName,
        resolvedStaffEmail,
        selectedStaffId
      );

      // Upload any staged files to Google Drive + register controlled metadata in certificates
      const finalizedEvidences: DigitalEvidenceItem[] = [];
      for (const item of combinedEvidences) {
        if (item.pendingFile) {
          const uploadRes = await uploadFileToDriveApi({
            file: item.pendingFile,
            fileName: `${filePrefix}_KEPAKARAN_AI_${item.evidenceTypeCode}_${item.pendingFile.name}`,
            staffId: selectedStaffId,
            staffName: resolvedStaffName,
            staffEmail: resolvedStaffEmail,
            category: 'Sijil Kompetensi',
          });
          uploadedDriveIds.push(uploadRes.fileId);

          const newCertId = makeRecordId('CERT');
          const safeCertDriveFileId = String(uploadRes.fileId || '').trim().slice(0, 200);
          const safeCertDriveFolderId = String(uploadRes.folderId || '').trim().slice(0, 200);
          const safeCertFileName = String(uploadRes.fileName || item.pendingFile.name || 'dokumen')
            .trim()
            .slice(0, 255);
          const safeCertMimeType = String(
            uploadRes.mimeType || item.pendingFile.type || 'application/octet-stream'
          )
            .trim()
            .slice(0, 120);
          const safeCertFileSize = Math.max(
            0,
            Math.min(52428800, Math.round(Number(uploadRes.size) || item.pendingFile.size || 0))
          );
          const certRecord: Omit<Certificate, 'createdAt' | 'updatedAt' | 'createdBy' | 'updatedBy'> =
            {
              id: newCertId,
              staffId: selectedStaffId,
              uid: targetUid,
              centerId,
              departmentId,
              title: `${item.evidenceTypeLabel}: ${resolvedSubExpertise}`.slice(0, 200),
              category: 'Sijil Kompetensi',
              certificateDate: new Date().toISOString().slice(0, 10),
              driveFileId: safeCertDriveFileId,
              driveFolderId: safeCertDriveFolderId,
              fileName: safeCertFileName,
              mimeType: safeCertMimeType,
              fileSize: safeCertFileSize,
              uploadedBy: userAccount.uid,
              status: 'active',
            };
          await saveCertificateMetadata(certRecord, true);
          createdCertIds.push(newCertId);
          onCertificateCreated(certRecord as Certificate);

          finalizedEvidences.push({
            id: item.id,
            evidenceTypeCode: item.evidenceTypeCode,
            evidenceTypeLabel: item.evidenceTypeLabel,
            url: item.url,
            driveFileId: safeCertDriveFileId,
            fileName: safeCertFileName,
            mimeType: safeCertMimeType,
            fileSize: safeCertFileSize,
            certificateId: newCertId,
          });
        } else {
          finalizedEvidences.push({
            id: item.id,
            evidenceTypeCode: item.evidenceTypeCode,
            evidenceTypeLabel: item.evidenceTypeLabel,
            url: item.url,
            driveFileId: item.driveFileId,
            fileName: item.fileName,
            mimeType: item.mimeType,
            fileSize: item.fileSize,
            certificateId: item.certificateId,
          });
        }
      }

      const prevEntry = editingIndex !== null ? entries[editingIndex] : null;
      const entryId = prevEntry?.id || makeRecordId('DIGEXP');
      let customProposalId = '';

      if (isCustomSub) {
        const unchangedCustomProposal =
          prevEntry &&
          prevEntry.isCustomSubExpertise &&
          prevEntry.customProposalId &&
          prevEntry.domainCode === selectedDomain.code &&
          prevEntry.subExpertise.toLowerCase() === resolvedSubExpertise.toLowerCase();

        if (unchangedCustomProposal) {
          customProposalId = prevEntry.customProposalId;
        } else {
          const proposal = await createSubkepakaranProposal({
            staffId: selectedStaffId,
            uid: targetUid,
            staffName: resolvedStaffName,
            centerId,
            departmentId,
            categoryCode: selectedCategory.code,
            categoryName: selectedCategory.name,
            domainCode: selectedDomain.code,
            domainName: selectedDomain.name,
            proposedName: resolvedSubExpertise,
            mainRecordId: entryId,
          });
          customProposalId = proposal.id;
          onProposalCreated(proposal);
        }
      }

      const nextEntry: DigitalExpertiseEntry = {
        id: entryId,
        categoryCode: selectedCategory.code,
        categoryName: selectedCategory.name,
        domainCode: selectedDomain.code,
        domainName: selectedDomain.name,
        subExpertise: resolvedSubExpertise,
        isCustomSubExpertise: isCustomSub,
        customProposalId,
        details: trimmedDetails,
        evidences: finalizedEvidences,
        updatedAt: new Date().toISOString(),
      };

      const savedEntry = await saveSingleDigitalExpertiseEntry({
        staffId: selectedStaffId,
        uid: targetUid,
        centerId,
        departmentId,
        entry: nextEntry,
      });

      const nextList =
        editingIndex !== null
          ? entries.map((it, idx) => (idx === editingIndex ? savedEntry : it))
          : [...entries, savedEntry];

      onEntriesUpdated(nextList);
      showToast(
        'success',
        isCustomSub
          ? 'Rekod Kepakaran Utama Digital dan AI berjaya disimpan dan cadangan subkepakaran baharu telah dihantar.'
          : 'Rekod Kepakaran Utama Digital dan AI berjaya disimpan.'
      );
      setModalOpen(false);
      setEditingIndex(null);
      resetModalFields();
    } catch (err: any) {
      for (const cid of createdCertIds) {
        await deleteCertificateMetadata(cid, selectedStaffId, 'Rollback bukti kepakaran digital').catch(
          () => {}
        );
      }
      for (const fid of uploadedDriveIds) {
        await deleteDriveFileApi(fid, true).catch(() => {});
      }
      const msg = err?.message || 'Gagal menyimpan rekod Kepakaran Utama Digital dan AI.';
      setFormError(msg);
      showToast('error', msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* SECTION 1: KEPAKARAN UTAMA DIGITAL DAN AI */}
      <div className="border border-black/20 rounded-xl overflow-hidden bg-white">
        <div className="px-4 py-3 bg-neutral-800 border-b border-neutral-900 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-white tracking-wide uppercase">
              KEPAKARAN UTAMA DIGITAL DAN AI
            </h2>
            <span className="text-xs font-mono-tabular text-neutral-300">({entries.length})</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {userAccount.isAdmin && canEdit && (
              <button
                type="button"
                onClick={() => setAdminTaxonomyModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-neutral-900 bg-white border border-black/20 hover:bg-neutral-100 rounded-md"
              >
                <Settings className="w-3 h-3" /> Edit Taksonomi (Admin)
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-neutral-900 bg-white hover:bg-neutral-100 rounded-lg shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Kepakaran Utama
              </button>
            )}
          </div>
        </div>

        {entries.length === 0 ? (
          <div className="p-6 text-center text-xs text-neutral-800 bg-black/10">
            Tiada rekod Kepakaran Utama Digital dan AI didaftarkan lagi.
          </div>
        ) : (() => {
          const INITIAL_VISIBLE_ROWS = 3;
          const visibleEntries = showAllRows ? entries : entries.slice(0, INITIAL_VISIBLE_ROWS);
          const hiddenCount = Math.max(0, entries.length - visibleEntries.length);

          return (
            <>
              <div className="lg:hidden divide-y divide-black/15 bg-black/10">
                {visibleEntries.map((entry, idx) => {
                  const linkedProposal = entry.customProposalId
                    ? proposalById.get(entry.customProposalId)
                    : undefined;
                  const catLabel = normalizeKnownBiBmToBmBi(entry.categoryName);
                  const domLabel = normalizeKnownBiBmToBmBi(entry.domainName);
                  const subLabel = normalizeKnownBiBmToBmBi(entry.subExpertise);
                  const isRowExpanded = Boolean(expandedRowIds[entry.id]);
                  const hasLongContent =
                    (entry.details || '').length > 90 ||
                    (entry.details || '').includes('\n') ||
                    catLabel.length > 52 ||
                    domLabel.length > 52 ||
                    subLabel.length > 52 ||
                    entry.evidences.length > 1;
                  const displayedEvidences = isRowExpanded
                    ? entry.evidences
                    : entry.evidences.slice(0, 1);

                  return (
                    <div key={entry.id} className="p-3.5 space-y-2 bg-white/80">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-[11px] font-mono-tabular font-bold text-neutral-700">
                            #{idx + 1} · {entry.categoryCode} / {entry.domainCode}
                          </div>
                          <div
                            className={`font-semibold text-sm text-neutral-950 leading-snug mt-0.5 ${
                              isRowExpanded ? '' : 'line-clamp-2'
                            }`}
                          >
                            <BilingualText
                              text={subLabel}
                              italicClassName="italic font-normal text-neutral-700"
                            />
                          </div>
                          {entry.isCustomSubExpertise && (
                            <div
                              className={`text-[11px] font-semibold mt-0.5 ${
                                linkedProposal?.status === 'approved'
                                  ? 'text-emerald-700'
                                  : linkedProposal?.status === 'rejected'
                                  ? 'text-red-700'
                                  : 'text-amber-700'
                              }`}
                            >
                              {linkedProposal?.status === 'approved'
                                ? 'Cadangan baharu · Diluluskan Admin'
                                : linkedProposal?.status === 'rejected'
                                ? 'Cadangan baharu · Ditolak Admin'
                                : 'Cadangan baharu · Menunggu semakan Admin'}
                            </div>
                          )}
                        </div>
                        <KemaskiniIconActions
                          onView={() => setViewingEntry({ entry, index: idx })}
                          canEdit={canEdit}
                          onEdit={() => openEditModal(entry, idx)}
                          onDelete={() => setDeletingIndex(idx)}
                        />
                      </div>
                      <div className="text-xs text-neutral-800 space-y-0.5">
                        <div>
                          <span className="font-semibold text-neutral-600">Kategori: </span>
                          <BilingualText
                            text={catLabel}
                            italicClassName="italic font-normal text-neutral-600"
                          />
                        </div>
                        <div>
                          <span className="font-semibold text-neutral-600">Domain: </span>
                          <BilingualText
                            text={domLabel}
                            italicClassName="italic font-normal text-neutral-600"
                          />
                        </div>
                      </div>
                      <p
                        className={`text-xs text-neutral-900 leading-snug ${
                          isRowExpanded ? 'whitespace-pre-line' : 'line-clamp-2'
                        }`}
                      >
                        {entry.details}
                      </p>
                      {hasLongContent && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRowIds((prev) => ({
                              ...prev,
                              [entry.id]: !prev[entry.id],
                            }))
                          }
                          className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                        >
                          {isRowExpanded ? (
                            <>
                              See less <ChevronUp className="w-3 h-3" />
                            </>
                          ) : (
                            <>
                              See more <ChevronDown className="w-3 h-3" />
                            </>
                          )}
                        </button>
                      )}
                      {entry.evidences.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {displayedEvidences.map((ev) => (
                            <div
                              key={ev.id}
                              className="p-1.5 rounded-lg bg-white border border-black/15 space-y-0.5 text-[11px]"
                            >
                              <div className="font-semibold text-neutral-900 truncate">
                                {ev.evidenceTypeLabel}
                              </div>
                              {ev.url && (
                                <a
                                  href={ev.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-neutral-900 underline hover:text-black"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span>Preview</span>
                                </a>
                              )}
                              {ev.driveFileId && (
                                <button
                                  type="button"
                                  disabled={loadingPreviewId === ev.id}
                                  onClick={() => handlePreviewEvidence(ev)}
                                  className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold text-left disabled:opacity-60"
                                >
                                  <FileText className="w-3 h-3 shrink-0" />
                                  <span className="underline text-neutral-900">Preview</span>
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="text-[11px] text-neutral-600 font-mono-tabular">
                        Kemaskini: {formatKemaskiniTimestamp(entry.updatedAt || recordUpdatedAt) || '-'}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden lg:block bg-black/10">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col className="w-[4%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                    <col className="w-[16%]" />
                    <col className="w-[17%]" />
                    <col className="w-[14%]" />
                    <col className="w-[10%]" />
                    <col className="w-[9%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-neutral-700 border-b border-neutral-800 text-[11px] font-semibold uppercase tracking-wider text-white">
                      <th className="py-2 px-2">Bil.</th>
                      <th className="py-2 px-2">Kategori Kepakaran</th>
                      <th className="py-2 px-2">Domain Kepakaran</th>
                      <th className="py-2 px-2">Subkepakaran</th>
                      <th className="py-2 px-2">Perincian Kepakaran</th>
                      <th className="py-2 px-2">Bukti</th>
                      <th className="py-2 px-2">Kemaskini</th>
                      <th className="py-2 px-2 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/15 text-xs">
                    {visibleEntries.map((entry, idx) => {
                      const linkedProposal = entry.customProposalId
                        ? proposalById.get(entry.customProposalId)
                        : undefined;
                      const catLabel = normalizeKnownBiBmToBmBi(entry.categoryName);
                      const domLabel = normalizeKnownBiBmToBmBi(entry.domainName);
                      const subLabel = normalizeKnownBiBmToBmBi(entry.subExpertise);
                      const isRowExpanded = Boolean(expandedRowIds[entry.id]);
                      const hasLongContent =
                        (entry.details || '').length > 90 ||
                        (entry.details || '').includes('\n') ||
                        catLabel.length > 52 ||
                        domLabel.length > 52 ||
                        subLabel.length > 52 ||
                        entry.evidences.length > 1;
                      const displayedEvidences = isRowExpanded
                        ? entry.evidences
                        : entry.evidences.slice(0, 1);

                      return (
                        <tr key={entry.id} className="hover:bg-black/15 transition-colors">
                          <td className="py-2 px-2 font-mono-tabular font-semibold text-neutral-900 align-top">
                            {idx + 1}.
                          </td>
                          <td className="py-2 px-2 align-top min-w-0">
                            <div className="text-[11px] font-mono-tabular font-bold text-neutral-800">
                              {entry.categoryCode}
                            </div>
                            <div
                              className={`font-semibold text-neutral-900 text-xs leading-snug break-words ${
                                isRowExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              <BilingualText
                                text={catLabel}
                                italicClassName="italic font-normal text-neutral-700"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 align-top min-w-0">
                            <div className="text-[11px] font-mono-tabular font-bold text-neutral-800">
                              {entry.domainCode}
                            </div>
                            <div
                              className={`font-medium text-neutral-900 text-xs leading-snug break-words ${
                                isRowExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              <BilingualText
                                text={domLabel}
                                italicClassName="italic font-normal text-neutral-700"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-2 align-top min-w-0">
                            <div
                              className={`font-semibold text-neutral-950 text-xs leading-snug break-words ${
                                isRowExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              <BilingualText
                                text={subLabel}
                                italicClassName="italic font-normal text-neutral-700"
                              />
                            </div>
                            {entry.isCustomSubExpertise && (
                              <div
                                className={`text-[11px] font-semibold mt-1 ${
                                  linkedProposal?.status === 'approved'
                                    ? 'text-emerald-700'
                                    : linkedProposal?.status === 'rejected'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                                }`}
                              >
                                {linkedProposal?.status === 'approved'
                                  ? 'Cadangan baharu · Diluluskan Admin'
                                  : linkedProposal?.status === 'rejected'
                                  ? 'Cadangan baharu · Ditolak Admin'
                                  : 'Cadangan baharu · Menunggu semakan Admin'}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top min-w-0">
                            <p
                              className={`text-xs text-neutral-900 leading-snug break-words ${
                                isRowExpanded ? 'whitespace-pre-line' : 'line-clamp-2'
                              }`}
                            >
                              {entry.details}
                            </p>
                            {hasLongContent && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRowIds((prev) => ({
                                    ...prev,
                                    [entry.id]: !prev[entry.id],
                                  }))
                                }
                                className="mt-1 inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                              >
                                {isRowExpanded ? (
                                  <>
                                    See less <ChevronUp className="w-3 h-3" />
                                  </>
                                ) : (
                                  <>
                                    See more <ChevronDown className="w-3 h-3" />
                                  </>
                                )}
                              </button>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top min-w-0">
                            {entry.evidences.length === 0 ? (
                              <span className="text-xs text-neutral-500">-</span>
                            ) : (
                              <div className="space-y-1.5">
                                {displayedEvidences.map((ev) => (
                                  <div
                                    key={ev.id}
                                    className="p-1.5 rounded-lg bg-white/90 border border-black/15 space-y-0.5 text-[11px] min-w-0"
                                  >
                                    <div className="font-semibold text-neutral-900 truncate">
                                      {ev.evidenceTypeLabel}
                                    </div>
                                    {ev.url && (
                                      <a
                                        href={ev.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 text-neutral-900 underline hover:text-black"
                                      >
                                        <ExternalLink className="w-3 h-3 shrink-0" />
                                        <span>Preview</span>
                                      </a>
                                    )}
                                    {ev.driveFileId && (
                                      <button
                                        type="button"
                                        disabled={loadingPreviewId === ev.id}
                                        onClick={() => handlePreviewEvidence(ev)}
                                        className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold text-left disabled:opacity-60"
                                      >
                                        <FileText className="w-3 h-3 shrink-0" />
                                        <span className="underline text-neutral-900 shrink-0">Preview</span>
                                      </button>
                                    )}
                                  </div>
                                ))}
                                {!isRowExpanded && entry.evidences.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedRowIds((prev) => ({
                                        ...prev,
                                        [entry.id]: true,
                                      }))
                                    }
                                    className="text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                                  >
                                    +{entry.evidences.length - 1} bukti lagi (See more)
                                  </button>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top text-[11px] text-neutral-700 font-mono-tabular break-words">
                            {formatKemaskiniTimestamp(entry.updatedAt || recordUpdatedAt) || '-'}
                          </td>
                          <td className="py-2 px-2 text-right align-top">
                            <KemaskiniIconActions
                              onView={() => setViewingEntry({ entry, index: idx })}
                              canEdit={canEdit}
                              onEdit={() => openEditModal(entry, idx)}
                              onDelete={() => setDeletingIndex(idx)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {entries.length > INITIAL_VISIBLE_ROWS && (
                <div className="px-4 py-2.5 bg-white/90 border-t border-black/15 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-neutral-700 font-medium">
                    Memaparkan {visibleEntries.length} daripada {entries.length} rekod kepakaran utama
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllRows((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors"
                  >
                    {showAllRows ? (
                      <>
                        See less (Ringkaskan) <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        See more (+{hiddenCount} rekod lagi) <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          );
        })()}

        {proposals.length > 0 && (
          <div className="px-4 py-3 bg-black/10 border-t border-black/15 text-xs space-y-1.5">
            <p className="font-bold text-neutral-900">
              Status Cadangan Subkepakaran Baharu ({proposals.length})
            </p>
            <div className="space-y-1">
              {proposals.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-900"
                >
                  <div>
                    <span className="font-mono-tabular font-semibold text-neutral-900">
                      {p.domainCode}
                    </span>{' '}
                    · <span className="font-semibold">{p.proposedName}</span>
                    {p.reviewNotes && (
                      <span className="text-neutral-700"> — Catatan Admin: {p.reviewNotes}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-semibold ${
                        p.status === 'approved'
                          ? 'text-emerald-700'
                          : p.status === 'rejected'
                          ? 'text-red-700'
                          : 'text-amber-700'
                      }`}
                    >
                      {p.status === 'approved'
                        ? 'Diluluskan Admin'
                        : p.status === 'rejected'
                        ? 'Ditolak Admin'
                        : 'Menunggu Semakan Admin'}
                    </span>
                    {userAccount.isAdmin && (
                      <button
                        type="button"
                        onClick={() => setDeletingProposal(p)}
                        title="Padam rekod cadangan subkepakaran"
                        aria-label="Padam rekod cadangan subkepakaran"
                        className="p-1 rounded text-red-600 hover:bg-red-50 hover:text-red-700 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deletingProposal !== null}
        title="Padam Rekod Cadangan Subkepakaran"
        description={`Sahkan pemadaman rekod status cadangan "${
          deletingProposal?.proposedName || ''
        }" bagi pengguna ini?`}
        confirmLabel="Padam"
        busy={deletingProposalBusy}
        onConfirm={async () => {
          if (!deletingProposal) return;
          setDeletingProposalBusy(true);
          try {
            await deleteSubkepakaranProposal({
              proposalId: deletingProposal.id,
              staffId: deletingProposal.staffId,
              proposedName: deletingProposal.proposedName,
            });
            onProposalDeleted?.(deletingProposal.id);
            showToast('success', 'Rekod status cadangan subkepakaran berjaya dipadam.');
          } catch (err: any) {
            showToast(
              'error',
              err?.message || 'Gagal memadam rekod status cadangan subkepakaran.'
            );
          } finally {
            setDeletingProposalBusy(false);
            setDeletingProposal(null);
          }
        }}
        onCancel={() => {
          if (!deletingProposalBusy) setDeletingProposal(null);
        }}
      />

      <ConfirmDialog
        open={deletingIndex !== null}
        title="Padam Rekod Kepakaran Utama"
        description={`Sahkan pemadaman rekod "${
          deletingIndex !== null ? entries[deletingIndex]?.subExpertise || '' : ''
        }" daripada senarai Kepakaran Utama Digital dan AI?`}
        confirmLabel="Padam"
        onConfirm={async () => {
          if (deletingIndex === null) return;
          const targetEntry = entries[deletingIndex];
          if (!targetEntry) {
            setDeletingIndex(null);
            return;
          }
          const nextList = entries.filter((_, i) => i !== deletingIndex);
          const centerId = activeProfile?.centerId || userAccount.centerId || '';
          const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
          const targetUid = isOwnRecord
            ? userAccount.uid
            : activeProfile?.uid || userAccount.uid;
          try {
            await deleteSingleDigitalExpertiseEntry({
              staffId: selectedStaffId,
              uid: targetUid,
              centerId,
              departmentId,
              entry: targetEntry,
            });
            onEntriesUpdated(nextList);
            showToast('success', 'Rekod Kepakaran Utama Digital dan AI berjaya dipadam.');
          } catch (err: any) {
            showToast('error', err?.message || 'Gagal memadam rekod Kepakaran Utama Digital dan AI.');
          } finally {
            setDeletingIndex(null);
          }
        }}
        onCancel={() => setDeletingIndex(null)}
      />

      {/* Popup Modal: Borang Kepakaran Utama */}
      {modalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!saving) {
              setModalOpen(false);
              setEditingIndex(null);
            }
          }}
        >
          <form
            onSubmit={handleSubmit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-bold text-[#0B1F3B]">
                  {editingIndex !== null ? 'Kemas Kini' : 'Tambah'} Kepakaran Utama Digital dan AI
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">
                  Pilih kategori, domain dan subkepakaran serta huraikan kepakaran dan lampirkan bukti.
                </p>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setModalOpen(false);
                  setEditingIndex(null);
                }}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg disabled:opacity-50"
                aria-label="Tutup borang kepakaran utama"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-sm text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                  <p className="leading-relaxed">{formError}</p>
                </div>
              )}

              {/* Kategori Kepakaran */}
              <div>
                <label
                  htmlFor="dig-exp-category"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Kategori Kepakaran *
                </label>
                <SearchableSelect
                  id="dig-exp-category"
                  value={categoryCode}
                  options={categoryOptions}
                  onChange={handleCategoryChange}
                  placeholder="-- Pilih Kategori Kepakaran --"
                  searchPlaceholder="Cari kod atau nama kategori..."
                  renderBilingual
                />
                {selectedCategory && selectedCategoryDescription && (
                  <div className="mt-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-2.5">
                    <Info className="w-4 h-4 shrink-0 text-emerald-700 mt-0.5" />
                    <div className="space-y-1 text-xs leading-relaxed">
                      <p className="font-semibold text-emerald-900">
                        Penerangan Kategori ({selectedCategory.code}):
                      </p>
                      <p className="text-emerald-950">{selectedCategoryDescription.bm}</p>
                      <p className="italic text-emerald-800">({selectedCategoryDescription.bi})</p>
                    </div>
                  </div>
                )}
              </div>

              {/* Domain Kepakaran */}
              <div>
                <label
                  htmlFor="dig-exp-domain"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Domain Kepakaran *
                </label>
                <SearchableSelect
                  id="dig-exp-domain"
                  value={domainCode}
                  options={domainOptions}
                  onChange={handleDomainChange}
                  disabled={!selectedCategory}
                  placeholder={
                    selectedCategory
                      ? '-- Pilih Domain Kepakaran --'
                      : '-- Pilih Kategori Kepakaran terlebih dahulu --'
                  }
                  searchPlaceholder="Cari kod atau nama domain..."
                  renderBilingual
                />
              </div>

              {/* Subkepakaran (+ custom text input when "Lain-lain – Cadangan Subkepakaran Baharu" selected) */}
              <div className="space-y-2">
                <label
                  htmlFor="dig-exp-sub"
                  className="block text-sm font-semibold text-slate-800"
                >
                  Subkepakaran *
                </label>
                <SearchableSelect
                  id="dig-exp-sub"
                  value={subExpertiseChoice}
                  options={subExpertiseOptions}
                  onChange={(val) => {
                    setSubExpertiseChoice(val);
                    if (val !== CUSTOM_SUBEXPERTISE_OPTION) {
                      setCustomSubExpertiseText('');
                    }
                    setFormError('');
                  }}
                  disabled={!selectedDomain}
                  placeholder={
                    selectedDomain
                      ? '-- Pilih Subkepakaran --'
                      : '-- Pilih Domain Kepakaran terlebih dahulu --'
                  }
                  searchPlaceholder="Cari subkepakaran..."
                  renderBilingual
                />

                {subExpertiseChoice === CUSTOM_SUBEXPERTISE_OPTION && (
                  <div className="p-3.5 bg-amber-50/70 border border-amber-200 rounded-lg space-y-2">
                    <label
                      htmlFor="dig-exp-custom-sub"
                      className="block text-sm font-semibold text-amber-950"
                    >
                      Cadangan Subkepakaran Baharu *
                    </label>
                    <input
                      id="dig-exp-custom-sub"
                      type="text"
                      required
                      maxLength={240}
                      value={customSubExpertiseText}
                      onChange={(e) => {
                        setCustomSubExpertiseText(e.target.value);
                        setFormError('');
                      }}
                      placeholder="Masukkan nama subkepakaran baharu yang dicadangkan..."
                      className="w-full px-3 py-2 text-sm bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#0B1F3B]"
                    />
                    <p className="text-xs text-amber-800 leading-relaxed">
                      Cadangan ini akan disimpan secara berasingan untuk semakan dan pengesahan Pentadbir Sistem sebelum dimasukkan ke katalog induk.
                    </p>
                  </div>
                )}
              </div>

              {/* Perincian Kepakaran */}
              <div>
                <label
                  htmlFor="dig-exp-details"
                  className="block text-sm font-semibold text-slate-800 mb-1.5"
                >
                  Perincian Kepakaran *
                </label>
                <p className="text-xs text-slate-600 mb-2 leading-relaxed">
                  {DIGITAL_EXPERTISE_DETAILS_HELPER}
                </p>
                <textarea
                  id="dig-exp-details"
                  required
                  rows={5}
                  maxLength={3000}
                  value={details}
                  onChange={(e) => {
                    setDetails(e.target.value);
                    setFormError('');
                  }}
                  placeholder={DIGITAL_EXPERTISE_DETAILS_PLACEHOLDER}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:border-[#0B1F3B]"
                />
              </div>

              {/* Bukti atau Portfolio */}
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-sm font-semibold text-slate-800">
                    Bukti atau Portfolio
                  </label>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Anda boleh menambah satu atau lebih pautan URL dan/atau fail dokumen bukti (PDF/JPG/PNG, maks 15 MB). Fail disimpan secara terkawal di Google Drive IAB.
                  </p>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3.5">
                  {draftEvError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                      {draftEvError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Jenis Bukti / Portfolio (B01–B11)
                      </label>
                      <select
                        value={draftEvTypeCode}
                        onChange={(e) => setDraftEvTypeCode(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        <option value="">--Pilih Jenis Bukti / Portfolio--</option>
                        {DIGITAL_EVIDENCE_TYPES.map((t) => (
                          <option key={t.code} value={t.code}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Pautan URL Portfolio / Bukti
                      </label>
                      <div className="relative">
                        <Link2 className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={draftEvUrl}
                          onChange={(e) => {
                            setDraftEvUrl(e.target.value);
                            setDraftEvError('');
                          }}
                          placeholder="https://..."
                          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Muat Naik Fail (PDF/JPG/PNG)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <label className="flex-1 min-w-0 flex items-center gap-2 px-3 py-2 text-sm font-medium text-[#0B1F3B] bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100">
                          <Upload className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {draftEvFile ? draftEvFile.name : 'Pilih fail dokumen...'}
                          </span>
                          <input
                            type="file"
                            accept=".pdf,image/jpeg,image/jpg,image/png"
                            onChange={(e) => {
                              setDraftEvFile(e.target.files?.[0] || null);
                              setDraftEvError('');
                            }}
                            className="hidden"
                          />
                        </label>
                        {draftEvFile && (
                          <button
                            type="button"
                            onClick={() => {
                              setDraftEvFile(null);
                              setDraftEvError('');
                            }}
                            className="p-2 text-slate-500 hover:text-red-700 bg-white border border-slate-300 rounded-lg"
                            title="Buang fail dipilih"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleAddEvidenceItem}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      <Plus className="w-4 h-4" /> Tambah Bukti ke Senarai
                    </button>
                  </div>

                  {evidences.length > 0 && (
                    <div className="space-y-2 pt-2.5 border-t border-slate-200">
                      <p className="text-xs font-semibold text-slate-700">
                        Senarai Bukti Ditambah ({evidences.length}):
                      </p>
                      <div className="space-y-2">
                        {evidences.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white border border-slate-200 rounded-lg text-sm"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="font-semibold text-[#0B1F3B] truncate">
                                {ev.evidenceTypeLabel}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-xs">
                                {ev.url && (
                                  <a
                                    href={ev.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-blue-700 hover:underline truncate max-w-[260px]"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">{ev.url}</span>
                                  </a>
                                )}
                                {(ev.fileName || ev.driveFileId) && (
                                  <button
                                    type="button"
                                    disabled={loadingPreviewId === ev.id}
                                    onClick={() => handlePreviewEvidence(ev)}
                                    className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-medium"
                                  >
                                    <Eye className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate max-w-[200px]">
                                      {ev.fileName || 'Dokumen Bukti'}
                                    </span>
                                    {ev.fileSize > 0 && (
                                      <span className="text-slate-400 font-mono-tabular">
                                        ({formatBytes(ev.fileSize)})
                                      </span>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveEvidenceItem(ev.id)}
                              className="p-1.5 text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 rounded"
                              title="Buang bukti ini"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setModalOpen(false);
                  setEditingIndex(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Kepakaran'}
              </button>
            </div>
          </form>
        </div>
      )}
      <AdminDigitalTaxonomyModal
        open={adminTaxonomyModalOpen && userAccount.isAdmin}
        onClose={() => {
          if (!savingTaxonomy) setAdminTaxonomyModalOpen(false);
        }}
        saving={savingTaxonomy}
        taxonomy={activeTaxonomy}
        onSave={async (updated) => {
          setSavingTaxonomy(true);
          try {
            await saveSystemSettings({ digitalExpertiseTaxonomy: updated });
            await getSystemSettings().catch(() => null);
            await onSystemSettingsUpdated?.();
            setAdminTaxonomyModalOpen(false);
            showToast(
              'success',
              'Taksonomi Kategori, Domain dan Subkepakaran berjaya disimpan.'
            );
          } catch (err: unknown) {
            const msg =
              err instanceof Error
                ? err.message
                : 'Gagal menyimpan taksonomi kepakaran digital.';
            showToast('error', msg);
          } finally {
            setSavingTaxonomy(false);
          }
        }}
      />
      <KemaskiniRecordDetailModal
        open={Boolean(viewingEntry)}
        title={
          viewingEntry
            ? normalizeKnownBiBmToBmBi(viewingEntry.entry.subExpertise)
            : 'Butiran Kepakaran Digital & AI'
        }
        subtitle="Kepakaran Utama Digital dan AI"
        fields={
          viewingEntry
            ? [
                {
                  label: 'Kategori Kepakaran',
                  value: `${viewingEntry.entry.categoryCode} · ${normalizeKnownBiBmToBmBi(
                    viewingEntry.entry.categoryName
                  )}`,
                  fullWidth: true,
                },
                {
                  label: 'Domain Kepakaran',
                  value: `${viewingEntry.entry.domainCode} · ${normalizeKnownBiBmToBmBi(
                    viewingEntry.entry.domainName
                  )}`,
                  fullWidth: true,
                },
                {
                  label: 'Subkepakaran',
                  value: normalizeKnownBiBmToBmBi(viewingEntry.entry.subExpertise),
                  fullWidth: true,
                },
                {
                  label: 'Perincian Kepakaran',
                  value: viewingEntry.entry.details || '-',
                  fullWidth: true,
                },
                {
                  label: 'Bukti',
                  value:
                    viewingEntry.entry.evidences.length === 0 ? (
                      '-'
                    ) : (
                      <div className="space-y-1.5">
                        {viewingEntry.entry.evidences.map((ev) => (
                          <div key={ev.id} className="text-xs">
                            <span className="font-semibold">{ev.evidenceTypeLabel}</span>
                            {ev.url && (
                              <div>
                                <a
                                  href={ev.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-sky-700 underline"
                                >
                                  Preview
                                </a>
                              </div>
                            )}
                            {ev.driveFileId && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => handlePreviewEvidence(ev)}
                                  className="text-emerald-700 underline font-semibold"
                                >
                                  Preview
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    ),
                  fullWidth: true,
                },
                {
                  label: 'Kemaskini Terakhir',
                  value:
                    formatKemaskiniTimestamp(
                      viewingEntry.entry.updatedAt || recordUpdatedAt
                    ) || '-',
                  fullWidth: true,
                },
              ]
            : []
        }
        onClose={() => setViewingEntry(null)}
        onEdit={
          canEdit && viewingEntry
            ? () => openEditModal(viewingEntry.entry, viewingEntry.index)
            : undefined
        }
      />
    </>
  );
};
