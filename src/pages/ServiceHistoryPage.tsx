import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  BarChart3,
  Briefcase,
  Building2,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  History,
  List,
  Loader2,
  Plus,
  Search,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  KemaskiniExpandableText,
  KemaskiniIconActions,
  KemaskiniPaginationFooter,
  toggleRowExpansion,
} from '../components/KemaskiniTableControls';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { useToast } from '../components/Toast';
import {
  buildSafeDriveFilePrefix,
  formatBytes,
  formatKemaskiniTimestamp,
  formatOrganizationWithState,
  MALAYSIA_STATES,
} from '../lib/constants';
import { formatStaffFilterLabel } from '../lib/staffDisplay';
import {
  deleteDriveFileApi,
  fetchDriveFileBlob,
  getDriveStatus,
  uploadFileToDriveApi,
  type DriveStatusResponse,
} from '../services/apiClient';
import {
  computeServiceHistoryDuration,
  createServiceHistory,
  deleteServiceHistory,
  subscribeScopedServiceHistory,
  updateServiceHistory,
} from '../services/firestoreService';
import type {
  Department,
  OrganizationCenter,
  ServiceHistoryRecord,
  StaffProfile,
  UserAccount,
} from '../types/iab';

interface ServiceHistoryPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
}

const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];
const SERVICE_HISTORY_DEFAULT_LIMIT = 10;

const CHART_COLORS = [
  '#0B1F3B',
  '#0284C7',
  '#0D9488',
  '#059669',
  '#C69738',
  '#7C3AED',
  '#D97706',
];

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

function formatFirestoreTimestamp(ts: unknown): string {
  return formatKemaskiniTimestamp(ts) || '-';
}

function formatApproxDurationDisplay(
  durationDisplay?: string | null,
  durationYears?: number | null
): string {
  const raw = (durationDisplay || '').trim();
  if (raw) {
    if (raw.startsWith('≈')) return raw;
    if (raw === '< 1 tahun') return '≈ < 1 tahun';
    return `≈ ${raw}`;
  }
  const num = Number(durationYears);
  if (Number.isFinite(num)) {
    return num === 0 ? '≈ < 1 tahun' : `≈ ${num} tahun`;
  }
  return '-';
}

