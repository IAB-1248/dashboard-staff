import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  Building2,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  ExternalLink,
  FileText,
  Filter,
  Globe,
  History,
  Info,
  Layers,
  List,
  Loader2,
  Plus,
  Search,
  Settings,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AdminCatalogModal } from '../components/AdminCatalogModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  KEMASKINI_INITIAL_ROWS,
  KemaskiniExpandableText,
  KemaskiniIconActions,
  KemaskiniPaginationFooter,
  toggleRowExpansion,
} from '../components/KemaskiniTableControls';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { useToast } from '../components/Toast';
import { formatStaffFilterLabel } from '../lib/staffDisplay';
import {
  EXTERNAL_CONTRIBUTION_CATEGORIES,
  EXTERNAL_CONTRIBUTION_DESCRIPTION,
  EXTERNAL_CONTRIBUTION_FORMS,
  EXTERNAL_CONTRIBUTION_LEVELS,
  EXTERNAL_CONTRIBUTION_ROLES,
  buildSafeDriveFilePrefix,
  formatBytes,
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
  computeExternalContributionDurationDays,
  createExternalContribution,
  deleteExternalContribution,
  getSystemSettings,
  saveSystemSettings,
  subscribeScopedExternalContributions,
  updateExternalContribution,
} from '../services/firestoreService';
import type {
  Department,
  ExternalContributionCategory,
  ExternalContributionFormType,
  ExternalContributionLevel,
  ExternalContributionRecord,
  ExternalContributionRole,
  OrganizationCenter,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../types/iab';

interface ExternalContributionsPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings?: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

const CURRENT_YEAR = String(new Date().getFullYear());
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

const CATEGORY_CHART_COLORS = [
  '#0B1F3B',
  '#0284C7',
  '#0D9488',
  '#C69738',
  '#7C3AED',
  '#059669',
];

const LEVEL_CHART_COLORS = [
  '#1E3A8A',
  '#0284C7',
  '#0D9488',
  '#059669',
  '#C69738',
  '#7C3AED',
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

function formatFirestoreTimestamp(ts: unknown): string {
  return formatKemaskiniTimestamp(ts) || '-';
}

export const ExternalContributionsPage: React.FC<ExternalContributionsPageProps> = ({
  userAccount,
  profiles,
  organizations,
  departments,
  sysSettings: initialSettings = null,
  onSystemSettingsUpdated,
}) => {
  const { showToast } = useToast();

  const isSupervisor = Boolean(
    userAccount.isAdmin || userAccount.role === 'L1' || userAccount.role === 'L2'
  );

  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(initialSettings);
  const [adminCatalogOpen, setAdminCatalogOpen] = useState(false);
  const [savingCatalog, setSavingCatalog] = useState(false);

  useEffect(() => {
    setSysSettings(initialSettings);
  }, [initialSettings]);

  const contributionTypeOptions = useMemo(
    () =>
      sysSettings?.externalContributionTypes?.length
        ? sysSettings.externalContributionTypes
        : EXTERNAL_CONTRIBUTION_CATEGORIES.map((c) => c.value),
    [sysSettings?.externalContributionTypes]
  );

  const contributionRoleOptions = useMemo(
    () =>
      sysSettings?.externalContributionRoles?.length
        ? sysSettings.externalContributionRoles
        : [...EXTERNAL_CONTRIBUTION_ROLES],
    [sysSettings?.externalContributionRoles]
  );

  const contributionLevelOptions = useMemo(
    () =>
      sysSettings?.externalContributionLevels?.length
        ? sysSettings.externalContributionLevels
        : [...EXTERNAL_CONTRIBUTION_LEVELS],
    [sysSettings?.externalContributionLevels]
  );

  const [records, setRecords] = useState<ExternalContributionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [driveStatus, setDriveStatus] = useState<DriveStatusResponse | null>(null);

  // Primary navigation inside module
  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [viewMode, setViewMode] = useState<'list' | 'history'>('list');
  const [showDimensionsGuide, setShowDimensionsGuide] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});

  // Filters for Rekod Pegawai
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [staffFilter, setStaffFilter] = useState<string>(isSupervisor ? 'ALL' : userAccount.staffId);
  const [deptFilter, setDeptFilter] = useState<string>('ALL');

  // Filters for Dashboard & Analitik
  const [analyticsYearFilter, setAnalyticsYearFilter] = useState('ALL');
  const [analyticsCategoryFilter, setAnalyticsCategoryFilter] = useState('ALL');
  const [analyticsLevelFilter, setAnalyticsLevelFilter] = useState('ALL');
  const [analyticsCenterFilter, setAnalyticsCenterFilter] = useState('ALL');
  const [analyticsDeptFilter, setAnalyticsDeptFilter] = useState('ALL');

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<ExternalContributionRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [formActivityName, setFormActivityName] = useState('');
  const [formCategory, setFormCategory] = useState<ExternalContributionCategory>('');
  const [formRole, setFormRole] = useState<ExternalContributionRole>('');
  const [formLevel, setFormLevel] = useState<ExternalContributionLevel>('');
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formContributionForms, setFormContributionForms] = useState<
    ExternalContributionFormType[]
  >(['Kepakaran']);
  const [formsDropdownOpen, setFormsDropdownOpen] = useState(false);
  const formsDropdownRef = useRef<HTMLDivElement | null>(null);
  const [formNotes, setFormNotes] = useState('');
  const [formEvidenceUrl, setFormEvidenceUrl] = useState('');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formExistingDriveId, setFormExistingDriveId] = useState('');
  const [formExistingFileName, setFormExistingFileName] = useState('');
  const [formExistingMimeType, setFormExistingMimeType] = useState('');
  const [formExistingFileSize, setFormExistingFileSize] = useState(0);

  // Detail modal, Preview modal, Delete confirm
  const [detailRecord, setDetailRecord] = useState<ExternalContributionRecord | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    title: string;
    blobUrl: string;
    mimeType: string;
    fileName?: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExternalContributionRecord | null>(null);

  // Subscribe to scoped records
  useEffect(() => {
    setLoading(true);
    setLoadError('');
    const unsub = subscribeScopedExternalContributions(
      userAccount,
      (items) => {
        setRecords(items);
        setLoading(false);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : 'Gagal memuatkan rekod Sumbangan Luar.';
        setLoadError(msg);
        setLoading(false);
      }
    );

    getDriveStatus()
      .then(setDriveStatus)
      .catch(() => {});

    return () => unsub();
  }, [
    userAccount.uid,
    userAccount.staffId,
    userAccount.role,
    userAccount.isAdmin,
    userAccount.centerId,
    userAccount.departmentId,
  ]);

  // Close multi-select Bentuk Sumbangan dropdown when clicking outside
  useEffect(() => {
    if (!formsDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (formsDropdownRef.current && !formsDropdownRef.current.contains(e.target as Node)) {
        setFormsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [formsDropdownOpen]);

  // Cleanup blob preview URL on unmount/change
  useEffect(() => {
    return () => {
      if (previewModal?.blobUrl) {
        URL.revokeObjectURL(previewModal.blobUrl);
      }
    };
  }, [previewModal]);

  const ownProfile = useMemo(
    () =>
      profiles.find(
        (p) =>
          (userAccount.staffId && p.staffId === userAccount.staffId) ||
          p.uid === userAccount.uid
      ) || null,
    [profiles, userAccount.staffId, userAccount.uid]
  );

  const orgMap = useMemo(() => new Map(organizations.map((o) => [o.id, o])), [organizations]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const ownCenterId = ownProfile?.centerId || userAccount.centerId || '';
  const ownCenterName = ownProfile?.centerName || orgMap.get(ownCenterId)?.name || '';
  const ownDeptId = ownProfile?.departmentId || userAccount.departmentId || '';
  const ownDeptName = ownProfile?.departmentName || deptMap.get(ownDeptId)?.name || '';
  const ownFullName = ownProfile?.fullName || userAccount.displayName || userAccount.email;
  const ownStaffId = userAccount.staffId || ownProfile?.staffId || '';

  const scopedDepartments = useMemo(() => {
    const active = departments.filter((d) => d.status === 'active');
    if (userAccount.isAdmin) return active;
    if (userAccount.role === 'L1' && userAccount.centerId) {
      return active.filter((d) => d.centerId === userAccount.centerId);
    }
    if (userAccount.role === 'L2' && userAccount.departmentId) {
      return active.filter((d) => d.id === userAccount.departmentId);
    }
    return [];
  }, [departments, userAccount]);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    records.forEach((r) => {
      if (r.year) yrs.add(r.year);
    });
    return Array.from(yrs).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
  }, [records]);

  const canManageRecord = (rec: ExternalContributionRecord) =>
    rec.uid === userAccount.uid ||
    (Boolean(userAccount.staffId) && rec.staffId === userAccount.staffId);

  const scopedRecordsForUserList = useMemo(() => {
    if (isSupervisor) return records;
    return records.filter((r) => canManageRecord(r));
  }, [records, isSupervisor, userAccount.uid, userAccount.staffId]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedRecordsForUserList.filter((rec) => {
      if (isSupervisor && deptFilter !== 'ALL' && rec.departmentId !== deptFilter) return false;
      if (isSupervisor && staffFilter !== 'ALL' && rec.staffId !== staffFilter) return false;
      if (yearFilter !== 'ALL' && rec.year !== yearFilter) return false;
      if (categoryFilter !== 'ALL' && rec.contributionType !== categoryFilter) return false;
      if (levelFilter !== 'ALL' && rec.level !== levelFilter) return false;
      if (!q) return true;
      return (
        rec.activityName.toLowerCase().includes(q) ||
        rec.contributionType.toLowerCase().includes(q) ||
        rec.role.toLowerCase().includes(q) ||
        rec.level.toLowerCase().includes(q) ||
        rec.staffName.toLowerCase().includes(q) ||
        rec.id.toLowerCase().includes(q) ||
        (rec.notes || '').toLowerCase().includes(q) ||
        rec.contributionForms.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [
    scopedRecordsForUserList,
    isSupervisor,
    deptFilter,
    staffFilter,
    yearFilter,
    categoryFilter,
    levelFilter,
    searchQuery,
  ]);

  const visibleRecords = useMemo(
    () => (showAllRows ? filteredRecords : filteredRecords.slice(0, KEMASKINI_INITIAL_ROWS)),
    [filteredRecords, showAllRows]
  );

  const recordsGroupedByYear = useMemo(() => {
    const groups = new Map<string, ExternalContributionRecord[]>();
    for (const rec of visibleRecords) {
      const yr = rec.year || 'Lain-lain';
      const arr = groups.get(yr) || [];
      arr.push(rec);
      groups.set(yr, arr);
    }
    return Array.from(groups.entries()).sort(
      ([yrA], [yrB]) => (parseInt(yrB, 10) || 0) - (parseInt(yrA, 10) || 0)
    );
  }, [visibleRecords]);

  // Analytics derived data
  const analyticsRecords = useMemo(() => {
    return scopedRecordsForUserList.filter((rec) => {
      if (analyticsYearFilter !== 'ALL' && rec.year !== analyticsYearFilter) return false;
      if (analyticsCategoryFilter !== 'ALL' && rec.contributionType !== analyticsCategoryFilter)
        return false;
      if (analyticsLevelFilter !== 'ALL' && rec.level !== analyticsLevelFilter) return false;
      if (userAccount.isAdmin && analyticsCenterFilter !== 'ALL' && rec.centerId !== analyticsCenterFilter)
        return false;
      if (isSupervisor && analyticsDeptFilter !== 'ALL' && rec.departmentId !== analyticsDeptFilter)
        return false;
      return true;
    });
  }, [
    scopedRecordsForUserList,
    analyticsYearFilter,
    analyticsCategoryFilter,
    analyticsLevelFilter,
    analyticsCenterFilter,
    analyticsDeptFilter,
    userAccount.isAdmin,
    isSupervisor,
  ]);

  const analyticsStats = useMemo(() => {
    const total = analyticsRecords.length;
    const staffSet = new Set(analyticsRecords.map((r) => r.staffId));
    const currentYearCount = analyticsRecords.filter((r) => r.year === CURRENT_YEAR).length;

    const byCategory = contributionTypeOptions.map((catValue, idx) => {
      const count = analyticsRecords.filter((r) => r.contributionType === catValue).length;
      return {
        category: catValue,
        shortName: catValue.replace('Sumbangan ', '').replace('Penglibatan ', ''),
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
        color: CATEGORY_CHART_COLORS[idx % CATEGORY_CHART_COLORS.length],
      };
    });

    const byLevel = contributionLevelOptions.map((lvl, idx) => {
      const count = analyticsRecords.filter((r) => r.level === lvl).length;
      return {
        level: lvl,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
        color: LEVEL_CHART_COLORS[idx % LEVEL_CHART_COLORS.length],
      };
    });

    const topCategory = [...byCategory].sort((a, b) => b.count - a.count)[0];
    const topLevel = [...byLevel].sort((a, b) => b.count - a.count)[0];

    // Summary by Staff
    const staffSummaryMap = new Map<
      string,
      {
        staffId: string;
        staffName: string;
        departmentName: string;
        centerName: string;
        total: number;
        latestYear: string;
        catCounts: Map<string, number>;
        levelSet: Set<string>;
      }
    >();

    for (const r of analyticsRecords) {
      const cur = staffSummaryMap.get(r.staffId) || {
        staffId: r.staffId,
        staffName: r.staffName || r.staffId,
        departmentName: r.departmentName || deptMap.get(r.departmentId)?.name || '-',
        centerName: r.centerName || orgMap.get(r.centerId)?.name || '-',
        total: 0,
        latestYear: r.year || '-',
        catCounts: new Map<string, number>(),
        levelSet: new Set<string>(),
      };
      cur.total += 1;
      if ((parseInt(r.year || '0', 10) || 0) > (parseInt(cur.latestYear || '0', 10) || 0)) {
        cur.latestYear = r.year;
      }
      cur.catCounts.set(r.contributionType, (cur.catCounts.get(r.contributionType) || 0) + 1);
      cur.levelSet.add(r.level);
      staffSummaryMap.set(r.staffId, cur);
    }

    const byStaff = Array.from(staffSummaryMap.values())
      .map((s) => {
        let dominantCategory = '-';
        let maxC = 0;
        s.catCounts.forEach((c, cat) => {
          if (c > maxC) {
            maxC = c;
            dominantCategory = cat;
          }
        });
        return {
          ...s,
          dominantCategory,
          levelsCount: s.levelSet.size,
        };
      })
      .sort((a, b) => b.total - a.total || a.staffName.localeCompare(b.staffName, 'ms'));

    // Summary by Year
    const yearSummaryMap = new Map<
      string,
      {
        year: string;
        total: number;
        staffSet: Set<string>;
        nationalOrIntl: number;
      }
    >();
    for (const r of analyticsRecords) {
      const yr = r.year || '-';
      const cur = yearSummaryMap.get(yr) || {
        year: yr,
        total: 0,
        staffSet: new Set<string>(),
        nationalOrIntl: 0,
      };
      cur.total += 1;
      cur.staffSet.add(r.staffId);
      if (r.level === 'Kebangsaan' || r.level === 'Antarabangsa') {
        cur.nationalOrIntl += 1;
      }
      yearSummaryMap.set(yr, cur);
    }

    const byYear = Array.from(yearSummaryMap.values())
      .map((y) => ({
        year: y.year,
        total: y.total,
        staffCount: y.staffSet.size,
        nationalOrIntl: y.nationalOrIntl,
      }))
      .sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));

    return {
      total,
      staffCount: staffSet.size,
      currentYearCount,
      topCategory: topCategory && topCategory.count > 0 ? topCategory : null,
      topLevel: topLevel && topLevel.count > 0 ? topLevel : null,
      byCategory,
      byLevel,
      byStaff,
      byYear,
    };
  }, [analyticsRecords, deptMap, orgMap, contributionTypeOptions, contributionLevelOptions]);

  const openCreateModal = () => {
    if (!ownStaffId) {
      showToast('error', 'ID Pegawai tidak ditemui pada akaun anda. Sila hubungi Pentadbir.');
      return;
    }
    setEditingRecord(null);
    setFormActivityName('');
    setFormCategory('');
    setFormRole('');
    setFormLevel('');
    setFormStartDate('');
    setFormEndDate('');
    setFormContributionForms(['Kepakaran']);
    setFormsDropdownOpen(false);
    setFormNotes('');
    setFormEvidenceUrl('');
    setFormFile(null);
    setFormExistingDriveId('');
    setFormExistingFileName('');
    setFormExistingMimeType('');
    setFormExistingFileSize(0);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (rec: ExternalContributionRecord) => {
    if (!canManageRecord(rec)) {
      showToast('error', 'Anda hanya dibenarkan mengubah rekod milik sendiri.');
      return;
    }
    setEditingRecord(rec);
    setFormActivityName(rec.activityName);
    setFormCategory(rec.contributionType);
    setFormRole(rec.role);
    setFormLevel(rec.level);
    setFormStartDate(rec.startDate || '');
    setFormEndDate(rec.endDate || '');
    setFormContributionForms(
      rec.contributionForms?.length ? [...rec.contributionForms] : ['Kepakaran']
    );
    setFormsDropdownOpen(false);
    setFormNotes(rec.notes || '');
    setFormEvidenceUrl(rec.evidenceUrl || '');
    setFormFile(null);
    setFormExistingDriveId(rec.evidenceDriveFileId || '');
    setFormExistingFileName(rec.evidenceFileName || '');
    setFormExistingMimeType(rec.evidenceMimeType || '');
    setFormExistingFileSize(rec.evidenceFileSize || 0);
    setFormError('');
    setModalOpen(true);
  };

  const toggleContributionForm = (formItem: ExternalContributionFormType) => {
    setFormContributionForms((prev) =>
      prev.includes(formItem) ? prev.filter((item) => item !== formItem) : [...prev, formItem]
    );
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

  const durationCalc = useMemo(
    () => computeExternalContributionDurationDays(formStartDate, formEndDate),
    [formStartDate, formEndDate]
  );

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanActivity = formActivityName.trim();
    if (!cleanActivity) {
      setFormError('Sila masukkan nama aktiviti atau program.');
      return;
    }
    if (!formCategory.trim() || !formRole.trim() || !formLevel.trim()) {
      setFormError('Sila pilih Jenis Sumbangan, Peranan Pegawai dan Peringkat Penglibatan.');
      return;
    }
    if (!durationCalc.valid) {
      setFormError(durationCalc.error || 'Sila pilih Tarikh Mula dan Tarikh Tamat yang sah.');
      return;
    }
    if (formContributionForms.length === 0) {
      setFormError('Sila pilih sekurang-kurangnya satu Bentuk Sumbangan.');
      return;
    }

    const rawUrl = formEvidenceUrl.trim();
    const safeUrl = rawUrl ? formatSafeExternalUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      setFormError('Format pautan URL bukti sokongan tidak sah. Gunakan pautan https:// atau http://.');
      return;
    }

    const hasDriveEvidence = Boolean(formFile || formExistingDriveId);
    if (!safeUrl && !hasDriveEvidence) {
      setFormError(
        'Bukti sokongan wajib diisi. Sila muat naik dokumen sokongan atau masukkan pautan URL.'
      );
      return;
    }

    setSaving(true);
    let newlyUploadedDriveId = '';

    try {
      let nextDriveFileId = formExistingDriveId;
      let nextFileName = formExistingFileName;
      let nextMimeType = formExistingMimeType;
      let nextFileSize = formExistingFileSize;

      if (formFile) {
        const prefix = buildSafeDriveFilePrefix(ownFullName || ownStaffId, ownStaffId);
        const uploaded = await uploadFileToDriveApi({
          file: formFile,
          fileName: `${prefix}_SumbanganLuar_${formFile.name}`,
          staffId: ownStaffId,
          staffName: ownFullName,
          staffEmail: userAccount.email,
          category: 'Dokumen Lain',
        });
        newlyUploadedDriveId = uploaded.fileId;
        nextDriveFileId = uploaded.fileId;
        nextFileName = uploaded.fileName || formFile.name;
        nextMimeType = uploaded.mimeType || formFile.type;
        nextFileSize = uploaded.size || formFile.size;
      }

      if (editingRecord) {
        const oldDriveId = editingRecord.evidenceDriveFileId;
        await updateExternalContribution(editingRecord, {
          staffName: ownFullName,
          centerId: ownCenterId,
          centerName: ownCenterName,
          departmentId: ownDeptId,
          departmentName: ownDeptName,
          activityName: cleanActivity,
          contributionType: formCategory,
          role: formRole,
          level: formLevel,
          startDate: formStartDate,
          endDate: formEndDate,
          contributionForms: formContributionForms,
          notes: formNotes.trim(),
          evidenceUrl: safeUrl,
          evidenceDriveFileId: nextDriveFileId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
        });

        // Clean up replaced/removed Drive file only after Firestore update succeeds
        if (oldDriveId && oldDriveId !== nextDriveFileId) {
          await deleteDriveFileApi(oldDriveId).catch(() => {});
        }
        showToast('success', 'Rekod Sumbangan Luar berjaya disimpan.');
      } else {
        await createExternalContribution({
          staffId: ownStaffId,
          uid: userAccount.uid,
          staffName: ownFullName,
          centerId: ownCenterId,
          centerName: ownCenterName,
          departmentId: ownDeptId,
          departmentName: ownDeptName,
          activityName: cleanActivity,
          contributionType: formCategory,
          role: formRole,
          level: formLevel,
          startDate: formStartDate,
          endDate: formEndDate,
          contributionForms: formContributionForms,
          notes: formNotes.trim(),
          evidenceUrl: safeUrl,
          evidenceDriveFileId: nextDriveFileId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
          status: 'active',
        });
        showToast('success', 'Rekod Sumbangan Luar berjaya disimpan.');
      }

      setModalOpen(false);
    } catch (err: unknown) {
      if (newlyUploadedDriveId) {
        await deleteDriveFileApi(newlyUploadedDriveId, true).catch(() => {});
      }
      const message =
        err instanceof Error ? err.message : 'Gagal menyimpan rekod Sumbangan Luar.';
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
      await deleteExternalContribution(deleteTarget);
      showToast('success', 'Rekod Sumbangan Luar berjaya dipadam.');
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

  const handlePreviewDriveFile = async (rec: ExternalContributionRecord) => {
    if (!rec.evidenceDriveFileId) return;
    setLoadingPreviewId(rec.id);
    try {
      const res = await fetchDriveFileBlob(rec.evidenceDriveFileId);
      setPreviewModal({
        title: rec.evidenceFileName || rec.activityName,
        blobUrl: res.blobUrl,
        mimeType: res.mimeType || rec.evidenceMimeType || 'application/pdf',
        fileName: rec.evidenceFileName || res.fileName,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal memaparkan fail daripada Google Drive.';
      showToast('error', msg);
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const selectedCategoryInfo = useMemo(
    () => EXTERNAL_CONTRIBUTION_CATEGORIES.find((c) => c.value === formCategory),
    [formCategory]
  );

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

  const scopedStaffOptions = useMemo(() => {
    return profiles
      .filter((p) => {
        if (userAccount.isAdmin) return p.status === 'active';
        if (userAccount.role === 'L1') return p.centerId === userAccount.centerId && p.status === 'active';
        if (userAccount.role === 'L2') return p.departmentId === userAccount.departmentId && p.status === 'active';
        return p.staffId === userAccount.staffId;
      })
      .sort((a, b) => (a.fullName || '').localeCompare(b.fullName || '', 'ms'));
  }, [profiles, userAccount]);

  const renderRecordActions = (rec: ExternalContributionRecord) => {
    const editable = canManageRecord(rec);
    return (
      <KemaskiniIconActions
        onView={() => setDetailRecord(rec)}
        canEdit={editable}
        onEdit={() => openEditModal(rec)}
        onDelete={() => setDeleteTarget(rec)}
        disabled={deletingId === rec.id}
        viewTitle="Lihat Perincian Rekod"
        editTitle="Kemas Kini Rekod"
        deleteTitle="Padam Rekod"
      />
    );
  };

  const renderEvidenceLinks = (rec: ExternalContributionRecord) => {
    const safeUrl = formatSafeExternalUrl(rec.evidenceUrl || '');
    return (
      <div className="flex flex-wrap items-center gap-2">
        {rec.evidenceDriveFileId && (
          <button
            type="button"
            onClick={() => handlePreviewDriveFile(rec)}
            disabled={loadingPreviewId === rec.id}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#0B1F3B] hover:text-[#14325C] underline underline-offset-2 whitespace-nowrap disabled:opacity-60"
          >
            {loadingPreviewId === rec.id ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#C69738]" />
            )}
            <span className="truncate max-w-[160px]">
              {rec.evidenceFileName || 'Dokumen Bukti'}
            </span>
          </button>
        )}
        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-900 underline underline-offset-2 whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Pautan Bukti</span>
          </a>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-[#0B1F3B] tracking-tight">Sumbangan Luar</h1>
                <p className="text-xs text-slate-500 font-medium">{scopeBadgeText}</p>
              </div>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              {EXTERNAL_CONTRIBUTION_DESCRIPTION}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {userAccount.isAdmin && (
              <button
                type="button"
                onClick={() => setAdminCatalogOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Edit Senarai Pilihan (Admin)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowDimensionsGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Info className="w-4 h-4 text-[#0B1F3B]" />
              <span>6 Dimensi Penilaian</span>
              {showDimensionsGuide ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#F5D076]" />
              <span>Tambah Sumbangan Luar</span>
            </button>
          </div>
        </div>

        {/* Collapsible 6 Dimensions Reference */}
        {showDimensionsGuide && (
          <div className="mt-5 pt-5 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {EXTERNAL_CONTRIBUTION_CATEGORIES.map((dim) => (
              <div
                key={dim.value}
                className="p-3.5 rounded-lg bg-slate-50 border border-slate-200/80 space-y-1"
              >
                <p className="text-xs font-bold text-[#0B1F3B]">{dim.label}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{dim.description}</p>
              </div>
            ))}
          </div>
        )}

        {/* Primary View Tabs */}
        <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('records')}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                activeTab === 'records'
                  ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <List className="w-4 h-4" />
              <span>Rekod Sumbangan ({scopedRecordsForUserList.length})</span>
            </button>
            {isSupervisor && (
              <button
                type="button"
                onClick={() => setActiveTab('analytics')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  activeTab === 'analytics'
                    ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                <span>Dashboard &amp; Analitik</span>
              </button>
            )}
          </div>

          {activeTab === 'records' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-slate-100 text-[#0B1F3B] border-slate-400'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span>Senarai</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  viewMode === 'history'
                    ? 'bg-slate-100 text-[#0B1F3B] border-slate-400'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Sejarah Mengikut Tahun</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Loading / Error states */}
      {loading && (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-3 text-sm text-slate-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#0B1F3B]" />
          <span>Memuatkan rekod Sumbangan Luar...</span>
        </div>
      )}

      {!loading && loadError && (
        <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-800">
          {loadError}
        </div>
      )}

      {/* TAB 1: REKOD SUMBANGAN LUAR */}
      {!loading && !loadError && activeTab === 'records' && (
        <div className="space-y-4">
          {/* Supervisor note */}
          {isSupervisor && staffFilter !== userAccount.staffId && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
              <span>
                Anda sedang memaparkan rekod pegawai dalam skop akses anda. Hanya pemilik rekod boleh mengemas kini atau memadam rekod Sumbangan Luar masing-masing.
              </span>
              {ownStaffId && (
                <button
                  type="button"
                  onClick={() => setStaffFilter(ownStaffId)}
                  className="font-semibold text-[#0B1F3B] underline underline-offset-2 whitespace-nowrap"
                >
                  Tapis Rekod Saya Sahaja
                </button>
              )}
            </div>
          )}

          {/* Search & Filters Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari aktiviti, program, peranan, atau ID rekod..."
                  aria-label="Cari aktiviti atau program"
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] focus:outline-none focus:border-[#0B1F3B]"
                />
              </div>

              {isSupervisor && (userAccount.isAdmin || userAccount.role === 'L1') && scopedDepartments.length > 0 && (
                <div className="flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                  <select
                    value={deptFilter}
                    onChange={(e) => {
                      setDeptFilter(e.target.value);
                      setStaffFilter('ALL');
                    }}
                    aria-label="Tapis Jabatan"
                    className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[200px]"
                  >
                    <option value="ALL">Semua Jabatan</option>
                    {scopedDepartments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {isSupervisor && (
                <div className="flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-slate-400 shrink-0" />
                  <select
                    value={staffFilter}
                    onChange={(e) => setStaffFilter(e.target.value)}
                    aria-label="Tapis Pegawai"
                    className="px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[320px]"
                  >
                    <option value="ALL">Semua Pegawai ({scopedStaffOptions.length})</option>
                    {scopedStaffOptions
                      .filter((p) => deptFilter === 'ALL' || p.departmentId === deptFilter)
                      .map((p) => (
                        <option key={p.staffId} value={p.staffId}>
                          {formatStaffFilterLabel(p, organizations, departments)}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              <select
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                aria-label="Tapis Tahun"
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
              >
                <option value="ALL">Semua Tahun</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Tapis Kategori"
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[210px]"
              >
                <option value="ALL">Semua Kategori</option>
                {contributionTypeOptions.map((val) => (
                  <option key={val} value={val}>
                    {val}
                  </option>
                ))}
              </select>

              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                aria-label="Tapis Peringkat"
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
              >
                <option value="ALL">Semua Peringkat</option>
                {contributionLevelOptions.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              {(searchQuery ||
                yearFilter !== 'ALL' ||
                categoryFilter !== 'ALL' ||
                levelFilter !== 'ALL' ||
                deptFilter !== 'ALL' ||
                (isSupervisor && staffFilter !== 'ALL')) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setYearFilter('ALL');
                    setCategoryFilter('ALL');
                    setLevelFilter('ALL');
                    setDeptFilter('ALL');
                    if (isSupervisor) setStaffFilter('ALL');
                  }}
                  className="px-2.5 py-2 text-xs font-medium text-slate-600 hover:text-[#0B1F3B] underline underline-offset-2 whitespace-nowrap"
                >
                  Set Semula
                </button>
              )}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <span className="font-mono-tabular">
                Memaparkan {filteredRecords.length} daripada {scopedRecordsForUserList.length} rekod
              </span>
            </div>
          </div>

          {/* Empty state */}
          {filteredRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <Globe className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#0B1F3B]">
                  Tiada rekod Sumbangan Luar ditemui
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {scopedRecordsForUserList.length === 0
                    ? 'Mulakan dengan merekodkan penglibatan profesional atau sumbangan sosial di luar tugas rasmi.'
                    : 'Tiada rekod sepadan dengan penapis carian yang dipilih.'}
                </p>
              </div>
              {scopedRecordsForUserList.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg transition-colors whitespace-nowrap"
                >
                  <Plus className="w-4 h-4 text-[#F5D076]" />
                  <span>Tambah Sumbangan Luar Pertama</span>
                </button>
              )}
            </div>
          ) : viewMode === 'list' ? (
            /* TABLE / LIST VIEW */
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="lg:hidden divide-y divide-slate-200">
                {visibleRecords.map((rec) => (
                  <div key={rec.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[#0B1F3B] leading-snug">
                          <KemaskiniExpandableText
                            text={rec.activityName}
                            expanded={Boolean(expandedRowIds[`${rec.id}-act`])}
                            onToggle={() =>
                              setExpandedRowIds((prev) =>
                                toggleRowExpansion(prev, `${rec.id}-act`)
                              )
                            }
                            maxChars={70}
                          />
                        </div>
                        <p className="mt-0.5 text-[11px] font-mono-tabular text-slate-400">
                          {rec.id}
                        </p>
                      </div>
                      {renderRecordActions(rec)}
                    </div>
                    {isSupervisor && (
                      <p className="text-xs text-slate-600">
                        Pegawai: <span className="font-semibold text-slate-800">{rec.staffName}</span>{' '}
                        <span className="text-[11px] text-slate-500">
                          ({rec.departmentName || rec.staffId})
                        </span>
                      </p>
                    )}
                    <div className="text-xs text-slate-700 space-y-1">
                      <div>
                        <span className="font-semibold text-slate-800">{rec.contributionType}</span>{' '}
                        · Peranan: {rec.role}
                      </div>
                      <div>
                        <span className="font-medium text-slate-800">{rec.level}</span> ·{' '}
                        <span className="font-mono-tabular text-slate-600">{rec.dateOrDuration}</span>
                      </div>
                      <div>
                        <span className="font-semibold text-slate-500">Bentuk: </span>
                        <KemaskiniExpandableText
                          text={rec.contributionForms.join(' · ')}
                          expanded={Boolean(expandedRowIds[`${rec.id}-forms`])}
                          onToggle={() =>
                            setExpandedRowIds((prev) =>
                              toggleRowExpansion(prev, `${rec.id}-forms`)
                            )
                          }
                          maxChars={70}
                          className="inline text-slate-700"
                        />
                      </div>
                    </div>
                    <div>{renderEvidenceLinks(rec)}</div>
                    <div className="text-[11px] text-slate-500 font-mono-tabular">
                      Kemaskini: {formatFirestoreTimestamp(rec.updatedAt || rec.createdAt)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden lg:block">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col className={isSupervisor ? 'w-[21%]' : 'w-[25%]'} />
                    {isSupervisor && <col className="w-[13%]" />}
                    <col className={isSupervisor ? 'w-[14%]' : 'w-[16%]'} />
                    <col className={isSupervisor ? 'w-[12%]' : 'w-[13%]'} />
                    <col className={isSupervisor ? 'w-[12%]' : 'w-[15%]'} />
                    <col className={isSupervisor ? 'w-[10%]' : 'w-[12%]'} />
                    <col className={isSupervisor ? 'w-[9%]' : 'w-[10%]'} />
                    <col className="w-[9%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#0B1F3B] text-white text-[11px] uppercase tracking-wider">
                      <th className="px-3 py-3 font-semibold">Aktiviti / ID</th>
                      {isSupervisor && <th className="px-2.5 py-3 font-semibold">Pegawai</th>}
                      <th className="px-2.5 py-3 font-semibold">Jenis &amp; Peranan</th>
                      <th className="px-2.5 py-3 font-semibold">Peringkat &amp; Tempoh</th>
                      <th className="px-2.5 py-3 font-semibold">Bentuk Sumbangan</th>
                      <th className="px-2.5 py-3 font-semibold">Bukti Sokongan</th>
                      <th className="px-2.5 py-3 font-semibold">Kemaskini</th>
                      <th className="px-3 py-3 font-semibold text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                    {visibleRecords.map((rec) => (
                      <tr key={rec.id} className="hover:bg-slate-50/80 transition-colors align-top">
                        <td className="px-3 py-3 min-w-0">
                          <div className="font-semibold text-[#0B1F3B] leading-snug">
                            <KemaskiniExpandableText
                              text={rec.activityName}
                              expanded={Boolean(expandedRowIds[`${rec.id}-act`])}
                              onToggle={() =>
                                setExpandedRowIds((prev) =>
                                  toggleRowExpansion(prev, `${rec.id}-act`)
                                )
                              }
                              maxChars={70}
                            />
                          </div>
                          <p className="mt-1 text-[10px] font-mono-tabular text-slate-400 truncate">
                            {rec.id}
                          </p>
                        </td>
                        {isSupervisor && (
                          <td className="px-2.5 py-3 min-w-0 break-words">
                            <p className="font-medium text-slate-800">{rec.staffName}</p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {rec.departmentName || rec.staffId}
                            </p>
                          </td>
                        )}
                        <td className="px-2.5 py-3 min-w-0 break-words">
                          <p className="font-semibold text-slate-800">{rec.contributionType}</p>
                          <p className="mt-0.5 text-slate-500">Peranan: {rec.role}</p>
                        </td>
                        <td className="px-2.5 py-3 min-w-0 break-words">
                          <p className="font-medium text-slate-800">{rec.level}</p>
                          <p className="mt-0.5 text-slate-500 font-mono-tabular">
                            {rec.dateOrDuration}
                          </p>
                        </td>
                        <td className="px-2.5 py-3 min-w-0">
                          <KemaskiniExpandableText
                            text={rec.contributionForms.join(' · ')}
                            expanded={Boolean(expandedRowIds[`${rec.id}-forms`])}
                            onToggle={() =>
                              setExpandedRowIds((prev) =>
                                toggleRowExpansion(prev, `${rec.id}-forms`)
                              )
                            }
                            maxChars={60}
                            className="text-slate-700 leading-relaxed"
                          />
                        </td>
                        <td className="px-2.5 py-3 min-w-0">{renderEvidenceLinks(rec)}</td>
                        <td className="px-2.5 py-3 text-[11px] text-slate-500 font-mono-tabular break-words">
                          {formatFirestoreTimestamp(rec.updatedAt || rec.createdAt)}
                        </td>
                        <td className="px-3 py-3 text-right">{renderRecordActions(rec)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <KemaskiniPaginationFooter
                totalCount={filteredRecords.length}
                showAll={showAllRows}
                onToggleShowAll={() => setShowAllRows((prev) => !prev)}
                noun="rekod sumbangan luar"
              />
            </div>
          ) : (
            /* HISTORY GROUPED BY YEAR VIEW */
            <div className="space-y-5">
              {recordsGroupedByYear.map(([yr, yrRecords]) => (
                <div
                  key={yr}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#0B1F3B]" />
                      <h3 className="text-sm font-bold text-[#0B1F3B] font-mono-tabular">
                        Tahun {yr}
                      </h3>
                    </div>
                    <span className="text-xs font-semibold text-slate-600 font-mono-tabular">
                      {yrRecords.length} rekod
                    </span>
                  </div>
                  <div className="divide-y divide-slate-200">
                    {yrRecords.map((rec) => (
                      <div
                        key={rec.id}
                        className="p-4 sm:px-5 flex flex-col md:flex-row md:items-start md:justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                      >
                        <div className="space-y-1.5 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="text-sm font-bold text-[#0B1F3B]">
                              {rec.activityName}
                            </span>
                            <span className="text-[11px] font-mono-tabular text-slate-400">
                              {rec.id}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {isSupervisor && (
                              <>
                                <span className="font-semibold text-slate-800">
                                  {rec.staffName}
                                </span>
                                {' · '}
                              </>
                            )}
                            <span className="font-semibold text-[#0B1F3B]">
                              {rec.contributionType}
                            </span>
                            {' · '}
                            Peranan: {rec.role}
                            {' · '}
                            Peringkat: {rec.level}
                            {' · '}
                            <span className="font-mono-tabular">{rec.dateOrDuration}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            Bentuk sumbangan: {rec.contributionForms.join(', ')}
                          </p>
                          <div className="pt-1 flex flex-wrap items-center gap-4">
                            {renderEvidenceLinks(rec)}
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 font-mono-tabular">
                              <Clock className="w-3 h-3" />
                              Dicipta: {formatFirestoreTimestamp(rec.createdAt)} · Dikemas kini:{' '}
                              {formatFirestoreTimestamp(rec.updatedAt)}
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
                  noun="rekod sumbangan luar"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: DASHBOARD & ANALITIK */}
      {!loading && !loadError && isSupervisor && activeTab === 'analytics' && (
        <div className="space-y-6">
          {/* Analytics Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3B] mr-1">
              <Filter className="w-4 h-4 text-[#C69738]" />
              <span>Penapis Analitik:</span>
            </div>

            {userAccount.isAdmin && organizations.length > 0 && (
              <select
                value={analyticsCenterFilter}
                onChange={(e) => {
                  setAnalyticsCenterFilter(e.target.value);
                  setAnalyticsDeptFilter('ALL');
                }}
                aria-label="Tapis Pusat Analitik"
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[200px]"
              >
                <option value="ALL">Semua Pusat</option>
                {organizations
                  .filter((o) => o.status === 'active')
                  .map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
              </select>
            )}

            {isSupervisor && (userAccount.isAdmin || userAccount.role === 'L1') && scopedDepartments.length > 0 && (
              <select
                value={analyticsDeptFilter}
                onChange={(e) => setAnalyticsDeptFilter(e.target.value)}
                aria-label="Tapis Jabatan Analitik"
                className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[210px]"
              >
                <option value="ALL">Semua Jabatan</option>
                {scopedDepartments
                  .filter(
                    (d) => analyticsCenterFilter === 'ALL' || d.centerId === analyticsCenterFilter
                  )
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
              </select>
            )}

            <select
              value={analyticsYearFilter}
              onChange={(e) => setAnalyticsYearFilter(e.target.value)}
              aria-label="Tapis Tahun Analitik"
              className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
            >
              <option value="ALL">Semua Tahun</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>

            <select
              value={analyticsCategoryFilter}
              onChange={(e) => setAnalyticsCategoryFilter(e.target.value)}
              aria-label="Tapis Kategori Analitik"
              className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[210px]"
            >
              <option value="ALL">Semua Kategori</option>
              {contributionTypeOptions.map((val) => (
                <option key={val} value={val}>
                  {val}
                </option>
              ))}
            </select>

            <select
              value={analyticsLevelFilter}
              onChange={(e) => setAnalyticsLevelFilter(e.target.value)}
              aria-label="Tapis Peringkat Analitik"
              className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
            >
              <option value="ALL">Semua Peringkat</option>
              {contributionLevelOptions.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>

            {(analyticsYearFilter !== 'ALL' ||
              analyticsCategoryFilter !== 'ALL' ||
              analyticsLevelFilter !== 'ALL' ||
              analyticsCenterFilter !== 'ALL' ||
              analyticsDeptFilter !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setAnalyticsYearFilter('ALL');
                  setAnalyticsCategoryFilter('ALL');
                  setAnalyticsLevelFilter('ALL');
                  setAnalyticsCenterFilter('ALL');
                  setAnalyticsDeptFilter('ALL');
                }}
                className="text-xs font-medium text-slate-600 hover:text-[#0B1F3B] underline underline-offset-2 whitespace-nowrap"
              >
                Set Semula
              </button>
            )}
          </div>

          {/* 4 KPI Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Jumlah Rekod Sumbangan</p>
              <p className="mt-2 text-2xl font-bold text-[#0B1F3B] font-mono-tabular">
                {analyticsStats.total}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 font-mono-tabular">
                {analyticsStats.currentYearCount} rekod pada tahun {CURRENT_YEAR}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Bilangan Pegawai Terlibat</p>
              <p className="mt-2 text-2xl font-bold text-[#0B1F3B] font-mono-tabular">
                {analyticsStats.staffCount}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Pegawai dengan sekurang-kurangnya 1 rekod
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Kategori Tertinggi</p>
              <p className="mt-2 text-base font-bold text-[#0B1F3B] truncate">
                {analyticsStats.topCategory ? analyticsStats.topCategory.category : '-'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 font-mono-tabular">
                {analyticsStats.topCategory
                  ? `${analyticsStats.topCategory.count} rekod (${analyticsStats.topCategory.pct}%)`
                  : 'Tiada data'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs font-medium text-slate-500">Peringkat Dominan</p>
              <p className="mt-2 text-base font-bold text-[#0B1F3B] truncate">
                {analyticsStats.topLevel ? analyticsStats.topLevel.level : '-'}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 font-mono-tabular">
                {analyticsStats.topLevel
                  ? `${analyticsStats.topLevel.count} rekod (${analyticsStats.topLevel.pct}%)`
                  : 'Tiada data'}
              </p>
            </div>
          </div>

          {/* 6 Categories Breakdown Cards */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#0B1F3B]" />
                <h2 className="text-sm font-bold text-[#0B1F3B]">
                  Pecahan Mengikut 6 Dimensi / Kategori Sumbangan
                </h2>
              </div>
              <span className="text-xs text-slate-500 font-mono-tabular">
                Jumlah: {analyticsStats.total}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {analyticsStats.byCategory.map((item) => (
                <div
                  key={item.category}
                  className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-bold text-[#0B1F3B]">{item.category}</p>
                    <span className="text-sm font-bold text-[#0B1F3B] font-mono-tabular shrink-0">
                      {item.count}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${item.pct}%`, backgroundColor: item.color }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 font-mono-tabular">
                    {item.pct}% daripada jumlah rekod
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Charts Row */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Agihan Mengikut Kategori Sumbangan
              </h3>
              {analyticsStats.total === 0 ? (
                <p className="text-xs text-slate-500 py-12 text-center">
                  Tiada data untuk dipaparkan.
                </p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analyticsStats.byCategory}
                      layout="vertical"
                      margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                      <YAxis
                        dataKey="shortName"
                        type="category"
                        width={130}
                        tick={{ fontSize: 11, fill: '#0B1F3B' }}
                      />
                      <Tooltip
                        formatter={(value: unknown) => [`${String(value)} rekod`, 'Bilangan']}
                      />
                      <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                        {analyticsStats.byCategory.map((entry) => (
                          <Cell key={entry.category} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-[#0B1F3B]">
                Agihan Mengikut Peringkat Penglibatan
              </h3>
              {analyticsStats.total === 0 ? (
                <p className="text-xs text-slate-500 py-12 text-center">
                  Tiada data untuk dipaparkan.
                </p>
              ) : (
                <div className="h-72 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={analyticsStats.byLevel}
                      margin={{ top: 5, right: 20, left: 0, bottom: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis
                        dataKey="level"
                        tick={{ fontSize: 11, fill: '#0B1F3B' }}
                        interval={0}
                        angle={-15}
                        textAnchor="end"
                        height={50}
                      />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: unknown) => [`${String(value)} rekod`, 'Bilangan']}
                      />
                      <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                        {analyticsStats.byLevel.map((entry) => (
                          <Cell key={entry.level} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Summary Tables: By Staff & By Year */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Rumusan Mengikut Pegawai */}
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3B]">Rumusan Mengikut Pegawai</h3>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {analyticsStats.byStaff.length} pegawai
                </span>
              </div>
              {analyticsStats.byStaff.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">Tiada rekod pegawai.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <th className="px-4 py-2.5 font-semibold">Pegawai</th>
                        <th className="px-4 py-2.5 font-semibold">Jabatan</th>
                        <th className="px-4 py-2.5 font-semibold">Kategori Dominan</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Tahun Terkini</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {analyticsStats.byStaff.map((row) => (
                        <tr key={row.staffId} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5">
                            {isSupervisor ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setStaffFilter(row.staffId);
                                  setActiveTab('records');
                                }}
                                className="font-semibold text-[#0B1F3B] hover:underline text-left"
                              >
                                {row.staffName}
                              </button>
                            ) : (
                              <span className="font-semibold text-[#0B1F3B]">{row.staffName}</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-slate-600">{row.departmentName}</td>
                          <td className="px-4 py-2.5 text-slate-700">{row.dominantCategory}</td>
                          <td className="px-4 py-2.5 text-right font-mono-tabular text-slate-600">
                            {row.latestYear}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold font-mono-tabular text-[#0B1F3B]">
                            {row.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Rumusan Mengikut Tahun */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#0B1F3B]">Rumusan Mengikut Tahun</h3>
                <span className="text-xs text-slate-500 font-mono-tabular">
                  {analyticsStats.byYear.length} tahun
                </span>
              </div>
              {analyticsStats.byYear.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-500">Tiada rekod tahunan.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                        <th className="px-4 py-2.5 font-semibold">Tahun</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Pegawai</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Keb./Ant.</th>
                        <th className="px-4 py-2.5 font-semibold text-right">Rekod</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {analyticsStats.byYear.map((row) => (
                        <tr key={row.year} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-bold font-mono-tabular text-[#0B1F3B]">
                            {row.year}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-tabular text-slate-600">
                            {row.staffCount}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono-tabular text-slate-600">
                            {row.nationalOrIntl}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold font-mono-tabular text-[#0B1F3B]">
                            {row.total}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT MODAL */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full shadow-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 bg-[#0B1F3B] text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">
                  {editingRecord ? 'Kemas Kini Rekod Sumbangan Luar' : 'Tambah Rekod Sumbangan Luar'}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Medan bertanda * adalah wajib diisi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !saving && setModalOpen(false)}
                className="text-slate-300 hover:text-white p-1 rounded-md"
                aria-label="Tutup borang"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="p-6 space-y-4 max-h-[80vh] overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
                  {formError}
                </div>
              )}

              {/* Nama Pegawai (Auto) */}
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                  Nama Pegawai
                </label>
                <input
                  type="text"
                  value={`${ownFullName}${ownStaffId ? ` (${ownStaffId})` : ''}`}
                  readOnly
                  className="w-full px-3 py-2 text-xs bg-slate-100 border border-slate-200 rounded-lg text-slate-700 font-medium"
                />
              </div>

              {/* Nama Aktiviti / Program */}
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                  Nama Aktiviti / Program *
                </label>
                <input
                  type="text"
                  value={formActivityName}
                  onChange={(e) => setFormActivityName(e.target.value)}
                  maxLength={300}
                  required
                  placeholder="Contoh: Jawatankuasa Teknikal Persidangan Pendidikan Kebangsaan"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3B]"
                />
              </div>

              {/* Jenis Sumbangan & Peranan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                    Jenis Sumbangan *
                  </label>
                  <select
                    required
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as ExternalContributionCategory)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1F3B]"
                  >
                    <option value="">--Pilih Jenis Sumbangan--</option>
                    {formCategory && !contributionTypeOptions.includes(formCategory) && (
                      <option value={formCategory}>{formCategory}</option>
                    )}
                    {contributionTypeOptions.map((val) => {
                      const matched = EXTERNAL_CONTRIBUTION_CATEGORIES.find(
                        (c) => c.value === val
                      );
                      return (
                        <option key={val} value={val}>
                          {matched ? matched.label : val}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                    Peranan Pegawai *
                  </label>
                  <select
                    required
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value as ExternalContributionRole)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1F3B]"
                  >
                    <option value="">--Pilih Peranan Pegawai--</option>
                    {formRole && !contributionRoleOptions.includes(formRole) && (
                      <option value={formRole}>{formRole}</option>
                    )}
                    {contributionRoleOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedCategoryInfo && (
                <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <span className="font-semibold text-[#0B1F3B]">{selectedCategoryInfo.value}:</span>{' '}
                  {selectedCategoryInfo.description}
                </p>
              )}

              {/* Peringkat Penglibatan */}
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                  Peringkat Penglibatan *
                </label>
                <select
                  required
                  value={formLevel}
                  onChange={(e) => setFormLevel(e.target.value as ExternalContributionLevel)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1F3B]"
                >
                  <option value="">--Pilih Peringkat Penglibatan--</option>
                  {formLevel && !contributionLevelOptions.includes(formLevel) && (
                    <option value={formLevel}>{formLevel}</option>
                  )}
                  {contributionLevelOptions.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                </select>
              </div>

              {/* Tarikh Mula, Tarikh Tamat & Tempoh (Auto kira dalam hari) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label
                    htmlFor="ext-start-date"
                    className="block text-xs font-semibold text-[#0B1F3B] mb-1"
                  >
                    Tarikh Mula *
                  </label>
                  <input
                    id="ext-start-date"
                    type="date"
                    value={formStartDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setFormStartDate(nextStart);
                      if (!formEndDate && nextStart) {
                        setFormEndDate(nextStart);
                      }
                      setFormError('');
                    }}
                    required
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular focus:outline-none focus:border-[#0B1F3B]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ext-end-date"
                    className="block text-xs font-semibold text-[#0B1F3B] mb-1"
                  >
                    Tarikh Tamat *
                  </label>
                  <input
                    id="ext-end-date"
                    type="date"
                    value={formEndDate}
                    min={formStartDate || undefined}
                    onChange={(e) => {
                      setFormEndDate(e.target.value);
                      setFormError('');
                    }}
                    required
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-mono-tabular focus:outline-none focus:border-[#0B1F3B]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="ext-duration-days"
                    className="block text-xs font-semibold text-[#0B1F3B] mb-1"
                  >
                    Tempoh (Hari)
                  </label>
                  <input
                    id="ext-duration-days"
                    type="text"
                    readOnly
                    value={
                      durationCalc.valid
                        ? `${durationCalc.days} hari`
                        : formStartDate && formEndDate
                        ? 'Tarikh tidak sah'
                        : '— hari'
                    }
                    className={`w-full px-3 py-2 text-xs border rounded-lg font-mono-tabular font-semibold ${
                      !durationCalc.valid && formStartDate && formEndDate
                        ? 'bg-red-50 border-red-200 text-red-700'
                        : 'bg-slate-100 border-slate-200 text-[#0B1F3B]'
                    }`}
                  />
                </div>
              </div>

              {/* Bentuk Sumbangan (Multi-Select Dropdown) */}
              <div ref={formsDropdownRef} className="relative">
                <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                  Bentuk Sumbangan (Boleh pilih lebih daripada satu) *
                </label>
                <button
                  type="button"
                  onClick={() => setFormsDropdownOpen((v) => !v)}
                  aria-expanded={formsDropdownOpen}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white flex items-center justify-between gap-2 text-left hover:border-slate-400"
                >
                  <span className="truncate text-slate-800">
                    {formContributionForms.length > 0
                      ? formContributionForms.join(', ')
                      : 'Pilih Bentuk Sumbangan...'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 shrink-0 text-[11px] font-semibold text-[#0B1F3B] font-mono-tabular">
                    ({formContributionForms.length} dipilih)
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  </span>
                </button>

                {formsDropdownOpen && (
                  <div className="mt-1 w-full bg-white border border-slate-300 rounded-lg shadow-lg p-2 grid grid-cols-1 sm:grid-cols-2 gap-1 z-20 relative">
                    {EXTERNAL_CONTRIBUTION_FORMS.map((opt) => {
                      const checked = formContributionForms.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleContributionForm(opt)}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-md text-xs text-left transition-colors ${
                            checked
                              ? 'bg-slate-100 text-[#0B1F3B] font-semibold'
                              : 'text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              checked
                                ? 'bg-[#0B1F3B] border-[#0B1F3B] text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span>{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Catatan Tambahan */}
              <div>
                <label className="block text-xs font-semibold text-[#0B1F3B] mb-1">
                  Catatan / Keterangan Tambahan (Pilihan)
                </label>
                <textarea
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  maxLength={2000}
                  placeholder="Nyatakan impak, pihak penganjur, atau perincian sumbangan yang diberikan..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#0B1F3B]"
                />
              </div>

              {/* Bukti Sokongan (Dokumen & / atau Pautan URL) */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div>
                  <p className="text-xs font-bold text-[#0B1F3B]">
                    Bukti Sokongan *
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Sila muat naik dokumen bukti (PDF/JPG/PNG) atau masukkan pautan URL (salah satu wajib, kedua-duanya lebih baik).
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Pautan URL Bukti
                  </label>
                  <input
                    type="url"
                    value={formEvidenceUrl}
                    onChange={(e) => setFormEvidenceUrl(e.target.value)}
                    maxLength={2000}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0B1F3B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Muat Naik Dokumen Sokongan (PDF / JPG / PNG, maks. 15 MB)
                  </label>
                  {driveStatus && driveStatus.status !== 'connected' && (
                    <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mb-2">
                      Google Drive sistem belum disambungkan. Anda masih boleh menyimpan rekod menggunakan Pautan URL bukti.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer transition-colors whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{formFile || formExistingDriveId ? 'Ganti Fail' : 'Pilih Fail'}</span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>

                    {formFile && (
                      <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[220px]">
                          {formFile.name} ({formatBytes(formFile.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormFile(null)}
                          className="text-emerald-700 hover:text-emerald-950"
                          aria-label="Buang fail dipilih"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {!formFile && formExistingDriveId && (
                      <div className="flex items-center gap-2 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5">
                        <FileText className="w-3.5 h-3.5 text-[#C69738] shrink-0" />
                        <span className="truncate max-w-[220px]">
                          {formExistingFileName || 'Dokumen Drive Sedia Ada'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setFormExistingDriveId('');
                            setFormExistingFileName('');
                            setFormExistingMimeType('');
                            setFormExistingFileSize(0);
                          }}
                          className="text-red-600 hover:text-red-800"
                          title="Tanggalkan dokumen bukti sedia ada"
                          aria-label="Buang dokumen sedia ada"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-60 whitespace-nowrap"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {saving
                      ? 'Menyimpan...'
                      : editingRecord
                      ? 'Simpan Kemas Kini'
                      : 'Simpan Rekod'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DETAIL MODAL */}
      {detailRecord && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-xl w-full shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#0B1F3B] text-white flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold">Perincian Rekod Sumbangan Luar</h2>
                <p className="text-xs text-slate-300 font-mono-tabular mt-0.5">{detailRecord.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRecord(null)}
                className="text-slate-300 hover:text-white p-1 rounded-md"
                aria-label="Tutup perincian"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div>
                <p className="text-slate-500 font-medium">Aktiviti / Program</p>
                <p className="text-sm font-bold text-[#0B1F3B] mt-0.5">{detailRecord.activityName}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                <div>
                  <p className="text-slate-500 font-medium">Nama Pegawai</p>
                  <p className="font-semibold text-slate-800 mt-0.5">
                    {detailRecord.staffName} ({detailRecord.staffId})
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Jabatan / Pusat</p>
                  <p className="text-slate-800 mt-0.5">
                    {detailRecord.departmentName || '-'} · {detailRecord.centerName || '-'}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Jenis Sumbangan</p>
                  <p className="font-semibold text-[#0B1F3B] mt-0.5">
                    {detailRecord.contributionType}
                  </p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Peranan Pegawai</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{detailRecord.role}</p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Peringkat Penglibatan</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{detailRecord.level}</p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Tarikh &amp; Tempoh</p>
                  <p className="font-mono-tabular text-slate-800 mt-0.5">
                    {detailRecord.dateOrDuration}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <p className="text-slate-500 font-medium">Bentuk Sumbangan</p>
                <p className="text-slate-800 mt-0.5">
                  {detailRecord.contributionForms.join(' · ')}
                </p>
              </div>

              {detailRecord.notes && (
                <div className="pt-2 border-t border-slate-100">
                  <p className="text-slate-500 font-medium">Catatan Tambahan</p>
                  <p className="text-slate-700 mt-0.5 whitespace-pre-wrap leading-relaxed">
                    {detailRecord.notes}
                  </p>
                </div>
              )}

              <div className="pt-2 border-t border-slate-100">
                <p className="text-slate-500 font-medium mb-1">Bukti Sokongan</p>
                {renderEvidenceLinks(detailRecord)}
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-tabular">
                <span>Dicipta: {formatFirestoreTimestamp(detailRecord.createdAt)}</span>
                <span>Dikemas kini: {formatFirestoreTimestamp(detailRecord.updatedAt)}</span>
              </div>
            </div>

            <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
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

      {/* DRIVE FILE PREVIEW MODAL */}
      {previewModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full h-[92dvh] sm:h-[85vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-5 py-3 bg-[#0B1F3B] text-white flex items-center justify-between gap-4">
              <p className="text-sm font-bold truncate">{previewModal.title}</p>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="text-slate-300 hover:text-white p-1.5 rounded-md touch-manipulation"
                aria-label="Tutup pratonton"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {(previewModal.mimeType || '').toLowerCase().startsWith('image/') ? (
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
            )}
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Padam Rekod Sumbangan Luar"
        description={
          deleteTarget
            ? `Adakah anda pasti mahu memadam rekod "${deleteTarget.activityName}" (${deleteTarget.id})? Tindakan ini tidak boleh dipulihkan.`
            : ''
        }
        confirmLabel="Padam Rekod"
        variant="danger"
        busy={Boolean(deletingId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deletingId && setDeleteTarget(null)}
      />

      {/* ADMIN CATALOG EDITOR MODAL */}
      {userAccount.isAdmin && (
        <AdminCatalogModal
          open={adminCatalogOpen}
          title="Edit Senarai Pilihan Sumbangan Luar"
          description="Urus pilihan Jenis Sumbangan, Peranan Pegawai dan Peringkat Penglibatan."
          saving={savingCatalog}
          tabs={[
            {
              key: 'types',
              label: 'Jenis Sumbangan',
              placeholder: 'Contoh: Khidmat Kepakaran Antarabangsa',
              items: contributionTypeOptions,
            },
            {
              key: 'roles',
              label: 'Peranan Pegawai',
              placeholder: 'Contoh: Panel Penilai',
              items: contributionRoleOptions,
            },
            {
              key: 'levels',
              label: 'Peringkat Penglibatan',
              placeholder: 'Contoh: Serantau',
              items: contributionLevelOptions,
            },
          ]}
          onClose={() => !savingCatalog && setAdminCatalogOpen(false)}
          onSave={async (updatedByKey) => {
            setSavingCatalog(true);
            try {
              await saveSystemSettings({
                externalContributionTypes: updatedByKey.types || [],
                externalContributionRoles: updatedByKey.roles || [],
                externalContributionLevels: updatedByKey.levels || [],
              });
              const latest = await getSystemSettings().catch(() => null);
              if (latest) setSysSettings(latest);
              await onSystemSettingsUpdated?.();
              showToast('success', 'Senarai pilihan Sumbangan Luar berjaya dikemas kini.');
              setAdminCatalogOpen(false);
            } catch (err: unknown) {
              const msg =
                err instanceof Error ? err.message : 'Gagal menyimpan senarai pilihan Sumbangan Luar.';
              showToast('error', msg);
            } finally {
              setSavingCatalog(false);
            }
          }}
        />
      )}
    </div>
  );
};
