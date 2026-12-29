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
  FUNCTION_LEVEL_OPTIONS,
  RESEARCH_PUBLICATION_TYPES,
  WRITING_PUBLICATION_TYPES,
  hasValidAchievement,
} from '../../lib/constants';
import {
  getAllPublicationsForScope,
  getAllStaffFunctionsForScope,
} from '../../services/firestoreService';
import type {
  Department,
  OrganizationCenter,
  Publication,
  StaffFunctionsRecord,
  StaffProfile,
  SystemSetting,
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
 * FUNGSI 1, 2, 5, 6 ANALYTICS (STAFF FUNCTIONS)
 * ========================================================================== */
export const StaffFunctionsAnalyticsView: React.FC<{
  activeSection: 'latihan' | 'konsultasi' | 'pentaksiran' | 'pemikir';
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings?: SystemSetting | null;
  onSelectStaff: (staffId: string) => void;
}> = ({
  activeSection,
  userAccount,
  profiles,
  organizations,
  departments,
  sysSettings,
  onSelectStaff,
}) => {
  const [records, setRecords] = useState<StaffFunctionsRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [subFilter, setSubFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  const currentYear = String(new Date().getFullYear());

  useEffect(() => {
    setYearFilter('ALL');
    setSubFilter('ALL');
    setLevelFilter('ALL');
    setStatusFilter('ALL');
  }, [activeSection]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAllStaffFunctionsForScope(userAccount)
      .then((res) => {
        if (active) setRecords(res);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Gagal memuatkan analitik fungsi pegawai.'));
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

  const scopedRecords = useMemo(
    () => records.filter((r) => matches(r.staffId, r.centerId, r.departmentId)),
    [records, matches]
  );

  const deptNameMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d.name])),
    [departments]
  );

  // Extract section-specific normalized entries
  const normalized = useMemo(() => {
    type Entry = {
      id: string;
      staffId: string;
      departmentId: string;
      category: string;
      secondary: string;
      level?: string;
      year: string;
      score?: number;
      status?: string;
    };

    const list: Entry[] = [];
    scopedRecords.forEach((rec) => {
      if (activeSection === 'latihan') {
        (rec.trainings || []).forEach((t) =>
          list.push({
            id: t.id,
            staffId: rec.staffId,
            departmentId: rec.departmentId,
            category: 'Latihan / Modul',
            secondary: t.role || 'Tenaga Pengajar',
            year: String(t.year || '').trim(),
          })
        );
        (rec.programManagements || []).forEach((p) =>
          list.push({
            id: p.id,
            staffId: rec.staffId,
            departmentId: rec.departmentId,
            category: 'Pengurusan Program',
            secondary: p.role || 'Penyelaras',
            year: String(p.year || '').trim(),
          })
        );
      } else if (activeSection === 'konsultasi') {
        (rec.consultations || []).forEach((c) =>
          list.push({
            id: c.id,
            staffId: rec.staffId,
            departmentId: rec.departmentId,
            category: c.consultationType || 'Lain-lain',
            secondary: c.role || 'Perunding',
            level: c.level?.trim() || '',
            year: String(c.year || '').trim(),
          })
        );
      } else if (activeSection === 'pentaksiran') {
        (rec.npqelSupervisions || []).forEach((n) =>
          list.push({
            id: n.id,
            staffId: rec.staffId,
            departmentId: rec.departmentId,
            category: 'Penyeliaan NPQEL',
            secondary: n.participantClass || 'NPQEL',
            year: String(n.year || '').trim(),
          })
        );
        (rec.programEvaluations || []).forEach((e) =>
          list.push({
            id: e.id,
            staffId: rec.staffId,
            departmentId: rec.departmentId,
            category: 'Penilaian Program',
            secondary: e.centerName || 'Pusat IAB',
            year: String(e.year || '').trim(),
            score: Number(e.score),
          })
        );
      } else if (activeSection === 'pemikir') {
        (rec.thinkTankEntries || []).forEach((t) =>
          list.push({
            id: t.id,
            staffId: rec.staffId,
            departmentId: rec.departmentId,
            category: t.level || 'Lain-lain',
            secondary: t.role || 'Ahli',
            year: String(t.year || '').trim(),
            status: t.activeStatus || 'Aktif',
          })
        );
      }
    });
    return list;
  }, [scopedRecords, activeSection]);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    normalized.forEach((e) => {
      if (e.year) yrs.add(e.year);
    });
    return Array.from(yrs).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
  }, [normalized]);

  const availableCategories = useMemo(() => {
    const cats = new Set<string>();
    normalized.forEach((e) => {
      if (e.category) cats.add(e.category);
    });
    return Array.from(cats);
  }, [normalized]);

  const consultationLevelChoices = useMemo(() => {
    const base = sysSettings?.consultationLevelCategories?.length
      ? sysSettings.consultationLevelCategories
      : [...FUNCTION_LEVEL_OPTIONS];
    const set = new Set<string>(base);
    normalized.forEach((e) => {
      if (e.level) set.add(e.level);
    });
    return Array.from(set);
  }, [sysSettings?.consultationLevelCategories, normalized]);

  const filtered = useMemo(
    () =>
      normalized.filter((e) => {
        if (yearFilter !== 'ALL' && e.year !== yearFilter) return false;
        if (subFilter !== 'ALL' && e.category !== subFilter) return false;
        if (activeSection === 'konsultasi' && levelFilter !== 'ALL' && (e.level || '') !== levelFilter) {
          return false;
        }
        if (activeSection === 'pemikir' && statusFilter !== 'ALL' && e.status !== statusFilter) {
          return false;
        }
        return true;
      }),
    [normalized, yearFilter, subFilter, levelFilter, statusFilter, activeSection]
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const staffSet = new Set(filtered.map((e) => e.staffId));
    const currentYearCount = filtered.filter((e) => e.year === currentYear).length;

    const catMap = new Map<string, number>();
    const secMap = new Map<string, number>();
    const yrMap = new Map<string, typeof filtered>();

    filtered.forEach((e) => {
      catMap.set(e.category, (catMap.get(e.category) || 0) + 1);
      secMap.set(e.secondary, (secMap.get(e.secondary) || 0) + 1);
      const yr = e.year || 'Lain-lain';
      const arr = yrMap.get(yr) || [];
      arr.push(e);
      yrMap.set(yr, arr);
    });

    const byCategory = Array.from(catMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([label, count], idx) => ({
        key: label,
        label,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const bySecondary = Array.from(secMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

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
        extraCount:
          activeSection === 'latihan'
            ? list.filter((e) => e.category === 'Latihan / Modul').length
            : activeSection === 'pentaksiran'
            ? list.filter((e) => e.category === 'Penyeliaan NPQEL').length
            : activeSection === 'pemikir'
            ? list.filter((e) => e.status === 'Aktif').length
            : list.length,
        total: list.length,
      }));

    const staffGroups = new Map<string, typeof filtered>();
    filtered.forEach((e) => {
      const arr = staffGroups.get(e.staffId) || [];
      arr.push(e);
      staffGroups.set(e.staffId, arr);
    });

    const byStaff = Array.from(staffGroups.entries())
      .map(([staffId, list]) => {
        const prof = profileMap.get(staffId);
        const latestYr = list.reduce(
          (m, x) => Math.max(m, parseInt(x.year || '0', 10) || 0),
          0
        );
        const evalScores = list
          .filter((e) => typeof e.score === 'number' && Number.isFinite(e.score))
          .map((e) => e.score as number);
        const avgScore =
          evalScores.length > 0
            ? Math.round((evalScores.reduce((a, b) => a + b, 0) / evalScores.length) * 10) / 10
            : null;

        let detailCol = byCategory[0]?.label || '-';
        if (activeSection === 'latihan') {
          const tCnt = list.filter((e) => e.category === 'Latihan / Modul').length;
          const pCnt = list.filter((e) => e.category === 'Pengurusan Program').length;
          detailCol = `Modul: ${tCnt} · Prog: ${pCnt}`;
        } else if (activeSection === 'pentaksiran') {
          const nCnt = list.filter((e) => e.category === 'Penyeliaan NPQEL').length;
          const eCnt = list.filter((e) => e.category === 'Penilaian Program').length;
          detailCol = `NPQEL: ${nCnt} · Nilai: ${eCnt}${avgScore !== null ? ` (${avgScore}%)` : ''}`;
        } else if (activeSection === 'pemikir') {
          const actCnt = list.filter((e) => e.status === 'Aktif').length;
          detailCol = `Aktif: ${actCnt} · Tamat: ${list.length - actCnt}`;
        } else {
          const counts = new Map<string, number>();
          list.forEach((e) => counts.set(e.category, (counts.get(e.category) || 0) + 1));
          detailCol = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '-';
        }

        return {
          staffId,
          staffName: prof?.fullName || staffId,
          departmentName: prof?.departmentName || deptNameMap.get(list[0]?.departmentId || '') || '-',
          detailCol,
          latestYear: latestYr > 0 ? String(latestYr) : '-',
          total: list.length,
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      total,
      staffCount: staffSet.size,
      currentYearCount,
      byCategory,
      bySecondary,
      byYearChart,
      byYearTable,
      byStaff,
    };
  }, [filtered, activeSection, currentYear, profileMap, deptNameMap]);

  // Section-specific KPI cards & labels
  const kpiCards = useMemo(() => {
    if (activeSection === 'latihan') {
      const modCount = filtered.filter((e) => e.category === 'Latihan / Modul').length;
      const progCount = filtered.filter((e) => e.category === 'Pengurusan Program').length;
      return [
        {
          label: 'Jumlah Rekod Fungsi 1',
          value: stats.total,
          sublabel: `${stats.currentYearCount} rekod pada tahun ${currentYear}`,
        },
        {
          label: 'Bilangan Pegawai Terlibat',
          value: stats.staffCount,
          sublabel: 'Pegawai melaksanakan latihan/program',
        },
        {
          label: 'Pengendalian Modul Latihan',
          value: modCount,
          sublabel: `${stats.total > 0 ? Math.round((modCount / stats.total) * 100) : 0}% daripada rekod Fungsi 1`,
        },
        {
          label: 'Pengurusan Program',
          value: progCount,
          sublabel: `${stats.total > 0 ? Math.round((progCount / stats.total) * 100) : 0}% daripada rekod Fungsi 1`,
        },
      ];
    }
    if (activeSection === 'konsultasi') {
      const topCat = stats.byCategory[0];
      return [
        {
          label: 'Jumlah Rekod Konsultasi',
          value: stats.total,
          sublabel: `${stats.currentYearCount} rekod pada tahun ${currentYear}`,
        },
        {
          label: 'Bilangan Pegawai Terlibat',
          value: stats.staffCount,
          sublabel: 'Pegawai memberi khidmat konsultasi',
        },
        {
          label: 'Jenis Khidmat Tertinggi',
          value: topCat ? topCat.label : '-',
          sublabel: topCat ? `${topCat.count} rekod (${topCat.pct}%)` : 'Tiada data',
          compactValue: true,
        },
        {
          label: 'Peranan Utama',
          value: stats.bySecondary[0]?.label || '-',
          sublabel: stats.bySecondary[0] ? `${stats.bySecondary[0].count} rekod` : 'Tiada data',
          compactValue: true,
        },
      ];
    }
    if (activeSection === 'pentaksiran') {
      const npqelCount = filtered.filter((e) => e.category === 'Penyeliaan NPQEL').length;
      const evalList = filtered.filter((e) => e.category === 'Penilaian Program');
      const scores = evalList
        .filter((e) => typeof e.score === 'number' && Number.isFinite(e.score))
        .map((e) => e.score as number);
      const avgScore =
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
          : 0;
      const excellentCount = scores.filter((s) => s >= 90).length;
      return [
        {
          label: 'Jumlah Rekod Pentaksiran',
          value: stats.total,
          sublabel: `${stats.currentYearCount} rekod pada tahun ${currentYear}`,
        },
        {
          label: 'Bilangan Pegawai Terlibat',
          value: stats.staffCount,
          sublabel: 'Pegawai melaksanakan pentaksiran',
        },
        {
          label: 'Penyeliaan Peserta NPQEL',
          value: npqelCount,
          sublabel: `${evalList.length} rekod penilaian program`,
        },
        {
          label: 'Purata Skor Penilaian',
          value: scores.length > 0 ? `${avgScore}%` : '-',
          sublabel: `${excellentCount} program mencapai >=90% (Cemerlang)`,
        },
      ];
    }
    // pemikir
    const activeCount = filtered.filter((e) => e.status === 'Aktif').length;
    const highLevelCount = filtered.filter((e) =>
      /kebangsaan|antarabangsa|kpm/i.test(e.category)
    ).length;
    return [
      {
        label: 'Jumlah Keahlian Pasukan Pemikir',
        value: stats.total,
        sublabel: `${stats.currentYearCount} rekod pada tahun ${currentYear}`,
      },
      {
        label: 'Bilangan Pegawai Terlibat',
        value: stats.staffCount,
        sublabel: 'Pegawai menganggotai pasukan pemikir',
      },
      {
        label: 'Keahlian Berstatus Aktif',
        value: activeCount,
        sublabel: `${stats.total > 0 ? Math.round((activeCount / stats.total) * 100) : 0}% keahlian masih aktif`,
      },
      {
        label: 'Peringkat KPM / Keb. / Ant.',
        value: highLevelCount,
        sublabel: 'Penglibatan strategik peringkat tinggi',
      },
    ];
  }, [activeSection, filtered, stats, currentYear]);

  if (loading) return <AnalyticsLoadingCard />;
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
          yearFilter !== 'ALL' ||
          subFilter !== 'ALL' ||
          levelFilter !== 'ALL' ||
          statusFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setYearFilter('ALL');
          setSubFilter('ALL');
          setLevelFilter('ALL');
          setStatusFilter('ALL');
        }}
      >
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          aria-label="Tapis Tahun Analitik"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Tahun</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {availableCategories.length > 0 && (
          <select
            value={subFilter}
            onChange={(e) => setSubFilter(e.target.value)}
            aria-label="Tapis Kategori Analitik"
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[210px]"
          >
            <option value="ALL">
              {activeSection === 'pemikir'
                ? 'Semua Peringkat'
                : activeSection === 'konsultasi'
                ? 'Semua Jenis Khidmat'
                : 'Semua Bahagian'}
            </option>
            {availableCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        )}

        {activeSection === 'konsultasi' && (
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Tapis Peringkat Konsultasi"
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
          >
            <option value="ALL">Semua Peringkat</option>
            {consultationLevelChoices.map((lvl) => (
              <option key={lvl} value={lvl}>
                {lvl}
              </option>
            ))}
          </select>
        )}

        {activeSection === 'pemikir' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Tapis Status Keanggotaan"
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
          >
            <option value="ALL">Semua Status</option>
            <option value="Aktif">Aktif</option>
            <option value="Tamat">Tamat</option>
          </select>
        )}
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid cards={kpiCards} />

      <AnalyticsBreakdownSection
        title={
          activeSection === 'latihan'
            ? 'Pecahan Mengikut Bahagian Latihan & Pengurusan Program'
            : activeSection === 'konsultasi'
            ? 'Pecahan Mengikut Jenis Khidmat Konsultasi'
            : activeSection === 'pentaksiran'
            ? 'Pecahan Mengikut Kategori Pentaksiran'
            : 'Pecahan Mengikut Peringkat Jawatankuasa Pemikir'
        }
        totalLabel={`Jumlah: ${stats.total}`}
        items={stats.byCategory}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title={
            activeSection === 'pentaksiran'
              ? 'Agihan Mengikut Pusat / Kelas NPQEL'
              : 'Agihan Mengikut Peranan Pegawai'
          }
          data={stats.bySecondary}
          orientation="horizontal"
          valueSuffix="rekod"
        />
        <AnalyticsBarChartCard
          title="Trend Rekod Mengikut Tahun"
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
              key: 'detail',
              label:
                activeSection === 'konsultasi'
                  ? 'Jenis Dominan'
                  : 'Pecahan Rekod',
              render: (r) => <span className="text-slate-700 font-mono-tabular">{r.detailCol}</span>,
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
              key: 'extra',
              label:
                activeSection === 'latihan'
                  ? 'Modul'
                  : activeSection === 'pentaksiran'
                  ? 'NPQEL'
                  : activeSection === 'pemikir'
                  ? 'Aktif'
                  : 'Rekod',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.extraCount}</span>,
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
 * FUNGSI 3 & 4 ANALYTICS (PENYELIDIKAN & PENERBITAN)
 * ========================================================================== */
