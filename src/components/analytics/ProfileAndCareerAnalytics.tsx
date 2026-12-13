import React, { useEffect, useMemo, useState } from 'react';
import {
  ANALYTICS_PALETTE,
  AnalyticsBarChartCard,
  AnalyticsBreakdownSection,
  AnalyticsFilterBar,
  AnalyticsKpiGrid,
  AnalyticsLoadingCard,
  AnalyticsSummaryTableCard,
} from '../ModuleAnalyticsPrimitives';
import {
  QUALIFICATION_LEVELS,
  isCountableStaff,
  sortQualificationsHighestFirst,
} from '../../lib/constants';
import {
  getAllAchievementsForScope,
  getAllQualificationsForScope,
  getAllTeachingExperiencesForScope,
} from '../../services/firestoreService';
import type {
  Department,
  OrganizationCenter,
  Qualification,
  StaffAchievementsRecord,
  StaffProfile,
  TeachingExperienceRecord,
  UserAccount,
} from '../../types/iab';

function getErrorMessage(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

function buildScopeFilterCheck(
  userAccount: UserAccount,
  profiles: StaffProfile[],
  centerFilter: string,
  deptFilter: string
) {
  const profileMap = new Map(profiles.map((p) => [p.staffId, p]));
  const matches = (staffId: string, recCenterId?: string, recDeptId?: string) => {
    const prof = profileMap.get(staffId);
    const cid = prof?.centerId || recCenterId || '';
    const did = prof?.departmentId || recDeptId || '';
    if (userAccount.isAdmin) {
      if (centerFilter !== 'ALL' && cid !== centerFilter) return false;
      if (deptFilter !== 'ALL' && did !== deptFilter) return false;
      return true;
    }
    if (userAccount.role === 'L1') {
      if (userAccount.centerId && cid !== userAccount.centerId) return false;
      if (deptFilter !== 'ALL' && did !== deptFilter) return false;
      return true;
    }
    if (userAccount.role === 'L2') {
      return !userAccount.departmentId || did === userAccount.departmentId;
    }
    return false;
  };
  return { profileMap, matches };
}

/* ============================================================================
 * 1. PROFIL PEGAWAI ANALYTICS
 * ========================================================================== */
export const StaffProfileAnalyticsView: React.FC<{
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  onSelectStaff: (staffId: string) => void;
}> = ({ userAccount, profiles, organizations, departments, onSelectStaff }) => {
  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [lecturerFilter, setLecturerFilter] = useState<'ALL' | 'LECTURER' | 'NON_LECTURER'>('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');

  const countable = useMemo(
    () =>
      profiles.filter((p) => {
        if (!isCountableStaff(p)) return false;
        if (userAccount.isAdmin) return true;
        if (userAccount.role === 'L1') return !userAccount.centerId || p.centerId === userAccount.centerId;
        if (userAccount.role === 'L2') return !userAccount.departmentId || p.departmentId === userAccount.departmentId;
        return false;
      }),
    [profiles, userAccount]
  );

  const availableGrades = useMemo(() => {
    const set = new Set<string>();
    countable.forEach((p) => {
      if (p.grade?.trim()) set.add(p.grade.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'ms'));
  }, [countable]);

  const filtered = useMemo(
    () =>
      countable.filter((p) => {
        if (userAccount.isAdmin && centerFilter !== 'ALL' && p.centerId !== centerFilter) return false;
        if (deptFilter !== 'ALL' && p.departmentId !== deptFilter) return false;
        if (lecturerFilter === 'LECTURER' && !p.isLecturer) return false;
        if (lecturerFilter === 'NON_LECTURER' && p.isLecturer) return false;
        if (gradeFilter !== 'ALL' && (p.grade || '').trim() !== gradeFilter) return false;
        return true;
      }),
    [countable, userAccount.isAdmin, centerFilter, deptFilter, lecturerFilter, gradeFilter]
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const lecturers = filtered.filter((p) => p.isLecturer).length;
    const avgCompletion =
      total > 0
        ? Math.round(filtered.reduce((sum, p) => sum + (Number(p.completionPercent) || 0), 0) / total)
        : 0;
    const completeCount = filtered.filter((p) => (Number(p.completionPercent) || 0) >= 80).length;

    const posMap = new Map<string, number>();
    const gradeMap = new Map<string, number>();
    filtered.forEach((p) => {
      const pos = p.position?.trim() || 'Belum Diisi';
      posMap.set(pos, (posMap.get(pos) || 0) + 1);
      const grd = p.grade?.trim() || 'Belum Diisi';
      gradeMap.set(grd, (gradeMap.get(grd) || 0) + 1);
    });

    const byPosition = Array.from(posMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count], idx) => ({
        key: label,
        label,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const byGrade = Array.from(gradeMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const tierHigh = filtered.filter((p) => (Number(p.completionPercent) || 0) >= 80).length;
    const tierMid = filtered.filter((p) => {
      const pct = Number(p.completionPercent) || 0;
      return pct >= 50 && pct < 80;
    }).length;
    const tierLow = total - tierHigh - tierMid;

    const byCompletion = [
      { label: 'Lengkap (>=80%)', count: tierHigh, color: '#0F766E' },
      { label: 'Sederhana (50-79%)', count: tierMid, color: '#C69738' },
      { label: 'Perlu Kemas Kini (<50%)', count: tierLow, color: '#B45309' },
    ];

    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const orgMap = new Map(organizations.map((o) => [o.id, o.name]));
    const unitGroups = new Map<
      string,
      { name: string; total: number; lecturers: number; sumPct: number }
    >();
    filtered.forEach((p) => {
      const key = userAccount.isAdmin ? p.centerId || 'NONE' : p.departmentId || 'NONE';
      const name = userAccount.isAdmin
        ? p.centerName || orgMap.get(p.centerId) || 'Pusat Belum Ditetapkan'
        : p.departmentName || deptMap.get(p.departmentId) || 'Jabatan Belum Ditetapkan';
      const cur = unitGroups.get(key) || { name, total: 0, lecturers: 0, sumPct: 0 };
      cur.total += 1;
      if (p.isLecturer) cur.lecturers += 1;
      cur.sumPct += Number(p.completionPercent) || 0;
      unitGroups.set(key, cur);
    });

    const byUnit = Array.from(unitGroups.values())
      .map((u) => ({
        ...u,
        avgPct: u.total > 0 ? Math.round(u.sumPct / u.total) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    const byStaff = [...filtered].sort(
      (a, b) => (Number(b.completionPercent) || 0) - (Number(a.completionPercent) || 0)
    );

    return {
      total,
      lecturers,
      lecturerPct: total > 0 ? Math.round((lecturers / total) * 100) : 0,
      avgCompletion,
      completeCount,
      completePct: total > 0 ? Math.round((completeCount / total) * 100) : 0,
      byPosition,
      byGrade,
      byCompletion,
      byUnit,
      byStaff,
    };
  }, [filtered, departments, organizations, userAccount.isAdmin]);

  return (
    <div className="space-y-6">
      <AnalyticsFilterBar
        userAccount={userAccount}
        organizations={organizations}
        departments={departments}
        centerFilter={centerFilter}
        onCenterFilterChange={setCenterFilter}
        deptFilter={deptFilter}
        onDeptFilterChange={setDeptFilter}
        hasActiveFilters={
          centerFilter !== 'ALL' ||
          deptFilter !== 'ALL' ||
          lecturerFilter !== 'ALL' ||
          gradeFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setLecturerFilter('ALL');
          setGradeFilter('ALL');
        }}
      >
        <select
          value={lecturerFilter}
          onChange={(e) => setLecturerFilter(e.target.value as 'ALL' | 'LECTURER' | 'NON_LECTURER')}
          aria-label="Tapis Status Pensyarah"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Kategori Pegawai</option>
          <option value="LECTURER">Pensyarah / Tenaga Pengajar</option>
          <option value="NON_LECTURER">Bukan Pensyarah</option>
        </select>

        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          aria-label="Tapis Gred Hakiki"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Gred</option>
          {availableGrades.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid
        cards={[
          {
            label: 'Jumlah Pegawai',
            value: stats.total,
            sublabel: 'Pegawai aktif dalam skop semasa',
          },
          {
            label: 'Pensyarah / Tenaga Pengajar',
            value: stats.lecturers,
            sublabel: `${stats.lecturerPct}% daripada jumlah pegawai`,
          },
          {
            label: 'Purata Kelengkapan Profil',
            value: `${stats.avgCompletion}%`,
            sublabel: 'Berdasarkan keseluruhan komponen profil',
          },
          {
            label: 'Profil Lengkap (>=80%)',
            value: stats.completeCount,
            sublabel: `${stats.completePct}% pegawai mencapai >=80%`,
          },
        ]}
      />

      <AnalyticsBreakdownSection
        title="Pecahan Mengikut Jawatan Hakiki (Top 6)"
        totalLabel={`Jumlah: ${stats.total}`}
        items={stats.byPosition}
        unitLabel="daripada jumlah pegawai"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title="Agihan Pegawai Mengikut Gred Hakiki"
          data={stats.byGrade}
          orientation="horizontal"
          valueSuffix="pegawai"
        />
        <AnalyticsBarChartCard
          title="Agihan Tahap Kelengkapan Profil"
          data={stats.byCompletion}
          orientation="vertical"
          valueSuffix="pegawai"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <AnalyticsSummaryTableCard
          className="lg:col-span-2"
          title="Rumusan Mengikut Pegawai"
          countLabel={`${stats.byStaff.length} pegawai`}
          emptyLabel="Tiada rekod pegawai."
          rows={stats.byStaff}
          rowKey={(r) => r.staffId}
          columns={[
            {
              key: 'name',
              label: 'Pegawai',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => onSelectStaff(r.staffId)}
                  className="font-semibold text-[#0B1F3B] hover:underline text-left"
                >
                  {r.fullName || r.staffId}
                </button>
              ),
            },
            {
              key: 'position',
              label: 'Jawatan & Gred',
              render: (r) => (
                <span className="text-slate-700">
                  {r.position || '-'} {r.grade ? `(${r.grade})` : ''}
                </span>
              ),
            },
            {
              key: 'dept',
              label: 'Jabatan',
              render: (r) => <span className="text-slate-600">{r.departmentName || '-'}</span>,
            },
            {
              key: 'pct',
              label: 'Kelengkapan',
              align: 'right',
              render: (r) => (
                <span className="font-bold font-mono-tabular text-[#0B1F3B]">
                  {r.completionPercent || 0}%
                </span>
              ),
            },
          ]}
        />

        <AnalyticsSummaryTableCard
          title={userAccount.isAdmin ? 'Rumusan Mengikut Pusat' : 'Rumusan Mengikut Jabatan'}
          countLabel={`${stats.byUnit.length} unit`}
          emptyLabel="Tiada data unit."
          rows={stats.byUnit}
          rowKey={(r, i) => `${r.name}-${i}`}
          columns={[
            {
              key: 'unit',
              label: userAccount.isAdmin ? 'Pusat' : 'Jabatan',
              render: (r) => <span className="font-semibold text-[#0B1F3B]">{r.name}</span>,
            },
            {
              key: 'lecturers',
              label: 'Pensyarah',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.lecturers}</span>,
            },
            {
              key: 'avgPct',
              label: 'Purata %',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.avgPct}%</span>,
            },
            {
              key: 'total',
              label: 'Jumlah',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.total}</span>,
            },
          ]}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. KELULUSAN AKADEMIK ANALYTICS
 * ========================================================================== */
export const AcademicQualificationsAnalyticsView: React.FC<{
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  onSelectStaff: (staffId: string) => void;
}> = ({ userAccount, profiles, organizations, departments, onSelectStaff }) => {
  const [records, setRecords] = useState<Qualification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAllQualificationsForScope(userAccount)
      .then((res) => {
        if (active) setRecords(res);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Gagal memuatkan analitik kelulusan akademik.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userAccount]);

  const { profileMap, matches } = useMemo(
    () => buildScopeFilterCheck(userAccount, profiles, centerFilter, deptFilter),
    [userAccount, profiles, centerFilter, deptFilter]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    records.forEach((r) => {
      if (r.graduationYear?.trim()) yrs.add(r.graduationYear.trim());
    });
    return Array.from(yrs).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
  }, [records]);

  const filtered = useMemo(
    () =>
      records.filter((r) => {
        if (!matches(r.staffId, r.centerId, r.departmentId)) return false;
        if (levelFilter !== 'ALL' && r.level !== levelFilter) return false;
        if (yearFilter !== 'ALL' && (r.graduationYear || '').trim() !== yearFilter) return false;
        return true;
      }),
    [records, matches, levelFilter, yearFilter]
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const staffSet = new Set(filtered.map((r) => r.staffId));
    const phdRecs = filtered.filter((r) => r.level === 'PhD');
    const masterRecs = filtered.filter((r) => r.level === 'Sarjana');
    const phdStaff = new Set(phdRecs.map((r) => r.staffId)).size;
    const masterStaff = new Set(masterRecs.map((r) => r.staffId)).size;

    const byLevel = QUALIFICATION_LEVELS.map((lvl, idx) => {
      const list = filtered.filter((r) => r.level === lvl);
      return {
        key: lvl,
        label: lvl,
        count: list.length,
        staffCount: new Set(list.map((r) => r.staffId)).size,
        pct: total > 0 ? Math.round((list.length / total) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      };
    });

    const instMap = new Map<string, number>();
    filtered.forEach((r) => {
      const inst = r.institution?.trim() || 'Lain-lain';
      instMap.set(inst, (instMap.get(inst) || 0) + 1);
    });
    const byInstitution = Array.from(instMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));
    const staffGroups = new Map<string, Qualification[]>();
    filtered.forEach((r) => {
      const arr = staffGroups.get(r.staffId) || [];
      arr.push(r);
      staffGroups.set(r.staffId, arr);
    });

    const byStaff = Array.from(staffGroups.entries())
      .map(([staffId, list]) => {
        const sorted = sortQualificationsHighestFirst(list);
        const prof = profileMap.get(staffId);
        const latestYear = list.reduce(
          (max, x) => Math.max(max, parseInt(x.graduationYear || '0', 10) || 0),
          0
        );
        return {
          staffId,
          staffName: prof?.fullName || staffId,
          departmentName: prof?.departmentName || deptNameMap.get(list[0]?.departmentId || '') || '-',
          highestLevel: sorted[0]?.level || '-',
          latestYear: latestYear > 0 ? String(latestYear) : '-',
          total: list.length,
        };
      })
      .sort((a, b) => b.total - a.total || a.staffName.localeCompare(b.staffName, 'ms'));

    return {
      total,
      staffCount: staffSet.size,
      phdStaff,
      phdCount: phdRecs.length,
      masterStaff,
      masterCount: masterRecs.length,
      byLevel,
      byInstitution,
      byStaff,
    };
  }, [filtered, profileMap, departments]);

  if (loading) return <AnalyticsLoadingCard message="Memuatkan analitik kelulusan akademik..." />;
  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-xs text-red-700">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AnalyticsFilterBar
        userAccount={userAccount}
        organizations={organizations}
        departments={departments}
        centerFilter={centerFilter}
        onCenterFilterChange={setCenterFilter}
        deptFilter={deptFilter}
        onDeptFilterChange={setDeptFilter}
        hasActiveFilters={
          centerFilter !== 'ALL' ||
          deptFilter !== 'ALL' ||
          levelFilter !== 'ALL' ||
          yearFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setLevelFilter('ALL');
          setYearFilter('ALL');
        }}
      >
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          aria-label="Tapis Tahap Kelayakan"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Tahap</option>
          {QUALIFICATION_LEVELS.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>

        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          aria-label="Tapis Tahun Graduasi"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Tahun Tamat</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid
        cards={[
          {
            label: 'Jumlah Rekod Kelulusan',
            value: stats.total,
            sublabel: 'Rekod kelayakan akademik aktif',
          },
          {
            label: 'Pegawai Berkelulusan',
            value: stats.staffCount,
            sublabel: 'Pegawai mempunyai >= 1 rekod',
          },
          {
            label: 'Pemegang PhD',
            value: stats.phdStaff,
            sublabel: `${stats.phdCount} rekod ijazah kedoktoran`,
          },
          {
            label: 'Pemegang Sarjana',
            value: stats.masterStaff,
            sublabel: `${stats.masterCount} rekod ijazah sarjana`,
          },
        ]}
      />

      <AnalyticsBreakdownSection
        title="Pecahan Mengikut Tahap Kelayakan Akademik"
        totalLabel={`Jumlah: ${stats.total}`}
        items={stats.byLevel}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title="Agihan Mengikut Tahap Kelayakan"
          data={stats.byLevel}
          orientation="vertical"
          valueSuffix="rekod"
        />
        <AnalyticsBarChartCard
          title="Top 6 Institusi Pengajian"
          data={stats.byInstitution}
          orientation="horizontal"
          valueSuffix="rekod"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <AnalyticsSummaryTableCard
          className="lg:col-span-2"
          title="Rumusan Mengikut Pegawai"
          countLabel={`${stats.byStaff.length} pegawai`}
          emptyLabel="Tiada rekod pegawai."
          rows={stats.byStaff}
          rowKey={(r) => r.staffId}
          columns={[
            {
              key: 'name',
              label: 'Pegawai',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => onSelectStaff(r.staffId)}
                  className="font-semibold text-[#0B1F3B] hover:underline text-left"
                >
                  {r.staffName}
                </button>
              ),
            },
            {
              key: 'dept',
              label: 'Jabatan',
              render: (r) => <span className="text-slate-600">{r.departmentName}</span>,
            },
            {
              key: 'highest',
              label: 'Kelayakan Tertinggi',
              render: (r) => <span className="font-semibold text-[#0B1F3B]">{r.highestLevel}</span>,
            },
            {
              key: 'latest',
              label: 'Tahun Terkini',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.latestYear}</span>,
            },
            {
              key: 'total',
              label: 'Jumlah',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.total}</span>,
            },
          ]}
        />

        <AnalyticsSummaryTableCard
          title="Rumusan Mengikut Tahap"
          countLabel={`${stats.byLevel.length} tahap`}
          emptyLabel="Tiada rekod tahap."
          rows={stats.byLevel}
          rowKey={(r) => r.key}
          columns={[
            {
              key: 'level',
              label: 'Tahap',
              render: (r) => <span className="font-bold text-[#0B1F3B]">{r.label}</span>,
            },
            {
              key: 'staff',
              label: 'Pegawai',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.staffCount}</span>,
            },
            {
              key: 'total',
              label: 'Rekod',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.count}</span>,
            },
          ]}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. PENGALAMAN MENGAJAR ANALYTICS
 * ========================================================================== */
