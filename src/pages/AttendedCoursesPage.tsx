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
  Building2,
  Calendar,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Filter,
  History,
  Layers,
  List,
  Loader2,
  Plus,
  Search,
  Settings,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { AdminCatalogModal } from '../components/AdminCatalogModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { useToast } from '../components/Toast';
import {
  ATTENDED_COURSE_LEVELS,
  buildSafeDriveFilePrefix,
  formatBytes,
  formatKemaskiniTimestamp,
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
  computeAttendedCourseDurationDays,
  createAttendedCourse,
  deleteAttendedCourse,
  formatExternalContributionDateRange,
  getSystemSettings,
  saveSystemSettings,
  subscribeScopedAttendedCourses,
  updateAttendedCourse,
} from '../services/firestoreService';
import type {
  AttendedCourseRecord,
  Department,
  OrganizationCenter,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../types/iab';

interface AttendedCoursesPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings?: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

const CURRENT_YEAR = String(new Date().getFullYear());
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png'];

const LEVEL_CHART_COLORS = [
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

function formatFirestoreTimestamp(ts: unknown): string {
  return formatKemaskiniTimestamp(ts) || '-';
}

export const AttendedCoursesPage: React.FC<AttendedCoursesPageProps> = ({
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

  const levelOptions = useMemo(
    () =>
      sysSettings?.attendedCourseLevels?.length
        ? sysSettings.attendedCourseLevels
        : [...ATTENDED_COURSE_LEVELS],
    [sysSettings?.attendedCourseLevels]
  );

  const [records, setRecords] = useState<AttendedCourseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [driveStatus, setDriveStatus] = useState<DriveStatusResponse | null>(null);

  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [viewMode, setViewMode] = useState<'list' | 'history'>('list');
  const INITIAL_VISIBLE_COURSES = 5;
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});
  const [showAllRows, setShowAllRows] = useState(false);

  // Filters for Rekod Kursus
  const [searchQuery, setSearchQuery] = useState('');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [staffFilter, setStaffFilter] = useState<string>(isSupervisor ? 'ALL' : userAccount.staffId);
  const [deptFilter, setDeptFilter] = useState<string>('ALL');

  // Filters for Dashboard & Analitik
  const [analyticsYearFilter, setAnalyticsYearFilter] = useState('ALL');
  const [analyticsLevelFilter, setAnalyticsLevelFilter] = useState('ALL');
  const [analyticsCenterFilter, setAnalyticsCenterFilter] = useState('ALL');
  const [analyticsDeptFilter, setAnalyticsDeptFilter] = useState('ALL');

  // Add / Edit Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AttendedCourseRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [formCourseName, setFormCourseName] = useState('');
  const [formLevel, setFormLevel] = useState<string>(ATTENDED_COURSE_LEVELS[0]);
  const [formStartDate, setFormStartDate] = useState('');
  const [formEndDate, setFormEndDate] = useState('');
  const [formOrganizer, setFormOrganizer] = useState('');
  const [formEvidenceUrl, setFormEvidenceUrl] = useState('');
  const [formFile, setFormFile] = useState<File | null>(null);
  const [formExistingDriveId, setFormExistingDriveId] = useState('');
  const [formExistingFileName, setFormExistingFileName] = useState('');
  const [formExistingMimeType, setFormExistingMimeType] = useState('');
  const [formExistingFileSize, setFormExistingFileSize] = useState(0);

  // Detail modal, Preview modal, Delete confirm
  const [detailRecord, setDetailRecord] = useState<AttendedCourseRecord | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    title: string;
    blobUrl: string;
    mimeType: string;
    fileName?: string;
  } | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AttendedCourseRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    setLoadError('');
    const unsub = subscribeScopedAttendedCourses(
      userAccount,
      (items) => {
        setRecords(items);
        setLoading(false);
      },
      (err) => {
        const msg = err instanceof Error ? err.message : 'Gagal memuatkan rekod Kursus Dihadiri.';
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

  const canManageRecord = (rec: AttendedCourseRecord) =>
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
      if (levelFilter !== 'ALL' && rec.level !== levelFilter) return false;
      if (!q) return true;
      return (
        rec.courseName.toLowerCase().includes(q) ||
        rec.organizer.toLowerCase().includes(q) ||
        rec.level.toLowerCase().includes(q) ||
        rec.staffName.toLowerCase().includes(q) ||
        rec.id.toLowerCase().includes(q)
      );
    });
  }, [
    scopedRecordsForUserList,
    isSupervisor,
    deptFilter,
    staffFilter,
    yearFilter,
    levelFilter,
    searchQuery,
  ]);

  const visibleRecords = useMemo(
    () => (showAllRows ? filteredRecords : filteredRecords.slice(0, INITIAL_VISIBLE_COURSES)),
    [filteredRecords, showAllRows]
  );

  const recordsGroupedByYear = useMemo(() => {
    const groups = new Map<string, AttendedCourseRecord[]>();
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
    const totalDays = analyticsRecords.reduce((acc, r) => acc + (Number(r.durationDays) || 0), 0);

    const byLevel = levelOptions.map((lvl, idx) => {
      const count = analyticsRecords.filter((r) => r.level === lvl).length;
      return {
        level: lvl,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
        color: LEVEL_CHART_COLORS[idx % LEVEL_CHART_COLORS.length],
      };
    });

    const topLevel = [...byLevel].sort((a, b) => b.count - a.count)[0];

    const staffSummaryMap = new Map<
      string,
      {
        staffId: string;
        staffName: string;
        departmentName: string;
        centerName: string;
        total: number;
        totalDays: number;
        latestYear: string;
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
        totalDays: 0,
        latestYear: r.year || '-',
        levelSet: new Set<string>(),
      };
      cur.total += 1;
      cur.totalDays += Number(r.durationDays) || 0;
      if ((parseInt(r.year || '0', 10) || 0) > (parseInt(cur.latestYear || '0', 10) || 0)) {
        cur.latestYear = r.year;
      }
      cur.levelSet.add(r.level);
      staffSummaryMap.set(r.staffId, cur);
    }

    const byStaff = Array.from(staffSummaryMap.values())
      .map((s) => ({
        ...s,
        levelsCount: s.levelSet.size,
      }))
      .sort((a, b) => b.total - a.total || a.staffName.localeCompare(b.staffName, 'ms'));

    const yearSummaryMap = new Map<
      string,
      {
        year: string;
        total: number;
        totalDays: number;
        staffSet: Set<string>;
        nationalOrIntl: number;
      }
    >();
    for (const r of analyticsRecords) {
      const yr = r.year || '-';
      const cur = yearSummaryMap.get(yr) || {
        year: yr,
        total: 0,
        totalDays: 0,
        staffSet: new Set<string>(),
        nationalOrIntl: 0,
      };
      cur.total += 1;
      cur.totalDays += Number(r.durationDays) || 0;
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
        totalDays: y.totalDays,
        staffCount: y.staffSet.size,
        nationalOrIntl: y.nationalOrIntl,
      }))
      .sort((a, b) => (parseInt(b.year, 10) || 0) - (parseInt(a.year, 10) || 0));

    return {
      total,
      totalDays,
      staffCount: staffSet.size,
      currentYearCount,
      topLevel: topLevel && topLevel.count > 0 ? topLevel : null,
      byLevel,
      byStaff,
      byYear,
    };
  }, [analyticsRecords, deptMap, orgMap, levelOptions]);

  const openCreateModal = () => {
    if (!ownStaffId) {
      showToast('error', 'ID Pegawai tidak ditemui pada akaun anda. Sila hubungi Pentadbir.');
      return;
    }
    setEditingRecord(null);
    setFormCourseName('');
    setFormLevel('');
    setFormStartDate('');
    setFormEndDate('');
    setFormOrganizer('');
    setFormEvidenceUrl('');
    setFormFile(null);
    setFormExistingDriveId('');
    setFormExistingFileName('');
    setFormExistingMimeType('');
    setFormExistingFileSize(0);
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (rec: AttendedCourseRecord) => {
    if (!canManageRecord(rec)) {
      showToast('error', 'Anda hanya dibenarkan mengubah rekod milik sendiri.');
      return;
    }
    setEditingRecord(rec);
    setFormCourseName(rec.courseName);
    setFormLevel(rec.level);
    setFormStartDate(rec.startDate || '');
    setFormEndDate(rec.endDate || '');
    setFormOrganizer(rec.organizer || '');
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

  const durationCalc = useMemo(
    () => computeAttendedCourseDurationDays(formStartDate, formEndDate),
    [formStartDate, formEndDate]
  );

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanCourseName = formCourseName.trim();
    if (!cleanCourseName) {
      setFormError('Sila masukkan Nama Program / Latihan / Kursus / Seminar.');
      return;
    }
    if (!formLevel.trim()) {
      setFormError('Sila pilih Peringkat.');
      return;
    }
    if (!durationCalc.valid) {
      setFormError(durationCalc.error || 'Sila pilih Tarikh Mula dan Tarikh Akhir yang sah.');
      return;
    }
    const cleanOrganizer = formOrganizer.trim();
    if (!cleanOrganizer) {
      setFormError('Sila masukkan nama Penganjur.');
      return;
    }

    const rawUrl = formEvidenceUrl.trim();
    const safeUrl = rawUrl ? formatSafeExternalUrl(rawUrl) : '';
    if (rawUrl && !safeUrl) {
      setFormError('Format pautan URL bukti tidak sah. Gunakan pautan https:// atau http://.');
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
          fileName: `${prefix}_KursusDihadiri_${formFile.name}`,
          staffId: ownStaffId,
          staffName: ownFullName,
          staffEmail: userAccount.email,
          category: 'Sijil Latihan',
        });
        newlyUploadedDriveId = uploaded.fileId;
        nextDriveFileId = uploaded.fileId;
        nextFileName = uploaded.fileName || formFile.name;
        nextMimeType = uploaded.mimeType || formFile.type;
        nextFileSize = uploaded.size || formFile.size;
      }

      if (editingRecord) {
        const oldDriveId = editingRecord.evidenceDriveFileId;
        await updateAttendedCourse(editingRecord, {
          staffName: ownFullName,
          centerId: ownCenterId,
          centerName: ownCenterName,
          departmentId: ownDeptId,
          departmentName: ownDeptName,
          courseName: cleanCourseName,
          level: formLevel,
          startDate: formStartDate,
          endDate: formEndDate,
          organizer: cleanOrganizer,
          evidenceUrl: safeUrl,
          evidenceDriveFileId: nextDriveFileId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
        });

        if (oldDriveId && oldDriveId !== nextDriveFileId) {
          await deleteDriveFileApi(oldDriveId).catch(() => {});
        }
        showToast('success', 'Rekod Kursus Dihadiri berjaya disimpan.');
      } else {
        await createAttendedCourse({
          staffId: ownStaffId,
          uid: userAccount.uid,
          staffName: ownFullName,
          centerId: ownCenterId,
          centerName: ownCenterName,
          departmentId: ownDeptId,
          departmentName: ownDeptName,
          courseName: cleanCourseName,
          level: formLevel,
          startDate: formStartDate,
          endDate: formEndDate,
          organizer: cleanOrganizer,
          evidenceUrl: safeUrl,
          evidenceDriveFileId: nextDriveFileId,
          evidenceFileName: nextFileName,
          evidenceMimeType: nextMimeType,
          evidenceFileSize: nextFileSize,
          status: 'active',
        });
        showToast('success', 'Rekod Kursus Dihadiri berjaya disimpan.');
      }

      setModalOpen(false);
    } catch (err: unknown) {
      if (newlyUploadedDriveId) {
        await deleteDriveFileApi(newlyUploadedDriveId, true).catch(() => {});
      }
      const message =
        err instanceof Error ? err.message : 'Gagal menyimpan rekod Kursus Dihadiri.';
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
      await deleteAttendedCourse(deleteTarget);
      showToast('success', 'Rekod Kursus Dihadiri berjaya dipadam.');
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

  const handlePreviewDriveFile = async (rec: AttendedCourseRecord) => {
    if (!rec.evidenceDriveFileId) return;
    setLoadingPreviewId(rec.id);
    try {
      const res = await fetchDriveFileBlob(rec.evidenceDriveFileId);
      setPreviewModal({
        title: rec.evidenceFileName || rec.courseName,
        blobUrl: res.blobUrl,
        mimeType: res.mimeType || rec.evidenceMimeType || 'application/pdf',
        fileName: rec.evidenceFileName || res.fileName,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Gagal memaparkan sijil daripada Google Drive.';
      showToast('error', msg);
    } finally {
      setLoadingPreviewId(null);
    }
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

  const renderRecordActions = (rec: AttendedCourseRecord, compact = false) => {
    const editable = canManageRecord(rec);
    const btnPad = compact ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs';
    return (
      <div
        className={`flex items-center justify-end gap-1 ${
          compact ? 'flex-wrap' : 'shrink-0 gap-1.5'
        }`}
      >
        <button
          type="button"
          onClick={() => setDetailRecord(rec)}
          className={`inline-flex items-center gap-1 ${btnPad} font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap`}
          title="Lihat Perincian"
        >
          <Eye className="w-3 h-3" />
          <span>Lihat</span>
        </button>
        {editable && (
          <>
            <button
              type="button"
              onClick={() => openEditModal(rec)}
              className={`inline-flex items-center gap-1 ${btnPad} font-medium text-[#0B1F3B] bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap`}
              title="Kemaskini Rekod"
            >
              <Edit3 className="w-3 h-3" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(rec)}
              className={`inline-flex items-center gap-1 ${btnPad} font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors whitespace-nowrap`}
              title="Padam Rekod"
            >
              <Trash2 className="w-3 h-3" />
              <span>Padam</span>
            </button>
          </>
        )}
      </div>
    );
  };

  const renderEvidenceLinks = (rec: AttendedCourseRecord, compact = false) => {
    const safeUrl = rec.evidenceUrl ? formatSafeExternalUrl(rec.evidenceUrl) : '';
    const hasAnyEvidence = Boolean(rec.evidenceDriveFileId || safeUrl);
    if (!hasAnyEvidence) {
      return <span className="text-[11px] text-slate-400 italic">Tiada bukti dilampirkan</span>;
    }
    return (
      <div className={compact ? 'flex flex-col items-start gap-1 max-w-full' : 'flex flex-wrap items-center gap-1.5'}>
        {rec.evidenceDriveFileId && (
          <button
            type="button"
            onClick={() => handlePreviewDriveFile(rec)}
            disabled={loadingPreviewId === rec.id}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-sky-50 border border-sky-200 rounded hover:bg-sky-100 transition-colors max-w-full min-w-0"
          >
            {loadingPreviewId === rec.id ? (
              <Loader2 className="w-3 h-3 animate-spin shrink-0" />
            ) : (
              <FileText className="w-3 h-3 shrink-0" />
            )}
            <span className="truncate">{rec.evidenceFileName || 'Sijil Kursus'}</span>
          </button>
        )}
        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 transition-colors whitespace-nowrap"
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
            <span>Pautan</span>
          </a>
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
                <CalendarDays className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg sm:text-xl font-bold text-[#0B1F3B]">Kursus Dihadiri</h2>
                <p className="text-xs sm:text-sm text-slate-600">
                  Rekod program, latihan, kursus dan seminar yang dihadiri oleh pegawai.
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
            {userAccount.isAdmin && (
              <button
                type="button"
                onClick={() => setAdminCatalogOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <Settings className="w-4 h-4 text-[#0B1F3B]" />
                <span>Edit Senarai Peringkat (Admin)</span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg shadow-sm transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#C69738]" />
              <span>Tambah Kursus Dihadiri</span>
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
              <span>Rekod Kursus ({filteredRecords.length})</span>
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
                <span>Sejarah Mengikut Tahun</span>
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
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="relative sm:col-span-2 lg:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama kursus, penganjur, peringkat atau pegawai..."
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

              <select
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
              >
                <option value="ALL">Semua Peringkat</option>
                {levelOptions.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              {isSupervisor && (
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
              )}
            </div>

            {isSupervisor && scopedDepartments.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <label className="text-xs font-medium text-slate-600">Jabatan:</label>
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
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
          </div>

          {/* RECORD LIST / HISTORY */}
          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center text-slate-500">
              <Loader2 className="w-7 h-7 animate-spin text-[#0B1F3B] mb-2" />
              <p className="text-sm font-medium">Memuatkan rekod Kursus Dihadiri...</p>
            </div>
          ) : loadError ? (
            <div className="bg-red-50 border border-red-200 rounded-xl p-5 text-sm text-red-700">
              {loadError}
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <CalendarDays className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#0B1F3B]">Tiada Rekod Kursus Dihadiri</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {scopedRecordsForUserList.length === 0
                    ? 'Belum ada rekod program, latihan, kursus atau seminar didaftarkan. Klik "Tambah Kursus Dihadiri" untuk mula merekod.'
                    : 'Tiada rekod sepadan dengan penapis carian semasa.'}
                </p>
              </div>
              {scopedRecordsForUserList.length === 0 && (
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                >
                  <Plus className="w-4 h-4 text-[#C69738]" />
                  <span>Tambah Kursus Dihadiri</span>
                </button>
              )}
            </div>
          ) : viewMode === 'list' ? (
            <div className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden">
              {/* Desktop / Laptop Table (1-page fit without horizontal scroll) */}
              <div className="hidden lg:block">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col className={isSupervisor ? 'w-[27%]' : 'w-[33%]'} />
                    {isSupervisor && <col className="w-[14%]" />}
                    <col className={isSupervisor ? 'w-[10%]' : 'w-[11%]'} />
                    <col className={isSupervisor ? 'w-[14%]' : 'w-[15%]'} />
                    <col className={isSupervisor ? 'w-[13%]' : 'w-[15%]'} />
                    <col className={isSupervisor ? 'w-[11%]' : 'w-[13%]'} />
                    <col className={isSupervisor ? 'w-[11%]' : 'w-[13%]'} />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-600">
                      <th className="py-3 px-3">Program / Latihan / Kursus / Seminar</th>
                      {isSupervisor && <th className="py-3 px-2.5">Pegawai</th>}
                      <th className="py-3 px-2.5">Peringkat</th>
                      <th className="py-3 px-2.5">Tarikh &amp; Tempoh</th>
                      <th className="py-3 px-2.5">Penganjur</th>
                      <th className="py-3 px-2.5">Bukti / Sijil</th>
                      <th className="py-3 px-3 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleRecords.map((rec) => {
                      const isRowExpanded = Boolean(expandedRowIds[rec.id]);
                      const hasLongContent =
                        (rec.courseName || '').length > 75 || (rec.organizer || '').length > 45;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3 px-3 align-top">
                            <p
                              className={`font-bold text-[#0B1F3B] text-sm leading-snug break-words ${
                                isRowExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              {rec.courseName}
                            </p>
                            {hasLongContent && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRowIds((prev) => ({
                                    ...prev,
                                    [rec.id]: !prev[rec.id],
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
                            <p className="text-[10px] font-mono-tabular text-slate-400 mt-0.5 truncate">
                              {rec.id}
                            </p>
                          </td>
                          {isSupervisor && (
                            <td className="py-3 px-2.5 align-top break-words">
                              <p className="font-semibold text-slate-800 leading-snug">
                                {rec.staffName}
                              </p>
                              <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                {rec.departmentName || '-'}
                              </p>
                            </td>
                          )}
                          <td className="py-3 px-2.5 align-top">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-[#0B1F3B] border border-slate-200 break-words">
                              {rec.level}
                            </span>
                          </td>
                          <td className="py-3 px-2.5 align-top font-mono-tabular text-slate-700 leading-snug break-words">
                            {rec.dateOrDuration}
                          </td>
                          <td className="py-3 px-2.5 align-top text-slate-700 leading-snug break-words">
                            <p className={isRowExpanded ? '' : 'line-clamp-2'}>{rec.organizer}</p>
                          </td>
                          <td className="py-3 px-2.5 align-top">
                            {renderEvidenceLinks(rec, true)}
                          </td>
                          <td className="py-3 px-3 align-top text-right">
                            {renderRecordActions(rec, true)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile / Tablet Cards */}
              <div className="lg:hidden divide-y divide-slate-200">
                {visibleRecords.map((rec) => {
                  const isRowExpanded = Boolean(expandedRowIds[rec.id]);
                  const hasLongContent =
                    (rec.courseName || '').length > 75 || (rec.organizer || '').length > 45;
                  return (
                    <div key={rec.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <p
                            className={`font-bold text-[#0B1F3B] text-sm leading-snug break-words ${
                              isRowExpanded ? '' : 'line-clamp-2'
                            }`}
                          >
                            {rec.courseName}
                          </p>
                          {hasLongContent && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedRowIds((prev) => ({
                                  ...prev,
                                  [rec.id]: !prev[rec.id],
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
                          <div className="flex flex-wrap items-center gap-1.5 text-xs">
                            <span className="inline-flex px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-[#0B1F3B] border border-slate-200">
                              {rec.level}
                            </span>
                            <span className="font-mono-tabular text-slate-600 text-[11px]">
                              {rec.dateOrDuration}
                            </span>
                          </div>
                        </div>
                      </div>
                      {isSupervisor && (
                        <p className="text-xs text-slate-600">
                          Pegawai: <span className="font-semibold text-slate-800">{rec.staffName}</span>
                        </p>
                      )}
                      <p className={`text-xs text-slate-600 ${isRowExpanded ? '' : 'line-clamp-2'}`}>
                        Penganjur: <span className="font-medium text-slate-800">{rec.organizer}</span>
                      </p>
                      <div>{renderEvidenceLinks(rec)}</div>
                      <div className="pt-2 border-t border-slate-100 flex justify-end">
                        {renderRecordActions(rec)}
                      </div>
                    </div>
                  );
                })}
              </div>

              {filteredRecords.length > INITIAL_VISIBLE_COURSES && (
                <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-slate-600 font-medium">
                    Memaparkan {visibleRecords.length} daripada {filteredRecords.length} rekod kursus dihadiri
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllRows((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                  >
                    {showAllRows ? (
                      <>
                        See less (Ringkaskan) <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        See more (+{filteredRecords.length - visibleRecords.length} rekod lagi){' '}
                        <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* YEAR GROUPED HISTORY VIEW */
            <div className="space-y-4">
              {recordsGroupedByYear.map(([yr, items]) => (
                <div
                  key={yr}
                  className="bg-white border border-slate-200 rounded-xl shadow-sm overflow-hidden"
                >
                  <div className="px-5 py-3 bg-[#0B1F3B] text-white flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-[#C69738]" />
                      <span className="text-sm font-bold">Tahun {yr}</span>
                    </div>
                    <span className="text-xs font-semibold text-slate-200">
                      {items.length} rekod ·{' '}
                      {items.reduce((acc, r) => acc + (Number(r.durationDays) || 0), 0)} hari
                    </span>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {items.map((rec) => {
                      const isRowExpanded = Boolean(expandedRowIds[rec.id]);
                      const hasLongContent =
                        (rec.courseName || '').length > 75 || (rec.organizer || '').length > 45;
                      return (
                        <div
                          key={rec.id}
                          className="p-4 sm:px-5 flex flex-col md:flex-row md:items-center md:justify-between gap-3 hover:bg-slate-50/70"
                        >
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-start gap-2">
                              <p
                                className={`font-bold text-sm text-[#0B1F3B] break-words ${
                                  isRowExpanded ? '' : 'line-clamp-2'
                                }`}
                              >
                                {rec.courseName}
                              </p>
                              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                                {rec.level}
                              </span>
                            </div>
                            {hasLongContent && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedRowIds((prev) => ({
                                    ...prev,
                                    [rec.id]: !prev[rec.id],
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
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                              <span className="font-mono-tabular">{rec.dateOrDuration}</span>
                              <span className={isRowExpanded ? '' : 'line-clamp-1'}>
                                Penganjur: {rec.organizer}
                              </span>
                              {isSupervisor && <span>Pegawai: {rec.staffName}</span>}
                            </div>
                            <div className="pt-1">{renderEvidenceLinks(rec)}</div>
                          </div>
                          {renderRecordActions(rec)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {filteredRecords.length > INITIAL_VISIBLE_COURSES && (
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm">
                  <span className="text-slate-600 font-medium">
                    Memaparkan {visibleRecords.length} daripada {filteredRecords.length} rekod kursus dihadiri
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAllRows((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors"
                  >
                    {showAllRows ? (
                      <>
                        See less (Ringkaskan) <ChevronUp className="w-3.5 h-3.5" />
                      </>
                    ) : (
                      <>
                        See more (+{filteredRecords.length - visibleRecords.length} rekod lagi){' '}
                        <ChevronDown className="w-3.5 h-3.5" />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ANALYTICS TAB (SUPERVISORS & ADMIN) */
        <div className="space-y-5">
          {/* Analytics Filters */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-sm p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                value={analyticsYearFilter}
                onChange={(e) => setAnalyticsYearFilter(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Tahun</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    Tahun {yr}
                  </option>
                ))}
              </select>

              <select
                value={analyticsLevelFilter}
                onChange={(e) => setAnalyticsLevelFilter(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Peringkat</option>
                {levelOptions.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              {userAccount.isAdmin && (
                <select
                  value={analyticsCenterFilter}
                  onChange={(e) => setAnalyticsCenterFilter(e.target.value)}
                  className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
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

              <select
                value={analyticsDeptFilter}
                onChange={(e) => setAnalyticsDeptFilter(e.target.value)}
                className="px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ALL">Semua Jabatan</option>
                {scopedDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Jumlah Rekod Kursus</p>
              <p className="text-2xl font-bold text-[#0B1F3B] mt-1 font-mono-tabular">
                {analyticsStats.total}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Tahun {CURRENT_YEAR}: {analyticsStats.currentYearCount} rekod
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Jumlah Hari Latihan</p>
              <p className="text-2xl font-bold text-[#0B1F3B] mt-1 font-mono-tabular">
                {analyticsStats.totalDays}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Kumulatif tempoh kehadiran</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Pegawai Terlibat</p>
              <p className="text-2xl font-bold text-[#0B1F3B] mt-1 font-mono-tabular">
                {analyticsStats.staffCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">Pegawai mempunyai rekod kursus</p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500 uppercase">Peringkat Tertinggi</p>
              <p className="text-lg font-bold text-[#0B1F3B] mt-1 truncate">
                {analyticsStats.topLevel?.level || '-'}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                {analyticsStats.topLevel ? `${analyticsStats.topLevel.count} rekod (${analyticsStats.topLevel.pct}%)` : 'Tiada data'}
              </p>
            </div>
          </div>

          {/* Chart & Year Summary */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <Layers className="w-4 h-4 text-[#0B1F3B]" />
                <h3 className="text-sm font-bold text-[#0B1F3B]">Taburan Mengikut Peringkat</h3>
              </div>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={analyticsStats.byLevel}
                    margin={{ top: 8, right: 16, left: -12, bottom: 20 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis
                      dataKey="level"
                      tick={{ fontSize: 11, fill: '#475569' }}
                      angle={-20}
                      textAnchor="end"
                      interval={0}
                      height={50}
                    />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                    <Tooltip />
                    <Bar dataKey="count" name="Bilangan Kursus" radius={[6, 6, 0, 0]}>
                      {analyticsStats.byLevel.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-4">
                <Building2 className="w-4 h-4 text-[#0B1F3B]" />
                <h3 className="text-sm font-bold text-[#0B1F3B]">Ringkasan Mengikut Tahun</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <th className="py-2 pr-3">Tahun</th>
                      <th className="py-2 px-3">Bil. Kursus</th>
                      <th className="py-2 px-3">Jumlah Hari</th>
                      <th className="py-2 px-3">Pegawai</th>
                      <th className="py-2 pl-3">Kebangsaan / Antarabangsa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono-tabular">
                    {analyticsStats.byYear.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-400">
                          Tiada data untuk dipaparkan.
                        </td>
                      </tr>
                    ) : (
                      analyticsStats.byYear.map((row) => (
                        <tr key={row.year}>
                          <td className="py-2.5 pr-3 font-bold text-[#0B1F3B]">{row.year}</td>
                          <td className="py-2.5 px-3">{row.total}</td>
                          <td className="py-2.5 px-3">{row.totalDays}</td>
                          <td className="py-2.5 px-3">{row.staffCount}</td>
                          <td className="py-2.5 pl-3">{row.nationalOrIntl}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Staff Summary Table */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-sm">
            <h3 className="text-sm font-bold text-[#0B1F3B] mb-3">
              Ringkasan Kehadiran Kursus Mengikut Pegawai
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="py-2 pr-3">Nama Pegawai</th>
                    <th className="py-2 px-3">Jabatan</th>
                    <th className="py-2 px-3">Bil. Kursus</th>
                    <th className="py-2 px-3">Jumlah Hari</th>
                    <th className="py-2 pl-3">Tahun Terkini</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {analyticsStats.byStaff.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400">
                        Tiada rekod kursus ditemui.
                      </td>
                    </tr>
                  ) : (
                    analyticsStats.byStaff.map((s) => (
                      <tr key={s.staffId}>
                        <td className="py-2.5 pr-3 font-semibold text-[#0B1F3B]">{s.staffName}</td>
                        <td className="py-2.5 px-3 text-slate-600">{s.departmentName}</td>
                        <td className="py-2.5 px-3 font-mono-tabular font-semibold">{s.total}</td>
                        <td className="py-2.5 px-3 font-mono-tabular">{s.totalDays} hari</td>
                        <td className="py-2.5 pl-3 font-mono-tabular">{s.latestYear}</td>
                      </tr>
                    ))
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
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0B1F3B] text-white flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5 min-w-0">
                <CalendarDays className="w-5 h-5 text-[#C69738] shrink-0" />
                <h3 className="text-sm sm:text-base font-bold truncate">
                  {editingRecord ? 'Kemaskini Kursus Dihadiri' : 'Tambah Kursus Dihadiri'}
                </h3>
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

            <form onSubmit={handleSaveRecord} className="flex-1 overflow-y-auto p-5 space-y-4">
              {formError && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {formError}
                </div>
              )}

              {/* 1. Nama Program / Latihan / Kursus / Seminar - wajib isi */}
              <div>
                <label className="block text-xs font-bold text-[#0B1F3B] mb-1">
                  1. Nama Program / Latihan / Kursus / Seminar <span className="text-red-600">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  maxLength={300}
                  value={formCourseName}
                  onChange={(e) => setFormCourseName(e.target.value.replace(/\r?\n/g, ' '))}
                  placeholder="Contoh: Bengkel Kecerdasan Buatan Dalam Pengurusan Pendidikan"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B] resize-y"
                />
              </div>

              {/* 2. Peringkat - wajib isi */}
              <div>
                <label className="block text-xs font-bold text-[#0B1F3B] mb-1">
                  2. Peringkat <span className="text-red-600">*</span>
                </label>
                <select
                  required
                  value={formLevel}
                  onChange={(e) => setFormLevel(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                >
                  <option value="">--Pilih Peringkat--</option>
                  {levelOptions.map((lvl) => (
                    <option key={lvl} value={lvl}>
                      {lvl}
                    </option>
                  ))}
                  {formLevel && !levelOptions.includes(formLevel) && (
                    <option value={formLevel}>{formLevel}</option>
                  )}
                </select>
              </div>

              {/* 3, 4 & 5. Tarikh Mula, Tarikh Akhir & Tempoh (auto kira) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0B1F3B] mb-1">
                    3. Tarikh Mula <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={formStartDate}
                    onChange={(e) => {
                      const nextStart = e.target.value;
                      setFormStartDate(nextStart);
                      if (nextStart && (!formEndDate || formEndDate < nextStart)) {
                        setFormEndDate(nextStart);
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B1F3B] mb-1">
                    4. Tarikh Akhir <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    min={formStartDate || undefined}
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#0B1F3B] mb-1">
                    5. Tempoh (Auto Kira)
                  </label>
                  <div className="flex items-center gap-2 px-3 py-2 text-sm border border-slate-200 bg-slate-50 rounded-lg text-slate-800 font-semibold font-mono-tabular">
                    <Clock className="w-4 h-4 text-[#0B1F3B] shrink-0" />
                    <span>
                      {durationCalc.valid
                        ? `${durationCalc.days} hari`
                        : formStartDate || formEndDate
                          ? 'Tarikh tidak sah'
                          : '-'}
                    </span>
                  </div>
                </div>
              </div>

              {durationCalc.valid && (
                <p className="text-xs text-slate-600 -mt-2 font-mono-tabular">
                  Paparan tempoh:{' '}
                  <span className="font-semibold text-[#0B1F3B]">
                    {formatExternalContributionDateRange(
                      formStartDate,
                      formEndDate,
                      durationCalc.days
                    )}
                  </span>
                </p>
              )}

              {/* 6. Penganjur - wajib isi */}
              <div>
                <label className="block text-xs font-bold text-[#0B1F3B] mb-1">
                  6. Penganjur <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={240}
                  value={formOrganizer}
                  onChange={(e) => setFormOrganizer(e.target.value)}
                  placeholder="Contoh: Institut Aminuddin Baki / Kementerian Pendidikan Malaysia"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                />
              </div>

              {/* 7. Bukti (Muat naik sijil atau pautan) - tidak wajib */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-[#0B1F3B]">
                    7. Bukti (Muat Naik Sijil atau Pautan)
                  </label>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-200/80 text-slate-600">
                    Tidak Wajib
                  </span>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pautan URL (Opsional)
                  </label>
                  <input
                    type="url"
                    maxLength={2000}
                    value={formEvidenceUrl}
                    onChange={(e) => setFormEvidenceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Muat Naik Sijil PDF / JPG / PNG (Maksimum 15 MB, Opsional)
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{formFile || formExistingDriveId ? 'Tukar Fail Sijil' : 'Pilih Fail Sijil'}</span>
                      <input
                        type="file"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={handleFileChange}
                        className="hidden"
                      />
                    </label>

                    {formFile && (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 bg-sky-50 border border-sky-200 rounded-lg text-xs text-sky-900">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[200px]">{formFile.name}</span>
                        <span className="text-[11px] text-sky-700">
                          ({formatBytes(formFile.size)})
                        </span>
                        <button
                          type="button"
                          onClick={() => setFormFile(null)}
                          className="text-sky-700 hover:text-red-600"
                          title="Buang fail dipilih"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}

                    {!formFile && formExistingDriveId && (
                      <div className="flex items-center gap-2 px-2.5 py-1.5 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900">
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate max-w-[200px]">
                          {formExistingFileName || 'Sijil sedia ada'}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setFormExistingDriveId('');
                            setFormExistingFileName('');
                            setFormExistingMimeType('');
                            setFormExistingFileSize(0);
                          }}
                          className="text-emerald-700 hover:text-red-600"
                          title="Padam lampiran sijil sedia ada"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-60"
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
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-xl w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0B1F3B] text-white flex items-center justify-between gap-4">
              <h3 className="text-sm font-bold truncate">Perincian Kursus Dihadiri</h3>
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
                <p className="text-slate-500 font-medium">Nama Program / Latihan / Kursus / Seminar</p>
                <p className="text-base font-bold text-[#0B1F3B] mt-0.5">{detailRecord.courseName}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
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
                  <p className="text-slate-500 font-medium">Peringkat</p>
                  <p className="font-semibold text-[#0B1F3B] mt-0.5">{detailRecord.level}</p>
                </div>
                <div>
                  <p className="text-slate-500 font-medium">Tarikh &amp; Tempoh</p>
                  <p className="font-mono-tabular text-slate-800 mt-0.5">
                    {detailRecord.dateOrDuration}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-slate-500 font-medium">Penganjur</p>
                  <p className="font-semibold text-slate-800 mt-0.5">{detailRecord.organizer}</p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-100">
                <p className="text-slate-500 font-medium mb-1">Bukti / Sijil</p>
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
        title="Padam Rekod Kursus Dihadiri"
        description={
          deleteTarget
            ? `Adakah anda pasti mahu memadam rekod "${deleteTarget.courseName}" (${deleteTarget.id})? Tindakan ini tidak boleh dipulihkan.`
            : ''
        }
        confirmLabel="Padam"
        variant="danger"
        busy={Boolean(deletingId)}
        onConfirm={handleConfirmDelete}
        onCancel={() => !deletingId && setDeleteTarget(null)}
      />

      {/* ADMIN CATALOG EDITOR MODAL */}
      {userAccount.isAdmin && (
        <AdminCatalogModal
          open={adminCatalogOpen}
          title="Edit Senarai Peringkat Kursus Dihadiri"
          description="Urus senarai pilihan Peringkat bagi modul Kursus Dihadiri."
          saving={savingCatalog}
          tabs={[
            {
              key: 'levels',
              label: 'Peringkat',
              placeholder: 'Contoh: Serantau',
              items: levelOptions,
            },
          ]}
          onClose={() => !savingCatalog && setAdminCatalogOpen(false)}
          onSave={async (updatedByKey) => {
            setSavingCatalog(true);
            try {
              await saveSystemSettings({
                attendedCourseLevels: updatedByKey.levels || [],
              });
              const latest = await getSystemSettings().catch(() => null);
              if (latest) setSysSettings(latest);
              await onSystemSettingsUpdated?.();
              showToast('success', 'Senarai Peringkat Kursus Dihadiri berjaya dikemas kini.');
              setAdminCatalogOpen(false);
            } catch (err: unknown) {
              const msg =
                err instanceof Error
                  ? err.message
                  : 'Gagal menyimpan senarai Peringkat Kursus Dihadiri.';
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