export const ResearchPublicationAnalyticsView: React.FC<{
  mode: 'penyelidikan' | 'penerbitan';
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings?: SystemSetting | null;
  onSelectStaff: (staffId: string) => void;
}> = ({ mode, userAccount, profiles, organizations, departments, sysSettings, onSelectStaff }) => {
  const [records, setRecords] = useState<Publication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [achFilter, setAchFilter] = useState<'ALL' | 'WITH_ACH'>('ALL');

  const currentYear = String(new Date().getFullYear());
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
    const base =
      mode === 'penyelidikan'
        ? sysSettings?.researchLevelCategories?.length
          ? sysSettings.researchLevelCategories
          : [...FUNCTION_LEVEL_OPTIONS]
        : sysSettings?.writingLevelCategories?.length
        ? sysSettings.writingLevelCategories
        : [...FUNCTION_LEVEL_OPTIONS];
    return base;
  }, [mode, sysSettings?.researchLevelCategories, sysSettings?.writingLevelCategories]);

  useEffect(() => {
    setYearFilter('ALL');
    setTypeFilter('ALL');
    setLevelFilter('ALL');
    setAchFilter('ALL');
  }, [mode]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    getAllPublicationsForScope(userAccount)
      .then((res) => {
        if (active) setRecords(res);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Gagal memuatkan analitik rekod.'));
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

  const modeScopedRecords = useMemo(() => {
    const allowedSet = new Set<string>(allowedTypes);
    return records.filter(
      (p) => allowedSet.has(p.type) && matches(p.staffId, p.centerId, p.departmentId)
    );
  }, [records, allowedTypes, matches]);

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    modeScopedRecords.forEach((p) => {
      if (p.year?.trim()) yrs.add(p.year.trim());
    });
    return Array.from(yrs).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
  }, [modeScopedRecords]);

  const availableLevels = useMemo(() => {
    const set = new Set<string>(allowedLevels);
    modeScopedRecords.forEach((p) => {
      if (p.level?.trim()) set.add(p.level.trim());
    });
    return Array.from(set);
  }, [allowedLevels, modeScopedRecords]);

  const filtered = useMemo(
    () =>
      modeScopedRecords.filter((p) => {
        if (yearFilter !== 'ALL' && String(p.year || '').trim() !== yearFilter) return false;
        if (typeFilter !== 'ALL' && p.type !== typeFilter) return false;
        if (levelFilter !== 'ALL' && String(p.level || '').trim() !== levelFilter) return false;
        if (achFilter === 'WITH_ACH' && !hasValidAchievement(p.achievement)) return false;
        return true;
      }),
    [modeScopedRecords, yearFilter, typeFilter, levelFilter, achFilter]
  );

  const stats = useMemo(() => {
    const total = filtered.length;
    const staffSet = new Set(filtered.map((p) => p.staffId));
    const currentYearCount = filtered.filter((p) => String(p.year || '').trim() === currentYear).length;
    const withAchCount = filtered.filter((p) => hasValidAchievement(p.achievement)).length;

    const byType = allowedTypes.map((t, idx) => {
      const cnt = filtered.filter((p) => p.type === t).length;
      return {
        key: t,
        label: t,
        count: cnt,
        pct: total > 0 ? Math.round((cnt / total) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      };
    });

    const venueMap = new Map<string, number>();
    filtered.forEach((p) => {
      const v = p.publisherOrVenue?.trim() || 'Tidak Dinyatakan';
      venueMap.set(v, (venueMap.get(v) || 0) + 1);
    });
    const byVenue = Array.from(venueMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const yrMap = new Map<string, Publication[]>();
    filtered.forEach((p) => {
      const yr = String(p.year || '').trim() || 'Lain-lain';
      const arr = yrMap.get(yr) || [];
      arr.push(p);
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
        staffCount: new Set(list.map((p) => p.staffId)).size,
        withAch: list.filter((p) => hasValidAchievement(p.achievement)).length,
        total: list.length,
      }));

    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));
    const staffGroups = new Map<string, Publication[]>();
    filtered.forEach((p) => {
      const arr = staffGroups.get(p.staffId) || [];
      arr.push(p);
      staffGroups.set(p.staffId, arr);
    });

    const byStaff = Array.from(staffGroups.entries())
      .map(([staffId, list]) => {
        const prof = profileMap.get(staffId);
        const typeCounts = new Map<string, number>();
        list.forEach((p) => typeCounts.set(p.type, (typeCounts.get(p.type) || 0) + 1));
        const dominantType =
          Array.from(typeCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '-';
        const achCount = list.filter((p) => hasValidAchievement(p.achievement)).length;
        const latestYr = list.reduce(
          (m, x) => Math.max(m, parseInt(x.year || '0', 10) || 0),
          0
        );
        return {
          staffId,
          staffName: prof?.fullName || staffId,
          departmentName: prof?.departmentName || deptNameMap.get(list[0]?.departmentId || '') || '-',
          dominantType,
          achCount,
          latestYear: latestYr > 0 ? String(latestYr) : '-',
          total: list.length,
        };
      })
      .sort((a, b) => b.total - a.total);

    const topType = [...byType].sort((a, b) => b.count - a.count)[0];

    return {
      total,
      staffCount: staffSet.size,
      currentYearCount,
      withAchCount,
      topType,
      byType,
      byVenue,
      byYearChart,
      byYearTable,
      byStaff,
    };
  }, [filtered, allowedTypes, currentYear, profileMap, departments]);

  if (loading) {
    return (
      <AnalyticsLoadingCard
        message={
          mode === 'penyelidikan'
            ? 'Memuatkan analitik penyelidikan...'
            : 'Memuatkan analitik penerbitan...'
        }
      />
    );
  }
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
          yearFilter !== 'ALL' ||
          typeFilter !== 'ALL' ||
          levelFilter !== 'ALL' ||
          achFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setYearFilter('ALL');
          setTypeFilter('ALL');
          setLevelFilter('ALL');
          setAchFilter('ALL');
        }}
      >
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          aria-label="Tapis Tahun Analitik"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Tahun</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {allowedTypes.length > 1 && (
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Tapis Kategori Analitik"
            className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
          >
            <option value="ALL">Semua Kategori</option>
            {allowedTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}

        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          aria-label="Tapis Peringkat Analitik"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Peringkat</option>
          {availableLevels.map((lvl) => (
            <option key={lvl} value={lvl}>
              {lvl}
            </option>
          ))}
        </select>

        <select
          value={achFilter}
          onChange={(e) => setAchFilter(e.target.value as 'ALL' | 'WITH_ACH')}
          aria-label="Tapis Pencapaian Analitik"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Status Pencapaian</option>
          <option value="WITH_ACH">Ada Pencapaian / Anugerah</option>
        </select>
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid
        cards={[
          {
            label: mode === 'penyelidikan' ? 'Jumlah Penyelidikan' : 'Jumlah Penerbitan',
            value: stats.total,
            sublabel: `${stats.currentYearCount} rekod pada tahun ${currentYear}`,
          },
          {
            label: mode === 'penyelidikan' ? 'Pegawai Penyelidik' : 'Pegawai Menerbit',
            value: stats.staffCount,
            sublabel: 'Pegawai mempunyai >= 1 rekod',
          },
          {
            label: 'Rekod Berpencapaian',
            value: stats.withAchCount,
            sublabel: `${stats.total > 0 ? Math.round((stats.withAchCount / stats.total) * 100) : 0}% menerima pengiktirafan`,
          },
          {
            label: mode === 'penyelidikan' ? 'Penganjur / Geran Utama' : 'Kategori Dominan',
            value:
              mode === 'penyelidikan'
                ? stats.byVenue[0]?.label || '-'
                : stats.topType?.label || '-',
            sublabel:
              mode === 'penyelidikan'
                ? stats.byVenue[0]
                  ? `${stats.byVenue[0].count} kajian`
                  : 'Tiada data'
                : stats.topType
                ? `${stats.topType.count} rekod (${stats.topType.pct}%)`
                : 'Tiada data',
            compactValue: true,
          },
        ]}
      />

      {allowedTypes.length > 1 && (
        <AnalyticsBreakdownSection
          title="Pecahan Mengikut Kategori Penerbitan"
          totalLabel={`Jumlah: ${stats.total}`}
          items={stats.byType}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title={
            mode === 'penyelidikan'
              ? 'Top 6 Penganjur / Geran Penyelidikan'
              : 'Agihan Mengikut Kategori Penerbitan'
          }
          data={mode === 'penyelidikan' ? stats.byVenue : stats.byType}
          orientation="horizontal"
          valueSuffix="rekod"
        />
        <AnalyticsBarChartCard
          title="Trend Mengikut Tahun"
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
              key: 'dom',
              label: mode === 'penyelidikan' ? 'Berpencapaian' : 'Kategori Dominan',
              render: (r) =>
                mode === 'penyelidikan' ? (
                  <span className="font-mono-tabular text-slate-700">{r.achCount} rekod</span>
                ) : (
                  <span className="text-slate-700">{r.dominantType}</span>
                ),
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
              key: 'ach',
              label: 'Pencapaian',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.withAch}</span>,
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