export const ServiceHistoryPage: React.FC<ServiceHistoryPageProps> = ({
  userAccount,
  profiles,
  organizations,
  departments,
}) => {
  const { showToast } = useToast();

  const isSupervisor = Boolean(
    userAccount.isAdmin || userAccount.role === 'L1' || userAccount.role === 'L2'
  );

  const currentYearNum = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const arr: string[] = [];
    for (let y = currentYearNum; y >= 1960; y--) {
      arr.push(String(y));
    }
    return arr;
  }, [currentYearNum]);

  const [records, setRecords] = useState<ServiceHistoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [driveStatus, setDriveStatus] = useState<DriveStatusResponse | null>(null);

  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [viewMode, setViewMode] = useState<'list' | 'history'>('list');
  const [showAllRows, setShowAllRows] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});

  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [staffFilter, setStaffFilter] = useState('ALL');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<ServiceHistoryRecord | null>(null);
  const [formTargetStaffId, setFormTargetStaffId] = useState('');
  const [formPositionTitle, setFormPositionTitle] = useState('');
  const [formOrganizationName, setFormOrganizationName] = useState('');
  const [formState, setFormState] = useState('');
  const [formStartYear, setFormStartYear] = useState('');
  const [formEndYear, setFormEndYear] = useState('');
  const [formEvidenceUrl, setFormEvidenceUrl] = useState('');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formExistingDriveId, setFormExistingDriveId] = useState('');
  const [formExistingFileName, setFormExistingFileName] = useState('');
  const [formExistingMimeType, setFormExistingMimeType] = useState('');
  const [formExistingFileSize, setFormExistingFileSize] = useState(0);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [detailRecord, setDetailRecord] = useState<ServiceHistoryRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ServiceHistoryRecord | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    kind: 'blob' | 'url';
    title: string;
    blobUrl?: string;
    externalUrl?: string;
    mimeType?: string;
    fileName?: string;
  } | null>(null);

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeScopedServiceHistory(
      userAccount,
      (items) => {
        setRecords(items);
        setLoading(false);
      },
      (err: unknown) => {
        const msg =
          err instanceof Error ? err.message : 'Gagal memuatkan rekod Sejarah Perkhidmatan.';
        showToast('error', msg);
        setLoading(false);
      }
    );
    return () => unsub();
  }, [
    userAccount?.uid,
    userAccount?.role,
    userAccount?.isAdmin,
    userAccount?.centerId,
    userAccount?.departmentId,
    userAccount?.staffId,
  ]);

  useEffect(() => {
    getDriveStatus()
      .then(setDriveStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (previewModal?.blobUrl) {
        URL.revokeObjectURL(previewModal.blobUrl);
      }
    };
  }, [previewModal]);

  const orgMap = useMemo(() => new Map(organizations.map((o) => [o.id, o])), [organizations]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.staffId, p])), [profiles]);

  const ownProfile = useMemo(
    () =>
      profiles.find(
        (p) => p.staffId === userAccount.staffId || p.uid === userAccount.uid
      ) || null,
    [profiles, userAccount.staffId, userAccount.uid]
  );

  const ownStaffId = ownProfile?.staffId || userAccount.staffId || '';
  const ownFullName = ownProfile?.fullName || userAccount.displayName || ownStaffId || 'Pegawai';
  const ownCenterId = ownProfile?.centerId || userAccount.centerId || '';
  const ownCenterName =
    ownProfile?.centerName || (ownCenterId ? orgMap.get(ownCenterId)?.name : '') || '';
  const ownDeptId = ownProfile?.departmentId || userAccount.departmentId || '';
  const ownDeptName =
    ownProfile?.departmentName || (ownDeptId ? deptMap.get(ownDeptId)?.name : '') || '';

  const canManageRecord = (rec: ServiceHistoryRecord): boolean => {
    if (userAccount.isAdmin) return true;
    if (rec.uid && rec.uid === userAccount.uid) return true;
    if (ownStaffId && rec.staffId === ownStaffId) return true;
    return false;
  };

  const scopedStaffOptions = useMemo(() => {
    return profiles
      .filter((p) => {
        if (userAccount.isAdmin) return p.status === 'active';
        if (userAccount.role === 'L1')
          return p.centerId === userAccount.centerId && p.status === 'active';
        if (userAccount.role === 'L2')
          return p.departmentId === userAccount.departmentId && p.status === 'active';
        return p.staffId === userAccount.staffId;
      })
      .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '', 'ms'));
  }, [profiles, userAccount]);

  const scopedDepartments = useMemo(() => {
    if (userAccount.isAdmin) return departments;
    if (userAccount.role === 'L1') {
      return departments.filter((d) => d.centerId === userAccount.centerId);
    }
    if (userAccount.role === 'L2') {
      return departments.filter((d) => d.id === userAccount.departmentId);
    }
    return departments.filter((d) => d.id === ownDeptId);
  }, [departments, userAccount, ownDeptId]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    records.forEach((r) => {
      if (r.startYear) set.add(r.startYear);
      if (r.endYear) set.add(r.endYear);
    });
    return Array.from(set).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (yearFilter !== 'ALL') {
        const yNum = parseInt(yearFilter, 10);
        const sNum = parseInt(r.startYear || '0', 10);
        const eNum = parseInt(r.endYear || '0', 10);
        if (r.startYear !== yearFilter && r.endYear !== yearFilter && !(yNum >= sNum && yNum <= eNum)) {
          return false;
        }
      }
      if (deptFilter !== 'ALL' && r.departmentId !== deptFilter) return false;
      if (staffFilter !== 'ALL' && r.staffId !== staffFilter) return false;
      if (q) {
        const haystack = [
          r.positionTitle,
          formatOrganizationWithState(r.organizationName, r.state),
          r.state || '',
          r.staffName,
          r.departmentName,
          r.centerName,
          r.startYear,
          r.endYear,
          r.durationDisplay,
          formatApproxDurationDisplay(r.durationDisplay, r.durationYears),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [records, searchQuery, yearFilter, deptFilter, staffFilter]);

  const visibleRecords = useMemo(
    () => (showAllRows ? filteredRecords : filteredRecords.slice(0, SERVICE_HISTORY_DEFAULT_LIMIT)),
    [filteredRecords, showAllRows]
  );

  const groupedByPeriod = useMemo(() => {
    const groups = new Map<string, ServiceHistoryRecord[]>();
    for (const r of visibleRecords) {
      const yr = r.endYear || r.startYear || 'Lain-lain';
      if (!groups.has(yr)) groups.set(yr, []);
      groups.get(yr)!.push(r);
    }
    return Array.from(groups.entries()).sort(
      (a, b) => (parseInt(b[0], 10) || 0) - (parseInt(a[0], 10) || 0)
    );
  }, [visibleRecords]);

  const analyticsRecords = useMemo(() => {
    return records.filter((r) => {
      if (deptFilter !== 'ALL' && r.departmentId !== deptFilter) return false;
      if (staffFilter !== 'ALL' && r.staffId !== staffFilter) return false;
      return true;
    });
  }, [records, deptFilter, staffFilter]);

  const analyticsSummary = useMemo(() => {
    const total = analyticsRecords.length;
    const totalYears = analyticsRecords.reduce((sum, r) => sum + (Number(r.durationYears) || 0), 0);
    const staffSet = new Set(analyticsRecords.map((r) => r.staffId));
    const orgSet = new Set(
      analyticsRecords.map((r) => r.organizationName.trim().toLowerCase()).filter(Boolean)
    );
    const avgDuration = total > 0 ? Math.round((totalYears / total) * 10) / 10 : 0;

    const byDeptMap = new Map<string, { label: string; count: number; years: number }>();
    for (const r of analyticsRecords) {
      const deptLabel =
        r.departmentName || deptMap.get(r.departmentId)?.name || 'Lain-lain Jabatan';
      const cur = byDeptMap.get(deptLabel) || { label: deptLabel, count: 0, years: 0 };
      cur.count += 1;
      cur.years += Number(r.durationYears) || 0;
      byDeptMap.set(deptLabel, cur);
    }
    const byDept = Array.from(byDeptMap.values())
      .map((d, idx) => ({
        ...d,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    const staffSummaryMap = new Map<
      string,
      {
        staffId: string;
        staffName: string;
        departmentName: string;
        centerName: string;
        total: number;
        totalYears: number;
        latestPosition: string;
        latestOrg: string;
        latestEndYear: string;
      }
    >();

    for (const r of analyticsRecords) {
      const cur = staffSummaryMap.get(r.staffId) || {
        staffId: r.staffId,
        staffName: r.staffName || r.staffId,
        departmentName: r.departmentName || deptMap.get(r.departmentId)?.name || '-',
        centerName: r.centerName || orgMap.get(r.centerId)?.name || '-',
        total: 0,
        totalYears: 0,
        latestPosition: r.positionTitle,
        latestOrg: formatOrganizationWithState(r.organizationName, r.state),
        latestEndYear: r.endYear || '-',
      };
      cur.total += 1;
      cur.totalYears += Number(r.durationYears) || 0;
      if ((parseInt(r.endYear || '0', 10) || 0) > (parseInt(cur.latestEndYear || '0', 10) || 0)) {
        cur.latestEndYear = r.endYear;
        cur.latestPosition = r.positionTitle;
        cur.latestOrg = formatOrganizationWithState(r.organizationName, r.state);
      }
      staffSummaryMap.set(r.staffId, cur);
    }

    const byStaff = Array.from(staffSummaryMap.values()).sort(
      (a, b) => b.total - a.total || b.totalYears - a.totalYears || a.staffName.localeCompare(b.staffName, 'ms')
    );

    return {
      total,
      totalYears,
      staffCount: staffSet.size,
      orgCount: orgSet.size,
      avgDuration,
      byDept,
      byStaff,
    };
  }, [analyticsRecords, deptMap, orgMap]);

  const durationCalc = useMemo(
    () => computeServiceHistoryDuration(formStartYear, formEndYear),
    [formStartYear, formEndYear]
  );

  const openCreateModal = () => {
    if (!ownStaffId && !userAccount.isAdmin) {
      showToast('error', 'ID Pegawai tidak ditemui pada akaun anda. Sila hubungi Pentadbir.');
      return;
    }
    setEditingRecord(null);
    setFormTargetStaffId(ownStaffId || scopedStaffOptions[0]?.staffId || '');
    setFormPositionTitle('');
    setFormOrganizationName('');
    setFormState('');
    setFormStartYear('');
    setFormEndYear('');
    setFormEvidenceUrl('');
    setFormFile(null);
    setFormExistingDriveId('');
    setFormExistingFileName('');
    setFormExistingMimeType('');
    setFormExistingFileSize(0);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (rec: ServiceHistoryRecord) => {
    if (!canManageRecord(rec)) {
      showToast('error', 'Anda hanya dibenarkan mengubah rekod milik sendiri.');
      return;
    }
    setEditingRecord(rec);
    setFormTargetStaffId(rec.staffId);
    setFormPositionTitle(rec.positionTitle);
    setFormOrganizationName(rec.organizationName);
    setFormState(rec.state || '');
    setFormStartYear(rec.startYear || '');
    setFormEndYear(rec.endYear || '');
    setFormEvidenceUrl(rec.evidenceUrl || '');
    setFormFile(null);
    setFormExistingDriveId(rec.evidenceDriveFileId || '');
    setFormExistingFileName(rec.evidenceFileName || '');
    setFormExistingMimeType(rec.evidenceMimeType || '');
    setFormExistingFileSize(rec.evidenceFileSize || 0);
    setFormError('');
    setModalOpen(true);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.includes(file.type)) {
      setFormError('Format fail tidak disokong. Sila muat naik fail PDF, JPG atau PNG sahaja.');
      e.target.value = '';
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setFormError('Saiz fail melebihi had maksimum 15 MB.');
      e.target.value = '';
      return;
    }
    setFormError('');
    setFormFile(file);
  };

  const handleClearExistingDriveFile = () => {
    setFormExistingDriveId('');
    setFormExistingFileName('');
    setFormExistingMimeType('');
    setFormExistingFileSize(0);
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanPos = formPositionTitle.trim();
    if (!cleanPos) {
      setFormError('Nama Jawatan wajib diisi.');
      return;
    }
    const cleanOrg = formOrganizationName.trim();
    if (!cleanOrg) {
      setFormError('Nama Organisasi wajib diisi.');
      return;
    }
    const cleanState = formState.trim();
    if (!cleanState) {
      setFormError('Sila pilih Negeri.');
      return;
    }
    if (!formStartYear) {
      setFormError('Sila pilih Tahun Mula.');
      return;
    }
    if (!formEndYear) {
      setFormError('Sila pilih Tahun Akhir.');
      return;
    }
    if (!durationCalc.valid) {
      setFormError(durationCalc.error || 'Tahun Mula dan Tahun Akhir tidak sah.');
      return;
    }

    const rawUrl = formEvidenceUrl.trim();
    const safeUrl = rawUrl ? formatSafeExternalUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      setFormError('Format pautan URL bukti tidak sah. Gunakan pautan https:// atau http://.');
      return;
    }

    const resolvedTargetStaffId = editingRecord
      ? editingRecord.staffId
      : userAccount.isAdmin && formTargetStaffId
      ? formTargetStaffId
      : ownStaffId;
    if (!resolvedTargetStaffId) {
      setFormError('Sila pilih pegawai yang berkaitan.');
      return;
    }
    const targetProfile = profileMap.get(resolvedTargetStaffId);
    const resolvedStaffName = editingRecord
      ? editingRecord.staffName
      : targetProfile?.fullName || ownFullName;
    const resolvedUid = editingRecord
      ? editingRecord.uid
      : targetProfile?.uid || userAccount.uid;
    const resolvedCenterId = editingRecord
      ? editingRecord.centerId
      : targetProfile?.centerId || ownCenterId;
    const resolvedCenterName = editingRecord
      ? editingRecord.centerName
      : targetProfile?.centerName ||
        (resolvedCenterId ? orgMap.get(resolvedCenterId)?.name : '') ||
        ownCenterName;
    const resolvedDeptId = editingRecord
      ? editingRecord.departmentId
      : targetProfile?.departmentId || ownDeptId;
    const resolvedDeptName = editingRecord
      ? editingRecord.departmentName
      : targetProfile?.departmentName ||
        (resolvedDeptId ? deptMap.get(resolvedDeptId)?.name : '') ||
        ownDeptName;

    setSaving(true);
    let newlyUploadedDriveId = '';

    try {
      let nextDriveFileId = formExistingDriveId;
      let nextFileName = formExistingFileName;
      let nextMimeType = formExistingMimeType;
      let nextFileSize = formExistingFileSize;

      if (formFile) {
        const prefix = buildSafeDriveFilePrefix(
          resolvedStaffName || resolvedTargetStaffId,
          resolvedTargetStaffId
        );
        const uploaded = await uploadFileToDriveApi({
          file: formFile,
          fileName: `${prefix}_SejarahPerkhidmatan_${formFile.name}`,
          staffId: resolvedTargetStaffId,
          staffName: resolvedStaffName,
          staffEmail: targetProfile?.officialEmail || userAccount.email,
          category: 'Sijil Lain',
        });
        newlyUploadedDriveId = uploaded.fileId;
        nextDriveFileId = uploaded.fileId;
        nextFileName = uploaded.fileName || formFile.name;
        nextMimeType = uploaded.mimeType || formFile.type;
        nextFileSize = uploaded.size || formFile.size;
      }

      if (editingRecord) {
        const oldDriveId = editingRecord.evidenceDriveFileId;
        await updateServiceHistory(editingRecord, {
          staffName: resolvedStaffName,
          centerId: resolvedCenterId,
          centerName: resolvedCenterName,
          departmentId: resolvedDeptId,
          departmentName: resolvedDeptName,
          positionTitle: cleanPos,
          organizationName: cleanOrg,
          state: cleanState,
          startYear: formStartYear,
          endYear: formEndYear,
          evidenceUrl: safeUrl,
          evidenceDriveFileId: nextDriveFileId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
        });

        if (oldDriveId && oldDriveId !== nextDriveFileId) {
          await deleteDriveFileApi(oldDriveId).catch(() => {});
        }
        showToast('success', 'Rekod Sejarah Perkhidmatan berjaya disimpan.');
      } else {
        await createServiceHistory({
          staffId: resolvedTargetStaffId,
          uid: resolvedUid,
          staffName: resolvedStaffName,
          centerId: resolvedCenterId,
          centerName: resolvedCenterName,
          departmentId: resolvedDeptId,
          departmentName: resolvedDeptName,
          positionTitle: cleanPos,
          organizationName: cleanOrg,
          state: cleanState,
          startYear: formStartYear,
          endYear: formEndYear,
          evidenceUrl: safeUrl,
          evidenceDriveFileId: nextDriveFileId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
          status: 'active',
        });
        showToast('success', 'Rekod Sejarah Perkhidmatan berjaya disimpan.');
      }

      setModalOpen(false);
    } catch (err: unknown) {
      if (newlyUploadedDriveId) {
        await deleteDriveFileApi(newlyUploadedDriveId, true).catch(() => {});
      }
      const message =
        err instanceof Error ? err.message : 'Gagal menyimpan rekod Sejarah Perkhidmatan.';
      setFormError(message);
      showToast('error', message);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeletingId(deleteTarget.id);
    try {
      await deleteServiceHistory(deleteTarget);
      showToast('success', 'Rekod Sejarah Perkhidmatan berjaya dipadam.');
      setDeleteTarget(null);
      if (detailRecord?.id === deleteTarget.id) {
        setDetailRecord(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memadam rekod.';
      showToast('error', msg);
    } finally {
      setDeletingId(null);
    }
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
      title: title || 'Preview',
      externalUrl: safeUrl,
    });
  };

  const scopeBadgeText = useMemo(() => {
    if (userAccount.isAdmin) return 'Akses Pentadbir (Keseluruhan IAB)';
    if (userAccount.role === 'L1') {
      return `Skop Pusat: ${ownCenterName || userAccount.centerId || 'Pusat Saya'}`;
    }
    if (userAccount.role === 'L2') {
      return `Skop Jabatan: ${ownDeptName || userAccount.departmentId || 'Jabatan Saya'}`;
    }
    return `Rekod Pegawai: ${ownFullName}`;
  }, [userAccount, ownCenterName, ownDeptName, ownFullName]);

  const renderRecordActions = (rec: ServiceHistoryRecord) => {
    const editable = canManageRecord(rec);
    return (
      <KemaskiniIconActions
        onView={() => setDetailRecord(rec)}
        canEdit={editable}
        onEdit={() => openEditModal(rec)}
        onDelete={() => setDeleteTarget(rec)}
        disabled={deletingId === rec.id}
        viewTitle="Lihat Perincian"
        editTitle="Kemaskini Rekod"
        deleteTitle="Padam Rekod"
      />
    );
  };

  const renderEvidenceLinks = (rec: ServiceHistoryRecord) => {
    const safeUrl = rec.evidenceUrl ? formatSafeExternalUrl(rec.evidenceUrl) : '';
    const hasAnyEvidence = Boolean(rec.evidenceDriveFileId || safeUrl);
    if (!hasAnyEvidence) {
      return <span className="text-xs text-slate-400">-</span>;
    }
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {rec.evidenceDriveFileId && (
          <button
            type="button"
            onClick={() =>
              handlePreviewDriveFile(
                rec.evidenceDriveFileId,
                rec.positionTitle,
                rec.evidenceMimeType,
                rec.evidenceFileName,
                rec.id
              )
            }
            disabled={loadingPreviewId === rec.id}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 transition-colors whitespace-nowrap"
          >
            {loadingPreviewId === rec.id ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <FileText className="w-3 h-3" />
            )}
            <span className="truncate">Preview</span>
          </button>
        )}
        {safeUrl && (
          <button
            type="button"
            onClick={() =>
              handlePreviewExternalUrl(
                safeUrl,
                `Bukti — ${rec.positionTitle} (${formatOrganizationWithState(rec.organizationName, rec.state)})`
              )
            }
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <Eye className="w-3 h-3" />
            <span>Preview</span>
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* HEADER CARD */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#0B1F3B] text-[#C69738] flex items-center justify-center shrink-0">
                <History className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#0B1F3B]">
                  Sejarah Perkhidmatan
                </h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Pengisian adalah berdasarkan rekod jawatan terdahulu yang pernah disandang oleh pegawai.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                <Users className="w-3.5 h-3.5 text-[#0B1F3B]" />
                {scopeBadgeText}
              </span>
              {userAccount.isAdmin && driveStatus?.status === 'connected' && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Google Drive Bersambung
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg shadow-sm transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#C69738]" />
              <span>Tambah Sejarah Perkhidmatan</span>
            </button>
          </div>
        </div>

        {/* TOP NAVIGATION TABS */}
        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                activeTab === 'records'
                  ? 'bg-white text-[#0B1F3B] shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Rekod Jawatan ({filteredRecords.length})</span>
            </button>
            {isSupervisor && (
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                  activeTab === 'analytics'
                    ? 'bg-white text-[#0B1F3B] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span>Dashboard &amp; Analitik</span>
              </button>
            )}
          </div>

          {activeTab === 'records' && (
            <div className="inline-flex rounded-lg bg-slate-100 p-1 border border-slate-200 w-fit">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white text-[#0B1F3B] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Senarai</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap ${
                  viewMode === 'history'
                    ? 'bg-white text-[#0B1F3B] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Garis Masa Tahun</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* CONTENT BODY */}
      {activeTab === 'records' ? (
        <div className="space-y-4">
          {/* FILTER BAR */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4">
            <div className="flex items-center gap-2 mb-3 text-xs font-semibold text-slate-600 uppercase tracking-wider">
              <Filter className="w-3.5 h-3.5 text-[#0B1F3B]" />
              <span>Carian &amp; Penapis Rekod</span>
            </div>
            <div
              className={
                isSupervisor
                  ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3'
                  : 'grid grid-cols-1 sm:grid-cols-3 gap-3'
              }
            >
              <div className={isSupervisor ? 'relative sm:col-span-2 lg:col-span-1' : 'relative'}>
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari jawatan, organisasi atau pegawai..."
                  className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                />
              </div>

              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
              >
                <option value="ALL">Semua Tahun</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    Tahun {yr}
                  </option>
                ))}
              </select>

              {isSupervisor && (
                <>
                  <select
                    value={deptFilter}
                    onChange={(e) => setDeptFilter(e.target.value)}
                    className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  >
                    <option value="ALL">Semua Jabatan</option>
                    {scopedDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={staffFilter}
                    onChange={(e) => setStaffFilter(e.target.value)}
                    className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  >
                    <option value="ALL">Semua Pegawai</option>
                    {scopedStaffOptions.map((st) => (
                      <option key={st.staffId} value={st.staffId}>
                        {formatStaffFilterLabel(st, organizations, departments)}
                      </option>
                    ))}
                  </select>
                </>
              )}

              <select
                aria-label="Had paparan rekod"
                value={showAllRows ? 'ALL' : '10'}
                onChange={(e) => setShowAllRows(e.target.value === 'ALL')}
                className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
              >
                <option value="10">Papar: 10 Rekod (Default)</option>
                <option value="ALL">Papar: Semua Rekod</option>
              </select>
            </div>
          </div>

          {/* DATA VIEW */}
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#0B1F3B] mb-2" />
              <p className="text-xs font-medium">Memuatkan rekod Sejarah Perkhidmatan...</p>
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <Briefcase className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#0B1F3B]">
                  Tiada Rekod Sejarah Perkhidmatan Ditemui
                </h3>
                <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                  {records.length === 0
                    ? 'Belum ada jawatan terdahulu didaftarkan. Klik butang "Tambah Sejarah Perkhidmatan" untuk mula merekod.'
                    : 'Tiada rekod yang sepadan dengan penapis carian semasa.'}
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
              >
                <Plus className="w-4 h-4 text-[#C69738]" />
                <span>Tambah Sejarah Perkhidmatan</span>
              </button>
            </div>
          ) : viewMode === 'list' ? (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              <div className="hidden lg:block">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col className={isSupervisor ? 'w-[4%]' : 'w-[5%]'} />
                    {isSupervisor && <col className="w-[13%]" />}
                    <col className={isSupervisor ? 'w-[18%]' : 'w-[23%]'} />
                    <col className={isSupervisor ? 'w-[17%]' : 'w-[21%]'} />
                    <col className={isSupervisor ? 'w-[10%]' : 'w-[11%]'} />
                    <col className={isSupervisor ? 'w-[9%]' : 'w-[10%]'} />
                    <col className="w-[9%]" />
                    <col className={isSupervisor ? 'w-[11%]' : 'w-[12%]'} />
                    <col className="w-[9%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                      <th className="py-3 px-2">Bil.</th>
                      {isSupervisor && <th className="py-3 px-2">Pegawai / Jabatan</th>}
                      <th className="py-3 px-2">Nama Jawatan</th>
                      <th className="py-3 px-2">Nama Organisasi</th>
                      <th className="py-3 px-2 text-center">Tahun Mula – Akhir</th>
                      <th className="py-3 px-2 text-center">Tempoh</th>
                      <th className="py-3 px-2">Bukti</th>
                      <th className="py-3 px-2">Kemaskini</th>
                      <th className="py-3 px-2.5 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {visibleRecords.map((rec, idx) => {
                      const kemaskiniLabel = formatFirestoreTimestamp(rec.updatedAt || rec.createdAt);
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-2 font-mono-tabular text-slate-500 align-top">
                            {idx + 1}.
                          </td>
                          {isSupervisor && (
                            <td className="py-3 px-2 align-top min-w-0 break-words">
                              <p className="font-semibold text-[#0B1F3B]">{rec.staffName}</p>
                              <p className="text-[11px] text-slate-500">
                                {rec.departmentName || '-'}
                              </p>
                            </td>
                          )}
                          <td className="py-3 px-2 font-semibold text-[#0B1F3B] align-top min-w-0">
                            <KemaskiniExpandableText
                              text={rec.positionTitle}
                              expanded={Boolean(expandedRowIds[`${rec.id}-pos`])}
                              onToggle={() =>
                                setExpandedRowIds((prev) =>
                                  toggleRowExpansion(prev, `${rec.id}-pos`)
                                )
                              }
                              maxChars={60}
                            />
                          </td>
                          <td className="py-3 px-2 text-slate-700 align-top min-w-0">
                            <KemaskiniExpandableText
                              text={formatOrganizationWithState(rec.organizationName, rec.state)}
                              expanded={Boolean(expandedRowIds[`${rec.id}-org`])}
                              onToggle={() =>
                                setExpandedRowIds((prev) =>
                                  toggleRowExpansion(prev, `${rec.id}-org`)
                                )
                              }
                              maxChars={60}
                            />
                          </td>
                          <td className="py-3 px-2 font-mono-tabular text-center text-slate-700 align-top">
                            {rec.startYear} – {rec.endYear}
                          </td>
                          <td className="py-3 px-2 text-center align-top">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                              {formatApproxDurationDisplay(rec.durationDisplay, rec.durationYears)}
                            </span>
                          </td>
                          <td className="py-3 px-2 align-top min-w-0">{renderEvidenceLinks(rec)}</td>
                          <td className="py-3 px-2 text-[11px] font-mono-tabular text-slate-500 align-top break-words">
                            {kemaskiniLabel}
                          </td>
                          <td className="py-3 px-2.5 text-right align-top">{renderRecordActions(rec)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Card View */}
              <div className="lg:hidden divide-y divide-slate-200">
                {visibleRecords.map((rec, idx) => {
                  const kemaskiniLabel = formatFirestoreTimestamp(rec.updatedAt || rec.createdAt);
                  return (
                    <div key={rec.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-mono-tabular text-slate-500">
                            #{idx + 1} · {rec.startYear} – {rec.endYear}
                          </p>
                          <div className="text-sm font-bold text-[#0B1F3B] mt-0.5">
                            <KemaskiniExpandableText
                              text={rec.positionTitle}
                              expanded={Boolean(expandedRowIds[`${rec.id}-pos`])}
                              onToggle={() =>
                                setExpandedRowIds((prev) =>
                                  toggleRowExpansion(prev, `${rec.id}-pos`)
                                )
                              }
                              maxChars={60}
                            />
                          </div>
                          <div className="text-xs text-slate-600 mt-0.5">
                            <KemaskiniExpandableText
                              text={formatOrganizationWithState(rec.organizationName, rec.state)}
                              expanded={Boolean(expandedRowIds[`${rec.id}-org`])}
                              onToggle={() =>
                                setExpandedRowIds((prev) =>
                                  toggleRowExpansion(prev, `${rec.id}-org`)
                                )
                              }
                              maxChars={60}
                            />
                          </div>
                          {isSupervisor && (
                            <p className="text-[11px] text-slate-500 mt-1">
                              Pegawai: <span className="font-semibold text-slate-700">{rec.staffName}</span>{' '}
                              ({rec.departmentName || '-'})
                            </p>
                          )}
                        </div>
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 shrink-0 whitespace-nowrap">
                          {formatApproxDurationDisplay(rec.durationDisplay, rec.durationYears)}
                        </span>
                      </div>
                      <div className="pt-1">{renderEvidenceLinks(rec)}</div>
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-mono-tabular text-slate-500">
                          Kemaskini: {kemaskiniLabel}
                        </span>
                        {renderRecordActions(rec)}
                      </div>
                    </div>
                  );
                })}
              </div>

              <KemaskiniPaginationFooter
                totalCount={filteredRecords.length}
                showAll={showAllRows}
                onToggleShowAll={() => setShowAllRows((prev) => !prev)}
                initialLimit={SERVICE_HISTORY_DEFAULT_LIMIT}
                noun="rekod sejarah perkhidmatan"
              />
            </div>
          ) : (
            /* GARIS MASA MENGIKUT TAHUN AKHIR */
            <div className="space-y-4">
              {groupedByPeriod.map(([yr, list]) => (
                <div
                  key={yr}
                  className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
                >
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#0B1F3B]" />
                      <span className="text-xs font-bold text-[#0B1F3B] uppercase tracking-wider">
                        Tamat Tahun {yr}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-600">
                      {list.length} rekod
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {list.map((rec) => (
                      <div
                        key={rec.id}
                        className="p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-3 hover:bg-slate-50/70"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-[#0B1F3B]">
                              {rec.positionTitle}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 whitespace-nowrap">
                              {rec.startYear} – {rec.endYear} (
                              {formatApproxDurationDisplay(rec.durationDisplay, rec.durationYears)})
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            <Building2 className="w-3.5 h-3.5 inline mr-1 text-slate-400" />
                            {formatOrganizationWithState(rec.organizationName, rec.state)}
                          </p>
                          {isSupervisor && (
                            <p className="text-[11px] text-slate-500">
                              Pegawai: <span className="font-semibold text-slate-700">{rec.staffName}</span> ·{' '}
                              {rec.departmentName || '-'}
                            </p>
                          )}
                          <div className="pt-1 flex flex-wrap items-center gap-3">
                            {renderEvidenceLinks(rec)}
                            <span className="text-[11px] font-mono-tabular text-slate-500">
                              Kemaskini: {formatFirestoreTimestamp(rec.updatedAt || rec.createdAt)}
                            </span>
                          </div>
                        </div>
                        {renderRecordActions(rec)}
                      </div>
                    ))}
                  </div>
                </div>
              ))}

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <KemaskiniPaginationFooter
                  totalCount={filteredRecords.length}
                  showAll={showAllRows}
                  onToggleShowAll={() => setShowAllRows((prev) => !prev)}
                  initialLimit={SERVICE_HISTORY_DEFAULT_LIMIT}
                  noun="rekod sejarah perkhidmatan"
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        /* SUPERVISOR ANALYTICS TAB */
        <div className="space-y-5">
          {/* Analytics Filters */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Jabatan</option>
              {scopedDepartments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="ALL">Semua Pegawai</option>
              {scopedStaffOptions.map((st) => (
                <option key={st.staffId} value={st.staffId}>
                  {formatStaffFilterLabel(st, organizations, departments)}
                </option>
              ))}
            </select>
          </div>

          {/* KPI Flashcards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Jumlah Rekod Jawatan
              </p>
              <p className="text-2xl font-bold text-[#0B1F3B] mt-1 font-mono-tabular">
                {analyticsSummary.total}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Jawatan terdahulu direkod</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Pegawai Terlibat
              </p>
              <p className="text-2xl font-bold text-sky-700 mt-1 font-mono-tabular">
                {analyticsSummary.staffCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Pegawai mempunyai rekod</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Jumlah Tempoh Terdahulu
              </p>
              <p className="text-2xl font-bold text-emerald-700 mt-1 font-mono-tabular">
                ≈ {analyticsSummary.totalYears} tahun
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Purata ≈ {analyticsSummary.avgDuration} tahun / rekod
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Kepelbagaian Organisasi
              </p>
              <p className="text-2xl font-bold text-amber-700 mt-1 font-mono-tabular">
                {analyticsSummary.orgCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Organisasi berbeza</p>
            </div>
          </div>

          {/* Bar Chart by Department */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#0B1F3B] mb-1">
              Taburan Rekod Sejarah Perkhidmatan Mengikut Jabatan
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              Bilangan rekod jawatan terdahulu yang didaftarkan oleh pegawai bagi setiap jabatan.
            </p>
            {analyticsSummary.byDept.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">Tiada data untuk dipaparkan.</p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analyticsSummary.byDept}
                    layout="vertical"
                    margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                    <YAxis
                      dataKey="label"
                      type="category"
                      width={180}
                      tick={{ fontSize: 11 }}
                    />
                    <Tooltip
                      formatter={(val: unknown) => [`${val} rekod`, 'Bilangan Rekod']}
                    />
                    <Bar dataKey="count" radius={[0, 6, 6, 0]} barSize={22}>
                      {analyticsSummary.byDept.map((entry, index) => (
                        <Cell key={entry.label} fill={CHART_COLORS[index % CHART_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Staff Summary Table */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Ringkasan Sejarah Perkhidmatan Mengikut Pegawai
              </h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[11px]">
                    <th className="py-2.5 px-4 w-12">Bil.</th>
                    <th className="py-2.5 px-4">Pegawai</th>
                    <th className="py-2.5 px-4">Jabatan</th>
                    <th className="py-2.5 px-4 text-center">Bil. Rekod</th>
                    <th className="py-2.5 px-4 text-center">Jumlah Tempoh</th>
                    <th className="py-2.5 px-4">Jawatan Terdahulu Terkini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {analyticsSummary.byStaff.map((s, idx) => (
                    <tr key={s.staffId} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono-tabular text-slate-500">{idx + 1}.</td>
                      <td className="py-2.5 px-4 font-semibold text-[#0B1F3B]">{s.staffName}</td>
                      <td className="py-2.5 px-4 text-slate-600">{s.departmentName}</td>
                      <td className="py-2.5 px-4 text-center font-mono-tabular font-semibold">
                        {s.total}
                      </td>
                      <td className="py-2.5 px-4 text-center font-mono-tabular">
                        {s.totalYears > 0 ? `≈ ${s.totalYears} tahun` : '≈ < 1 tahun'}
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {s.latestPosition} — {s.latestOrg} ({s.latestEndYear})
                      </td>
                    </tr>
                  ))}
                  {analyticsSummary.byStaff.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        Tiada rekod Sejarah Perkhidmatan dijumpai.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#0B1F3B] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-bold">
                  {editingRecord ? 'Kemaskini Sejarah Perkhidmatan' : 'Tambah Sejarah Perkhidmatan'}
                </h3>
                <p className="text-[11px] text-slate-300">
                  Lengkapkan maklumat jawatan terdahulu pegawai.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="text-slate-300 hover:text-white p-1 rounded-md"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 font-medium">
                  {formError}
                </div>
              )}

              {!editingRecord && userAccount.isAdmin && scopedStaffOptions.length > 0 && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Pegawai <span className="text-red-600">*</span>
                  </label>
                  <select
                    value={formTargetStaffId}
                    onChange={(e) => setFormTargetStaffId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs sm:text-sm"
                  >
                    <option value="">--Pilih Pegawai--</option>
                    {scopedStaffOptions.map((st) => (
                      <option key={st.staffId} value={st.staffId}>
                        {formatStaffFilterLabel(st, organizations, departments)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Jawatan <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formPositionTitle}
                  onChange={(e) => setFormPositionTitle(e.target.value)}
                  maxLength={240}
                  placeholder="Contoh: Penolong Kanan Pentadbiran / Pegawai SISC+"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Organisasi <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formOrganizationName}
                  onChange={(e) => setFormOrganizationName(e.target.value)}
                  maxLength={240}
                  placeholder="Contoh: Pejabat Pendidikan Daerah / SMK Seri Indah"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Negeri <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={formState}
                  onChange={(e) => setFormState(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                >
                  <option value="">--Pilih Negeri--</option>
                  {formState && !MALAYSIA_STATES.includes(formState) && (
                    <option value={formState}>{formState}</option>
                  )}
                  {MALAYSIA_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tahun Mula <span className="text-red-600">*</span>
                  </label>
                  <select
                    required
                    value={formStartYear}
                    onChange={(e) => setFormStartYear(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  >
                    <option value="">--Pilih Tahun Mula--</option>
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Tahun Akhir <span className="text-red-600">*</span>
                  </label>
                  <select
                    required
                    value={formEndYear}
                    onChange={(e) => setFormEndYear(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  >
                    <option value="">--Pilih Tahun Akhir--</option>
                    {yearOptions.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* AUTO-CALCULATED TEMPOH */}
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-slate-600 font-semibold">
                  <Clock className="w-4 h-4 text-[#0B1F3B]" />
                  <span>Tempoh Perkhidmatan (Auto Kira)</span>
                </div>
                {formStartYear && formEndYear ? (
                  durationCalc.valid ? (
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                      {formatApproxDurationDisplay(durationCalc.display, durationCalc.years)} ({formStartYear} – {formEndYear})
                    </span>
                  ) : (
                    <span className="text-xs font-semibold text-red-600">
                      {durationCalc.error}
                    </span>
                  )
                ) : (
                  <span className="text-slate-400 italic">
                    Pilih Tahun Mula &amp; Tahun Akhir
                  </span>
                )}
              </div>

              {/* OPTIONAL BUKTI */}
              <div className="pt-2 border-t border-slate-200 space-y-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-0.5">
                    Bukti (Muat naik sijil / surat lantikan atau pautan — tidak wajib)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Boleh dimuat naik sebagai fail (PDF/JPG/PNG, maks 15 MB) dan/atau pautan URL serta dipratonton.
                  </p>
                </div>

                {/* Upload File Input */}
                <div className="space-y-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer text-slate-700 font-medium transition-colors">
                    <Upload className="w-4 h-4 text-[#0B1F3B]" />
                    <span>{formFile ? `Fail dipilih: ${formFile.name}` : 'Pilih Fail Sijil / Dokumen (PDF, JPG, PNG)'}</span>
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>

                  {formFile && (
                    <div className="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-sky-50 border border-sky-200">
                      <span className="text-[11px] font-semibold text-[#0B1F3B] truncate max-w-[240px]">
                        {formFile.name} ({formatBytes(formFile.size)})
                      </span>
                      <button
                        type="button"
                        onClick={() => handlePreviewLocalFile(formFile)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#0B1F3B] bg-white border border-sky-300 rounded hover:bg-sky-100"
                      >
                        <Eye className="w-3 h-3" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setFormFile(null)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                      >
                        <X className="w-3 h-3" />
                        <span>Buang</span>
                      </button>
                    </div>
                  )}

                  {!formFile && formExistingDriveId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-sky-50 border border-sky-200">
                      <span className="text-[11px] font-semibold text-[#0B1F3B] truncate max-w-[240px]">
                        Fail sedia ada: {formExistingFileName || 'Fail Bukti'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            handlePreviewDriveFile(
                              formExistingDriveId,
                              formPositionTitle || 'Bukti Perkhidmatan',
                              formExistingMimeType,
                              formExistingFileName,
                              'modal-existing'
                            )
                          }
                          disabled={loadingPreviewId === 'modal-existing'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-[#0B1F3B] bg-white border border-sky-300 rounded hover:bg-sky-100"
                        >
                          {loadingPreviewId === 'modal-existing' ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Eye className="w-3 h-3" />
                          )}
                          <span>Preview</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearExistingDriveFile}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-red-700 bg-white border border-red-200 rounded hover:bg-red-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Padam Fail</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* External URL Input + Preview */}
                <div>
                  <label className="block font-medium text-slate-600 mb-1">
                    Pautan URL Bukti (Google Drive / Portal / Dokumen Dalam Talian)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      value={formEvidenceUrl}
                      onChange={(e) => setFormEvidenceUrl(e.target.value)}
                      placeholder="https://..."
                      className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                    />
                    {formEvidenceUrl.trim() && (
                      <button
                        type="button"
                        onClick={() =>
                          handlePreviewExternalUrl(
                            formEvidenceUrl,
                            formPositionTitle || 'Preview'
                          )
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

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingRecord ? 'Kemaskini' : 'Simpan'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      {detailRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#0B1F3B] text-white flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold">Perincian Sejarah Perkhidmatan</h3>
                <p className="text-[11px] text-slate-300 font-mono-tabular">{detailRecord.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="text-slate-300 hover:text-white p-1 rounded-md"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div>
                <p className="text-slate-500 font-medium">Nama Jawatan</p>
                <p className="text-base font-bold text-[#0B1F3B] mt-0.5">
                  {detailRecord.positionTitle}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <div className="sm:col-span-2">
                  <p className="text-slate-500 font-medium">Nama Organisasi</p>
                  <p className="font-semibold text-slate-800 mt-0.5">
                    {formatOrganizationWithState(detailRecord.organizationName, detailRecord.state)}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Pegawai</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{detailRecord.staffName}</p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Jabatan / Pusat</p>
                  <p className="text-slate-800 mt-0.5">
                    {detailRecord.departmentName || '-'} · {detailRecord.centerName || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Tahun Mula – Tahun Akhir</p>
                  <p className="font-mono-tabular font-semibold text-[#0B1F3B] mt-0.5">
                    {detailRecord.startYear} – {detailRecord.endYear}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Tempoh</p>
                  <p className="font-semibold text-amber-800 mt-0.5">
                    {formatApproxDurationDisplay(
                      detailRecord.durationDisplay,
                      detailRecord.durationYears
                    )}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <p className="text-slate-500 font-medium mb-1">Bukti</p>
                {renderEvidenceLinks(detailRecord)}
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular">
                <span>Dicipta: {formatFirestoreTimestamp(detailRecord.createdAt)}</span>
                <span>Dikemas kini: {formatFirestoreTimestamp(detailRecord.updatedAt)}</span>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              {canManageRecord(detailRecord) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailRecord;
                    setDetailRecord(null);
                    openEditModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Rekod</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg whitespace-nowrap"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PREVIEW MODAL (DRIVE BLOB OR EXTERNAL URL) */}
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
                  aria-label="Tutup pratonton"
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
                        Jika paparan pratonton tidak muncul kerana sekatan laman luar, sila klik &quot;Buka di Tab Baharu&quot;.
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

      {/* DELETE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Padam Rekod Sejarah Perkhidmatan"
        description={
          deleteTarget
            ? `Adakah anda pasti mahu memadam rekod jawatan "${deleteTarget.positionTitle}" di ${deleteTarget.organizationName} (${deleteTarget.id})? Tindakan ini tidak boleh dipulihkan.`
            : ''
        }
        confirmLabel="Padam"
        variant="danger"
        busy={Boolean(deletingId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deletingId && setDeleteTarget(null)}
      />
    </div>
  );
};