type TeachingFlatEntry = {
  id: string;
  staffId: string;
  centerId: string;
  departmentId: string;
  category: 'Di IAB' | 'Di Sekolah' | 'Luar IAB & Sekolah';
  subjectOrModule: string;
  teachingType: string;
  years: number;
};

export const TeachingExperienceAnalyticsView: React.FC<{
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  onSelectStaff: (staffId: string) => void;
}> = ({ userAccount, profiles, organizations, departments, onSelectStaff }) => {
  const [records, setRecords] = useState<TeachingExperienceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'Di IAB' | 'Di Sekolah' | 'Luar IAB & Sekolah'>('ALL');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAllTeachingExperiencesForScope(userAccount)
      .then((res) => {
        if (active) setRecords(res);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Gagal memuatkan analitik pengalaman mengajar.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userAccount]);

  const { profileMap, matches } = useMemo(
    () => buildScopeFilterCheck(userAccount, profiles, centerFilter, deptFilter),
    [userAccount, profiles, centerFilter, deptFilter]
  );

  const flatEntries = useMemo(() => {
    const out: TeachingFlatEntry[] = [];
    records.forEach((rec) => {
      if (!matches(rec.staffId, rec.centerId, rec.departmentId)) return;
      (rec.iabTeachingList || []).forEach((item) =>
        out.push({
          id: item.id,
          staffId: rec.staffId,
          centerId: rec.centerId,
          departmentId: rec.departmentId,
          category: 'Di IAB',
          subjectOrModule: item.moduleOrField,
          teachingType: item.teachingType || 'Pengajaran IAB',
          years: Number(item.years) || 0,
        })
      );
      (rec.schoolTeachingList || []).forEach((item) =>
        out.push({
          id: item.id,
          staffId: rec.staffId,
          centerId: rec.centerId,
          departmentId: rec.departmentId,
          category: 'Di Sekolah',
          subjectOrModule: item.subject,
          teachingType: 'Mata Pelajaran Sekolah',
          years: Number(item.years) || 0,
        })
      );
      (rec.externalTeachingList || []).forEach((item) =>
        out.push({
          id: item.id,
          staffId: rec.staffId,
          centerId: rec.centerId,
          departmentId: rec.departmentId,
          category: 'Luar IAB & Sekolah',
          subjectOrModule: `${item.institution} — ${item.moduleOrField}`,
          teachingType: item.teachingType || 'Pengajaran Luar',
          years: Number(item.years) || 0,
        })
      );
    });
    return out;
  }, [records, matches]);

  const filtered = useMemo(
    () =>
      flatEntries.filter((e) => categoryFilter === 'ALL' || e.category === categoryFilter),
    [flatEntries, categoryFilter]
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const staffSet = new Set(filtered.map((e) => e.staffId));
    const iabList = filtered.filter((e) => e.category === 'Di IAB');
    const iabStaff = new Set(iabList.map((e) => e.staffId)).size;
    const totalIabYears = Math.round(iabList.reduce((s, e) => s + e.years, 0) * 10) / 10;
    const avgIabYears = iabStaff > 0 ? Math.round((totalIabYears / iabStaff) * 10) / 10 : 0;

    const categories: Array<'Di IAB' | 'Di Sekolah' | 'Luar IAB & Sekolah'> = [
      'Di IAB',
      'Di Sekolah',
      'Luar IAB & Sekolah',
    ];
    const byCategory = categories.map((cat, idx) => {
      const list = filtered.filter((e) => e.category === cat);
      const yrs = Math.round(list.reduce((s, e) => s + e.years, 0) * 10) / 10;
      return {
        key: cat,
        label: cat,
        count: list.length,
        staffCount: new Set(list.map((e) => e.staffId)).size,
        yearsTotal: yrs,
        pct: total > 0 ? Math.round((list.length / total) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      };
    });

    const typeMap = new Map<string, number>();
    filtered.forEach((e) => {
      typeMap.set(e.teachingType, (typeMap.get(e.teachingType) || 0) + 1);
    });
    const byType = Array.from(typeMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));
    const staffGroups = new Map<string, TeachingFlatEntry[]>();
    filtered.forEach((e) => {
      const arr = staffGroups.get(e.staffId) || [];
      arr.push(e);
      staffGroups.set(e.staffId, arr);
    });

    const byStaff = Array.from(staffGroups.entries())
      .map(([staffId, list]) => {
        const prof = profileMap.get(staffId);
        const iabCount = list.filter((e) => e.category === 'Di IAB').length;
        const schCount = list.filter((e) => e.category === 'Di Sekolah').length;
        const extCount = list.filter((e) => e.category === 'Luar IAB & Sekolah').length;
        const totalYears = Math.round(list.reduce((s, e) => s + e.years, 0) * 10) / 10;
        return {
          staffId,
          staffName: prof?.fullName || staffId,
          departmentName: prof?.departmentName || deptNameMap.get(list[0]?.departmentId || '') || '-',
          breakdownText: `IAB: ${iabCount} · Sek: ${schCount} · Luar: ${extCount}`,
          totalYears,
          total: list.length,
        };
      })
      .sort((a, b) => b.total - a.total || b.totalYears - a.totalYears);

    return {
      total,
      staffCount: staffSet.size,
      iabCount: iabList.length,
      iabStaff,
      totalIabYears,
      avgIabYears,
      byCategory,
      byType,
      byStaff,
    };
  }, [filtered, profileMap, departments]);

  if (loading) return <AnalyticsLoadingCard message="Memuatkan analitik pengalaman mengajar..." />;
  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-xs text-red-700">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AnalyticsFilterBar
        userAccount={userAccount}
        organizations={organizations}
        departments={departments}
        centerFilter={centerFilter}
        onCenterFilterChange={setCenterFilter}
        deptFilter={deptFilter}
        onDeptFilterChange={setDeptFilter}
        hasActiveFilters={
          centerFilter !== 'ALL' || deptFilter !== 'ALL' || categoryFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setCategoryFilter('ALL');
        }}
      >
        <select
          value={categoryFilter}
          onChange={(e) =>
            setCategoryFilter(
              e.target.value as 'ALL' | 'Di IAB' | 'Di Sekolah' | 'Luar IAB & Sekolah'
            )
          }
          aria-label="Tapis Kategori Pengalaman"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Di IAB">Di IAB</option>
          <option value="Di Sekolah">Di Sekolah</option>
          <option value="Luar IAB & Sekolah">Luar IAB &amp; Sekolah</option>
        </select>
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid
        cards={[
          {
            label: 'Jumlah Rekod Mengajar',
            value: stats.total,
            sublabel: 'Gabungan IAB, Sekolah & Luar',
          },
          {
            label: 'Bilangan Pegawai Terlibat',
            value: stats.staffCount,
            sublabel: 'Pegawai mempunyai >= 1 rekod',
          },
          {
            label: 'Rekod Pengalaman di IAB',
            value: stats.iabCount,
            sublabel: `${stats.iabStaff} pegawai mengajar di IAB`,
          },
          {
            label: 'Purata Tahun Mengajar (IAB)',
            value: `${stats.avgIabYears} thn`,
            sublabel: `Jumlah terkumpul ${stats.totalIabYears} tahun`,
          },
        ]}
      />

      <AnalyticsBreakdownSection
        title="Pecahan Mengikut Kategori Pengalaman Mengajar"
        totalLabel={`Jumlah: ${stats.total}`}
        items={stats.byCategory}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title="Agihan Rekod Mengikut Kategori"
          data={stats.byCategory}
          orientation="vertical"
          valueSuffix="rekod"
        />
        <AnalyticsBarChartCard
          title="Agihan Jenis Pengajaran (Top 6)"
          data={stats.byType}
          orientation="horizontal"
          valueSuffix="rekod"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <AnalyticsSummaryTableCard
          className="lg:col-span-2"
          title="Rumusan Mengikut Pegawai"
          countLabel={`${stats.byStaff.length} pegawai`}
          emptyLabel="Tiada rekod pegawai."
          rows={stats.byStaff}
          rowKey={(r) => r.staffId}
          columns={[
            {
              key: 'name',
              label: 'Pegawai',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => onSelectStaff(r.staffId)}
                  className="font-semibold text-[#0B1F3B] hover:underline text-left"
                >
                  {r.staffName}
                </button>
              ),
            },
            {
              key: 'dept',
              label: 'Jabatan',
              render: (r) => <span className="text-slate-600">{r.departmentName}</span>,
            },
            {
              key: 'breakdown',
              label: 'Pecahan Rekod',
              render: (r) => <span className="text-slate-700 font-mono-tabular">{r.breakdownText}</span>,
            },
            {
              key: 'years',
              label: 'Jumlah Tahun',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.totalYears} thn</span>,
            },
            {
              key: 'total',
              label: 'Rekod',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.total}</span>,
            },
          ]}
        />

        <AnalyticsSummaryTableCard
          title="Rumusan Mengikut Kategori"
          countLabel={`${stats.byCategory.length} kategori`}
          emptyLabel="Tiada data."
          rows={stats.byCategory}
          rowKey={(r) => r.key}
          columns={[
            {
              key: 'cat',
              label: 'Kategori',
              render: (r) => <span className="font-bold text-[#0B1F3B]">{r.label}</span>,
            },
            {
              key: 'staff',
              label: 'Pegawai',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.staffCount}</span>,
            },
            {
              key: 'years',
              label: 'Tahun',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.yearsTotal}</span>,
            },
            {
              key: 'count',
              label: 'Rekod',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.count}</span>,
            },
          ]}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. PENCAPAIAN ANALYTICS
 * ========================================================================== */
