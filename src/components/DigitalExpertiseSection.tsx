import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Link2,
  Plus,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { SearchableSelect, type SearchableSelectOption } from './SearchableSelect';
import { useToast } from './Toast';
import {
  CUSTOM_SUBEXPERTISE_OPTION,
  DIGITAL_EVIDENCE_TYPES,
  DIGITAL_EXPERTISE_DETAILS_HELPER,
  DIGITAL_EXPERTISE_DETAILS_PLACEHOLDER,
  DIGITAL_EXPERTISE_TAXONOMY,
  buildSafeDriveFilePrefix,
  formatBytes,
} from '../lib/constants';
import {
  deleteDriveFileApi,
  fetchDriveFileBlob,
  uploadFileToDriveApi,
  type DriveStatusResponse,
} from '../services/apiClient';
import {
  createSubkepakaranProposal,
  makeRecordId,
  saveCertificateMetadata,
  saveDigitalExpertise,
} from '../services/firestoreService';
import type {
  Certificate,
  DigitalEvidenceItem,
  DigitalExpertiseEntry,
  StaffProfile,
  SubkepakaranProposal,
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
  onCertificateCreated: (cert: Certificate) => void;
  onOpenPreview: (preview: { title: string; blobUrl: string; mimeType: string }) => void;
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
  onCertificateCreated,
  onOpenPreview,
}) => {
  const { showToast } = useToast();

  // Modal state (STRICTLY 7 FIELDS)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deletingIndex, setDeletingIndex] = useState<number | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);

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
  const [draftEvTypeCode, setDraftEvTypeCode] = useState(DIGITAL_EVIDENCE_TYPES[0].code);
  const [draftEvUrl, setDraftEvUrl] = useState('');
  const [draftEvFile, setDraftEvFile] = useState<File | null>(null);
  const [draftEvError, setDraftEvError] = useState('');

  const selectedCategory = useMemo(
    () => DIGITAL_EXPERTISE_TAXONOMY.find((c) => c.code === categoryCode) || null,
    [categoryCode]
  );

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
    setDraftEvTypeCode(DIGITAL_EVIDENCE_TYPES[0].code);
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

    const cat = DIGITAL_EXPERTISE_TAXONOMY.find((c) => c.code === entry.categoryCode);
    const dom = cat?.domains.find((d) => d.code === entry.domainCode);
    const inCatalog = Boolean(dom?.subExpertise.includes(entry.subExpertise));

    if (entry.isCustomSubExpertise || !inCatalog) {
      setSubExpertiseChoice(CUSTOM_SUBEXPERTISE_OPTION);
      setCustomSubExpertiseText(entry.subExpertise);
    } else {
      setSubExpertiseChoice(entry.subExpertise);
      setCustomSubExpertiseText('');
    }

    setDetails(entry.details);
    setEvidences(
      (entry.evidences || []).map((ev) => ({
        ...ev,
        pendingFile: null,
      }))
    );
    setDraftEvTypeCode(DIGITAL_EVIDENCE_TYPES[0].code);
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

    const evType =
      DIGITAL_EVIDENCE_TYPES.find((t) => t.code === draftEvTypeCode) || DIGITAL_EVIDENCE_TYPES[0];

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
      const msg = 'Sila pilih Kategori Kepakaran (K01–K08).';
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
    try {
      const centerId = activeProfile?.centerId || userAccount.centerId || '';
      const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
      const targetUid =
        activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || userAccount.uid;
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
              driveFileId: uploadRes.fileId,
              driveFolderId: uploadRes.folderId,
              fileName: uploadRes.fileName,
              mimeType: uploadRes.mimeType,
              fileSize: uploadRes.size,
              uploadedBy: userAccount.uid,
              status: 'active',
            };
          await saveCertificateMetadata(certRecord, true);
          onCertificateCreated(certRecord as Certificate);

          finalizedEvidences.push({
            id: item.id,
            evidenceTypeCode: item.evidenceTypeCode,
            evidenceTypeLabel: item.evidenceTypeLabel,
            url: item.url,
            driveFileId: uploadRes.fileId,
            fileName: uploadRes.fileName,
            mimeType: uploadRes.mimeType,
            fileSize: uploadRes.size,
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
      };

      const nextList =
        editingIndex !== null
          ? entries.map((it, idx) => (idx === editingIndex ? nextEntry : it))
          : [...entries, nextEntry];

      const savedEntries = await saveDigitalExpertise({
        staffId: selectedStaffId,
        uid: targetUid,
        centerId,
        departmentId,
        entries: nextList,
      });

      onEntriesUpdated(savedEntries);
      showToast(
        'success',
        isCustomSub
          ? 'Rekod kepakaran disimpan dan cadangan subkepakaran baharu dihantar untuk semakan Pentadbir.'
          : 'Rekod Kepakaran Utama Digital dan AI berjaya disimpan.'
      );
      setModalOpen(false);
      setEditingIndex(null);
      resetModalFields();
    } catch (err: any) {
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
      <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#0B1F3B] tracking-wide uppercase">
              KEPAKARAN UTAMA DIGITAL DAN AI
            </h2>
            <span className="text-xs font-mono-tabular text-slate-500">({entries.length})</span>
          </div>
          {canEdit && (
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> Tambah Kepakaran Utama
            </button>
          )}
        </div>

        {entries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 bg-white">
            Tiada rekod Kepakaran Utama Digital dan AI didaftarkan lagi.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4 w-12">Bil.</th>
                  <th className="py-2.5 px-4 w-56">Kategori Kepakaran</th>
                  <th className="py-2.5 px-4 w-56">Domain Kepakaran</th>
                  <th className="py-2.5 px-4 w-56">Subkepakaran</th>
                  <th className="py-2.5 px-4 min-w-[260px]">Perincian Kepakaran</th>
                  <th className="py-2.5 px-4 min-w-[240px]">Bukti atau Portfolio</th>
                  {canEdit && <th className="py-2.5 px-4 text-right w-40">Tindakan</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {entries.map((entry, idx) => {
                  const linkedProposal = entry.customProposalId
                    ? proposalById.get(entry.customProposalId)
                    : undefined;
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono-tabular font-semibold text-slate-500 align-top">
                        {idx + 1}.
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="text-[11px] font-mono-tabular font-bold text-[#0B1F3B]">
                          {entry.categoryCode}
                        </div>
                        <div className="font-semibold text-slate-800 text-xs">
                          {entry.categoryName}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="text-[11px] font-mono-tabular font-bold text-[#0B1F3B]">
                          {entry.domainCode}
                        </div>
                        <div className="font-medium text-slate-800 text-xs">{entry.domainName}</div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-[#0B1F3B] text-xs">
                          {entry.subExpertise}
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
                      <td className="py-3 px-4 align-top">
                        <p className="text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                          {entry.details}
                        </p>
                      </td>
                      <td className="py-3 px-4 align-top">
                        {entry.evidences.length === 0 ? (
                          <span className="text-xs text-slate-400">Tiada bukti dilampirkan</span>
                        ) : (
                          <div className="space-y-2">
                            {entry.evidences.map((ev) => (
                              <div
                                key={ev.id}
                                className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-[11px]"
                              >
                                <div className="font-semibold text-[#0B1F3B]">
                                  {ev.evidenceTypeLabel}
                                </div>
                                {ev.url && (
                                  <a
                                    href={ev.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all"
                                  >
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                    <span className="truncate max-w-[200px]">{ev.url}</span>
                                  </a>
                                )}
                                {ev.driveFileId && (
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      disabled={loadingPreviewId === ev.id}
                                      onClick={() => handlePreviewEvidence(ev)}
                                      className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-900 font-semibold text-left disabled:opacity-60"
                                    >
                                      <FileText className="w-3 h-3 shrink-0" />
                                      <span className="truncate max-w-[140px]">
                                        {ev.fileName || 'Dokumen Bukti'}
                                      </span>
                                      <span className="underline text-[#0B1F3B]">[Pratonton]</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>
                      {canEdit && (
                        <td className="py-3 px-4 text-right align-top">
                          <div className="inline-flex items-center justify-end gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => openEditModal(entry, idx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-[#0B1F3B] bg-slate-100 hover:bg-slate-200 rounded"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingIndex(idx)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {proposals.length > 0 && (
          <div className="px-4 py-3 bg-amber-50/50 border-t border-amber-200 text-xs space-y-1.5">
            <p className="font-bold text-[#0B1F3B]">
              Status Cadangan Subkepakaran Baharu ({proposals.length})
            </p>
            <div className="space-y-1">
              {proposals.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700"
                >
                  <div>
                    <span className="font-mono-tabular font-semibold text-[#0B1F3B]">
                      {p.domainCode}
                    </span>{' '}
                    · <span className="font-semibold">{p.proposedName}</span>
                    {p.reviewNotes && (
                      <span className="text-slate-500"> — Catatan Admin: {p.reviewNotes}</span>
                    )}
                  </div>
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
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={deletingIndex !== null}
        title="Padam Rekod Kepakaran Utama"
        description={`Sahkan pemadaman rekod "${
          deletingIndex !== null ? entries[deletingIndex]?.subExpertise || '' : ''
        }" daripada senarai Kepakaran Utama Digital dan AI?`}
        confirmLabel="Padam"
        onConfirm={async () => {
          if (deletingIndex === null) return;
          const nextList = entries.filter((_, i) => i !== deletingIndex);
          const centerId = activeProfile?.centerId || userAccount.centerId || '';
          const departmentId = activeProfile?.departmentId || userAccount.departmentId || '';
          const targetUid =
            activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || userAccount.uid;
          const saved = await saveDigitalExpertise({
            staffId: selectedStaffId,
            uid: targetUid,
            centerId,
            departmentId,
            entries: nextList,
          });
          onEntriesUpdated(saved);
          showToast('success', 'Rekod Kepakaran Utama Digital dan AI berjaya dipadam.');
          setDeletingIndex(null);
        }}
        onCancel={() => setDeletingIndex(null)}
      />

      {/* Popup Modal: STRICTLY 7 FORM FIELDS */}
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
                <h4 className="text-sm font-bold text-[#0B1F3B]">
                  {editingIndex !== null ? 'Kemas Kini' : 'Tambah'} Kepakaran Utama Digital dan AI
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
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

            <div className="p-5 overflow-y-auto space-y-4">
              {formError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2.5 text-xs text-red-800">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                  <p className="leading-relaxed">{formError}</p>
                </div>
              )}

              {/* Row 1: Field 1 (Kod Kategori) + Field 2 (Kategori Kepakaran) */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="dig-exp-cat-code"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    1. Kod Kategori
                  </label>
                  <input
                    id="dig-exp-cat-code"
                    type="text"
                    readOnly
                    value={categoryCode || '-'}
                    className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-lg font-mono-tabular font-bold text-[#0B1F3B]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="dig-exp-category"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    2. Kategori Kepakaran *
                  </label>
                  <select
                    id="dig-exp-category"
                    required
                    value={categoryCode}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3B]"
                  >
                    <option value="">-- Pilih Kategori Kepakaran (K01–K08) --</option>
                    {DIGITAL_EXPERTISE_TAXONOMY.map((cat) => (
                      <option key={cat.code} value={cat.code}>
                        {cat.code} – {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Row 2: Field 3 (Kod Domain) + Field 4 (Domain Kepakaran) */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label
                    htmlFor="dig-exp-dom-code"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    3. Kod Domain
                  </label>
                  <input
                    id="dig-exp-dom-code"
                    type="text"
                    readOnly
                    value={domainCode || '-'}
                    className="w-full px-3 py-2 text-sm bg-slate-100 border border-slate-200 rounded-lg font-mono-tabular font-bold text-[#0B1F3B]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label
                    htmlFor="dig-exp-domain"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    4. Domain Kepakaran *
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
                  />
                </div>
              </div>

              {/* Field 5: Subkepakaran (+ custom text input when "Lain-lain – Cadangan Subkepakaran Baharu" selected) */}
              <div className="space-y-2">
                <label
                  htmlFor="dig-exp-sub"
                  className="block text-xs font-semibold text-slate-700"
                >
                  5. Subkepakaran *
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
                />

                {subExpertiseChoice === CUSTOM_SUBEXPERTISE_OPTION && (
                  <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5">
                    <label
                      htmlFor="dig-exp-custom-sub"
                      className="block text-xs font-semibold text-amber-950"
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
                      className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg focus:outline-none focus:border-[#0B1F3B]"
                    />
                    <p className="text-[11px] text-amber-800">
                      Cadangan ini akan disimpan secara berasingan untuk semakan dan pengesahan Pentadbir Sistem sebelum dimasukkan ke katalog induk.
                    </p>
                  </div>
                )}
              </div>

              {/* Field 6: Perincian Kepakaran */}
              <div>
                <label
                  htmlFor="dig-exp-details"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  6. Perincian Kepakaran *
                </label>
                <p className="text-[11px] text-slate-500 mb-1.5 leading-relaxed">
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
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:border-[#0B1F3B]"
                />
              </div>

              {/* Field 7: Bukti atau Portfolio */}
              <div className="space-y-3 pt-1">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    7. Bukti atau Portfolio
                  </label>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Anda boleh menambah satu atau lebih pautan URL dan/atau fail dokumen bukti (PDF/JPG/PNG, maks 15 MB). Fail disimpan secara terkawal di Google Drive IAB.
                  </p>
                </div>

                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  {draftEvError && (
                    <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-[11px] text-red-700">
                      {draftEvError}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Jenis Bukti / Portfolio (B01–B11)
                      </label>
                      <select
                        value={draftEvTypeCode}
                        onChange={(e) => setDraftEvTypeCode(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                      >
                        {DIGITAL_EVIDENCE_TYPES.map((t) => (
                          <option key={t.code} value={t.code}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Pautan URL Portfolio / Bukti
                      </label>
                      <div className="relative">
                        <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                        <input
                          type="text"
                          value={draftEvUrl}
                          onChange={(e) => {
                            setDraftEvUrl(e.target.value);
                            setDraftEvError('');
                          }}
                          placeholder="https://..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Muat Naik Fail (PDF/JPG/PNG)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <label className="flex-1 min-w-0 flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-[#0B1F3B] bg-white border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-100">
                          <Upload className="w-3.5 h-3.5 shrink-0" />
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
                            className="p-1.5 text-slate-500 hover:text-red-700 bg-white border border-slate-300 rounded-lg"
                            title="Buang fail dipilih"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleAddEvidenceItem}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Bukti ke Senarai
                    </button>
                  </div>

                  {evidences.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      <p className="text-[11px] font-semibold text-slate-600">
                        Senarai Bukti Ditambah ({evidences.length}):
                      </p>
                      <div className="space-y-1.5">
                        {evidences.map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-3 px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="font-semibold text-[#0B1F3B] truncate">
                                {ev.evidenceTypeLabel}
                              </p>
                              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                                {ev.url && (
                                  <a
                                    href={ev.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-blue-700 hover:underline truncate max-w-[260px]"
                                  >
                                    <ExternalLink className="w-3 h-3 shrink-0" />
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
                                    <Eye className="w-3 h-3 shrink-0" />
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
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setModalOpen(false);
                  setEditingIndex(null);
                }}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Kepakaran'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