type AchievementFlatEntry = {
  id: string;
  staffId: string;
  centerId: string;
  departmentId: string;
  category: 'Anugerah APC' | 'Inovasi & Kreativiti' | 'Lain-lain Pencapaian';
  title: string;
  level: string;
  year: string;
};

export const AchievementsAnalyticsView: React.FC<{
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  onSelectStaff: (staffId: string) => void;
}> = ({ userAccount, profiles, organizations, departments, onSelectStaff }) => {
  const [records, setRecords] = useState<StaffAchievementsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAllAchievementsForScope(userAccount)
      .then((res) => {
        if (active) setRecords(res);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Gagal memuatkan analitik pencapaian.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userAccount]);

  const { profileMap, matches } = useMemo(
    () => buildScopeFilterCheck(userAccount, profiles, centerFilter, deptFilter),
    [userAccount, profiles, centerFilter, deptFilter]
  );

  const flatEntries = useMemo(() => {
    const out: AchievementFlatEntry[] = [];
    records.forEach((rec) => {
      if (!matches(rec.staffId, rec.centerId, rec.departmentId)) return;
      (rec.apcAwards || []).forEach((a) =>
        out.push({
          id: a.id,
          staffId: rec.staffId,
          centerId: rec.centerId,
          departmentId: rec.departmentId,
          category: 'Anugerah APC',
          title: a.awardName,
          level: 'Kementerian / Perkhidmatan Awam',
          year: String(a.year || '').trim(),
        })
      );
      (rec.innovations || []).forEach((inv) =>
        out.push({
          id: inv.id,
          staffId: rec.staffId,
          centerId: rec.centerId,
          departmentId: rec.departmentId,
          category: 'Inovasi & Kreativiti',
          title: inv.projectName,
          level: inv.level || 'Lain-lain',
          year: String(inv.year || '').trim(),
        })
      );
      (rec.otherAchievements || []).forEach((oth) => {
        const yearMatch = String(oth.dateOrYear || '').match(/\d{4}/);
        out.push({
          id: oth.id,
          staffId: rec.staffId,
          centerId: rec.centerId,
          departmentId: rec.departmentId,
          category: 'Lain-lain Pencapaian',
          title: oth.title,
          level: oth.level || 'Lain-lain',
          year: yearMatch ? yearMatch[0] : String(oth.dateOrYear || '').trim(),
        });
      });
    });
    return out;
  }, [records, matches]);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    flatEntries.forEach((e) => {
      if (/^\d{4}$/.test(e.year)) yrs.add(e.year);
    });
    return Array.from(yrs).sort((a, b) => Number(b) - Number(a));
  }, [flatEntries]);

  const filtered = useMemo(
    () =>
      flatEntries.filter((e) => {
        if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
        if (yearFilter !== 'ALL' && e.year !== yearFilter) return false;
        return true;
      }),
    [flatEntries, categoryFilter, yearFilter]
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const staffSet = new Set(filtered.map((e) => e.staffId));
    const apcList = filtered.filter((e) => e.category === 'Anugerah APC');
    const invList = filtered.filter((e) => e.category === 'Inovasi & Kreativiti');
    const otherList = filtered.filter((e) => e.category === 'Lain-lain Pencapaian');

    const cats: Array<'Anugerah APC' | 'Inovasi & Kreativiti' | 'Lain-lain Pencapaian'> = [
      'Anugerah APC',
      'Inovasi & Kreativiti',
      'Lain-lain Pencapaian',
    ];
    const byCategory = cats.map((c, idx) => {
      const cnt = filtered.filter((e) => e.category === c).length;
      return {
        key: c,
        label: c,
        count: cnt,
        pct: total > 0 ? Math.round((cnt / total) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      };
    });

    const levelMap = new Map<string, number>();
    filtered.forEach((e) => {
      const lvl = e.level || 'Lain-lain';
      levelMap.set(lvl, (levelMap.get(lvl) || 0) + 1);
    });
    const byLevel = Array.from(levelMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const yrMap = new Map<string, AchievementFlatEntry[]>();
    filtered.forEach((e) => {
      const yr = /^\d{4}$/.test(e.year) ? e.year : 'Lain-lain';
      const arr = yrMap.get(yr) || [];
      arr.push(e);
      yrMap.set(yr, arr);
    });
    const byYearChart = Array.from(yrMap.entries())
      .filter(([y]) => /^\d{4}$/.test(y))
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .slice(-8)
      .map(([label, list], idx) => ({
        label,
        count: list.length,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const byYearTable = Array.from(yrMap.entries())
      .sort((a, b) => (parseInt(b[0], 10) || 0) - (parseInt(a[0], 10) || 0))
      .map(([year, list]) => ({
        year,
        staffCount: new Set(list.map((e) => e.staffId)).size,
        nationalOrIntl: list.filter((e) => /kebangsaan|antarabangsa/i.test(e.level)).length,
        total: list.length,
      }));

    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));
    const staffGroups = new Map<string, AchievementFlatEntry[]>();
    filtered.forEach((e) => {
      const arr = staffGroups.get(e.staffId) || [];
      arr.push(e);
      staffGroups.set(e.staffId, arr);
    });

    const byStaff = Array.from(staffGroups.entries())
      .map(([staffId, list]) => {
        const prof = profileMap.get(staffId);
        const apc = list.filter((e) => e.category === 'Anugerah APC').length;
        const inv = list.filter((e) => e.category === 'Inovasi & Kreativiti').length;
        const oth = list.filter((e) => e.category === 'Lain-lain Pencapaian').length;
        const latestYr = list.reduce(
          (m, x) => Math.max(m, parseInt(x.year || '0', 10) || 0),
          0
        );
        return {
          staffId,
          staffName: prof?.fullName || staffId,
          departmentName: prof?.departmentName || deptNameMap.get(list[0]?.departmentId || '') || '-',
          breakdownText: `APC: ${apc} · Inovasi: ${inv} · Lain: ${oth}`,
          latestYear: latestYr > 0 ? String(latestYr) : '-',
          total: list.length,
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      total,
      staffCount: staffSet.size,
      apcStaff: new Set(apcList.map((e) => e.staffId)).size,
      apcCount: apcList.length,
      invCount: invList.length,
      otherCount: otherList.length,
      byCategory,
      byLevel,
      byYearChart,
      byYearTable,
      byStaff,
    };
  }, [filtered, profileMap, departments]);

  if (loading) return <AnalyticsLoadingCard message="Memuatkan analitik pencapaian..." />;
  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-xl p-6 text-xs text-red-700">
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AnalyticsFilterBar
        userAccount={userAccount}
        organizations={organizations}
        departments={departments}
        centerFilter={centerFilter}
        onCenterFilterChange={setCenterFilter}
        deptFilter={deptFilter}
        onDeptFilterChange={setDeptFilter}
        hasActiveFilters={
          centerFilter !== 'ALL' ||
          deptFilter !== 'ALL' ||
          categoryFilter !== 'ALL' ||
          yearFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setCategoryFilter('ALL');
          setYearFilter('ALL');
        }}
      >
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Tapis Kategori Pencapaian"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Anugerah APC">Anugerah APC</option>
          <option value="Inovasi & Kreativiti">Inovasi &amp; Kreativiti</option>
          <option value="Lain-lain Pencapaian">Lain-lain Pencapaian</option>
        </select>

        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          aria-label="Tapis Tahun Pencapaian"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Tahun</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid
        cards={[
          {
            label: 'Jumlah Rekod Pencapaian',
            value: stats.total,
            sublabel: 'APC, Inovasi & Pengiktirafan Lain',
          },
          {
            label: 'Bilangan Pegawai Terlibat',
            value: stats.staffCount,
            sublabel: 'Pegawai mempunyai >= 1 pencapaian',
          },
          {
            label: 'Penerima Anugerah APC',
            value: stats.apcStaff,
            sublabel: `${stats.apcCount} rekod anugerah APC`,
          },
          {
            label: 'Inovasi & Lain-lain',
            value: stats.invCount + stats.otherCount,
            sublabel: `${stats.invCount} inovasi · ${stats.otherCount} lain-lain`,
          },
        ]}
      />

      <AnalyticsBreakdownSection
        title="Pecahan Mengikut Kategori Pencapaian"
        totalLabel={`Jumlah: ${stats.total}`}
        items={stats.byCategory}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title="Agihan Mengikut Peringkat Pencapaian"
          data={stats.byLevel}
          orientation="horizontal"
          valueSuffix="rekod"
        />
        <AnalyticsBarChartCard
          title="Trend Pencapaian Mengikut Tahun"
          data={stats.byYearChart}
          orientation="vertical"
          valueSuffix="rekod"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <AnalyticsSummaryTableCard
          className="lg:col-span-2"
          title="Rumusan Mengikut Pegawai"
          countLabel={`${stats.byStaff.length} pegawai`}
          emptyLabel="Tiada rekod pegawai."
          rows={stats.byStaff}
          rowKey={(r) => r.staffId}
          columns={[
            {
              key: 'name',
              label: 'Pegawai',
              render: (r) => (
                <button
                  type="button"
                  onClick={() => onSelectStaff(r.staffId)}
                  className="font-semibold text-[#0B1F3B] hover:underline text-left"
                >
                  {r.staffName}
                </button>
              ),
            },
            {
              key: 'dept',
              label: 'Jabatan',
              render: (r) => <span className="text-slate-600">{r.departmentName}</span>,
            },
            {
              key: 'breakdown',
              label: 'Pecahan Kategori',
              render: (r) => <span className="text-slate-700 font-mono-tabular">{r.breakdownText}</span>,
            },
            {
              key: 'year',
              label: 'Tahun Terkini',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.latestYear}</span>,
            },
            {
              key: 'total',
              label: 'Jumlah',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.total}</span>,
            },
          ]}
        />

        <AnalyticsSummaryTableCard
          title="Rumusan Mengikut Tahun"
          countLabel={`${stats.byYearTable.length} tahun`}
          emptyLabel="Tiada rekod tahunan."
          rows={stats.byYearTable}
          rowKey={(r) => r.year}
          columns={[
            {
              key: 'year',
              label: 'Tahun',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.year}</span>,
            },
            {
              key: 'staff',
              label: 'Pegawai',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.staffCount}</span>,
            },
            {
              key: 'nat',
              label: 'Keb./Ant.',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.nationalOrIntl}</span>,
            },
            {
              key: 'total',
              label: 'Rekod',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.total}</span>,
            },
          ]}
        />
      </div>
    </div>
  );
};
