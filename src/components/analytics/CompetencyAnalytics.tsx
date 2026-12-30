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
  COMPETENCY_LEVELS,
  DEFAULT_APPLICATION_SKILL_CATEGORIES,
  DIGITAL_EXPERTISE_TAXONOMY,
  IAB_CERT_DEFINITIONS,
  IAB_MODULE_CONTRIBUTIONS,
} from '../../lib/constants';
import {
  subscribeScopedCompetencies,
  subscribeScopedDigitalExpertise,
  subscribeScopedIabCompetencies,
} from '../../services/firestoreService';
import type {
  CompetencyItem,
  CompetencyRecord,
  Department,
  DigitalExpertiseEntry,
  DigitalExpertiseRecord,
  IabCompetencyRecord,
  OrganizationCenter,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../../types/iab';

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
 * 5. KOMPETENSI IAB ANALYTICS
 * ========================================================================== */
export const IabCompetencyAnalyticsView: React.FC<{
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  onSelectStaff: (staffId: string) => void;
}> = ({ userAccount, profiles, organizations, departments, onSelectStaff }) => {
  const [records, setRecords] = useState<IabCompetencyRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [certFilter, setCertFilter] = useState('ALL');
  const [moduleStatusFilter, setModuleStatusFilter] = useState<'ALL' | 'Aktif' | 'Tidak Aktif'>('ALL');
  const [yearFilter, setYearFilter] = useState('ALL');

  useEffect(() => {
    setLoading(true);
    const unsub = subscribeScopedIabCompetencies(userAccount, (list) => {
      setRecords(list);
      setLoading(false);
    });
    return () => unsub();
  }, [userAccount]);

  const { profileMap, matches } = useMemo(
    () => buildScopeFilterCheck(userAccount, profiles, centerFilter, deptFilter),
    [userAccount, profiles, centerFilter, deptFilter]
  );

  const availableYears = useMemo(() => {
    const yrs = new Set<string>();
    records.forEach((rec) => {
      (rec.certifications || []).forEach((c) => {
        if (c.status === 'Ada' && c.passYear?.trim()) yrs.add(c.passYear.trim());
      });
      (rec.modules || []).forEach((m) => {
        if (m.year?.trim()) yrs.add(m.year.trim());
      });
    });
    return Array.from(yrs).sort((a, b) => (parseInt(b, 10) || 0) - (parseInt(a, 10) || 0));
  }, [records]);

  const scopedRecords = useMemo(
    () =>
      records.filter((r) => matches(r.staffId, r.centerId, r.departmentId)),
    [records, matches]
  );

  const stats = useMemo(() => {
    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));

    let totalAdaCerts = 0;
    let totalModules = 0;
    let activeModules = 0;
    const activeStaffSet = new Set<string>();

    const certCounts = new Map<string, number>();
    IAB_CERT_DEFINITIONS.forEach((def) => certCounts.set(def.key, 0));

    const roleCounts = new Map<string, { total: number; active: number; staff: Set<string> }>();
    IAB_MODULE_CONTRIBUTIONS.forEach((r) =>
      roleCounts.set(r, { total: 0, active: 0, staff: new Set() })
    );

    const byStaff: Array<{
      staffId: string;
      staffName: string;
      departmentName: string;
      certCount: number;
      moduleCount: number;
      activeModuleCount: number;
      total: number;
    }> = [];

    scopedRecords.forEach((rec) => {
      const certs = (rec.certifications || []).filter((c) => {
        if (c.status !== 'Ada') return false;
        if (certFilter !== 'ALL' && c.key !== certFilter) return false;
        if (yearFilter !== 'ALL' && String(c.passYear || '').trim() !== yearFilter) return false;
        return true;
      });

      const mods = (rec.modules || []).filter((m) => {
        if (moduleStatusFilter !== 'ALL' && m.activeStatus !== moduleStatusFilter) return false;
        if (yearFilter !== 'ALL' && String(m.year || '').trim() !== yearFilter) return false;
        return true;
      });

      if (certs.length === 0 && mods.length === 0) return;

      activeStaffSet.add(rec.staffId);
      totalAdaCerts += certs.length;
      totalModules += mods.length;
      const recActiveMods = mods.filter((m) => m.activeStatus === 'Aktif').length;
      activeModules += recActiveMods;

      certs.forEach((c) => {
        certCounts.set(c.key, (certCounts.get(c.key) || 0) + 1);
      });

      mods.forEach((m) => {
        const key = m.contribution || 'Ahli';
        const cur = roleCounts.get(key) || { total: 0, active: 0, staff: new Set<string>() };
        cur.total += 1;
        if (m.activeStatus === 'Aktif') cur.active += 1;
        cur.staff.add(rec.staffId);
        roleCounts.set(key, cur);
      });

      const prof = profileMap.get(rec.staffId);
      byStaff.push({
        staffId: rec.staffId,
        staffName: prof?.fullName || rec.staffId,
        departmentName: prof?.departmentName || deptNameMap.get(rec.departmentId || '') || '-',
        certCount: certs.length,
        moduleCount: mods.length,
        activeModuleCount: recActiveMods,
        total: certs.length + mods.length,
      });
    });

    byStaff.sort((a, b) => b.total - a.total || b.certCount - a.certCount);

    const byCert = IAB_CERT_DEFINITIONS.map((def, idx) => {
      const count = certCounts.get(def.key) || 0;
      return {
        key: def.key,
        label: def.label,
        shortLabel: def.label.replace('Certified ', 'Cert. ').replace('IAB ', ''),
        count,
        pct: totalAdaCerts > 0 ? Math.round((count / totalAdaCerts) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      };
    });

    const byRoleChart = Array.from(roleCounts.entries()).map(([role, info], idx) => ({
      label: role,
      shortLabel: role.includes('KPR') ? 'KPR' : role.includes('PRU') ? 'PRU' : role,
      count: info.total,
      active: info.active,
      staffCount: info.staff.size,
      color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
    }));

    return {
      staffCount: activeStaffSet.size,
      totalAdaCerts,
      totalModules,
      activeModules,
      byCert,
      byRoleChart,
      byStaff,
    };
  }, [scopedRecords, certFilter, moduleStatusFilter, yearFilter, profileMap, departments]);

  if (loading) return <AnalyticsLoadingCard message="Memuatkan analitik Kompetensi IAB..." />;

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
          certFilter !== 'ALL' ||
          moduleStatusFilter !== 'ALL' ||
          yearFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setCertFilter('ALL');
          setModuleStatusFilter('ALL');
          setYearFilter('ALL');
        }}
      >
        <select
          value={certFilter}
          onChange={(e) => setCertFilter(e.target.value)}
          aria-label="Tapis Pensijilan IAB"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[200px]"
        >
          <option value="ALL">Semua Pensijilan IAB</option>
          {IAB_CERT_DEFINITIONS.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>

        <select
          value={moduleStatusFilter}
          onChange={(e) =>
            setModuleStatusFilter(e.target.value as 'ALL' | 'Aktif' | 'Tidak Aktif')
          }
          aria-label="Tapis Status Modul"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Status Modul</option>
          <option value="Aktif">Modul Aktif</option>
          <option value="Tidak Aktif">Modul Tidak Aktif</option>
        </select>

        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          aria-label="Tapis Tahun Kompetensi IAB"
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
            label: 'Pegawai Ada Kompetensi IAB',
            value: stats.staffCount,
            sublabel: 'Memiliki pensijilan atau sumbangan modul',
          },
          {
            label: 'Jumlah Pensijilan Lulus (Ada)',
            value: stats.totalAdaCerts,
            sublabel: 'Keseluruhan pensijilan IAB berstatus Ada',
          },
          {
            label: 'Sumbangan Modul IAB',
            value: stats.totalModules,
            sublabel: 'Jumlah penglibatan penggubalan modul',
          },
          {
            label: 'Modul Berstatus Aktif',
            value: stats.activeModules,
            sublabel: `${stats.totalModules > 0 ? Math.round((stats.activeModules / stats.totalModules) * 100) : 0}% daripada jumlah modul`,
          },
        ]}
      />

      <AnalyticsBreakdownSection
        title="Pecahan Pensijilan Profesional IAB (Berstatus Ada)"
        totalLabel={`Jumlah: ${stats.totalAdaCerts}`}
        items={stats.byCert}
        unitLabel="daripada jumlah pensijilan"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title="Agihan Pensijilan IAB (Berstatus Ada)"
          data={stats.byCert}
          orientation="horizontal"
          valueSuffix="pensijilan"
        />
        <AnalyticsBarChartCard
          title="Agihan Sumbangan Modul Mengikut Peranan"
          data={stats.byRoleChart}
          orientation="vertical"
          valueSuffix="modul"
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
              key: 'certs',
              label: 'Pensijilan',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-700">{r.certCount}</span>,
            },
            {
              key: 'mods',
              label: 'Modul (Aktif)',
              align: 'right',
              render: (r) => (
                <span className="font-mono-tabular text-slate-700">
                  {r.moduleCount} ({r.activeModuleCount})
                </span>
              ),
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
          title="Rumusan Peranan Modul"
          countLabel={`${stats.byRoleChart.length} peranan`}
          emptyLabel="Tiada sumbangan modul."
          rows={stats.byRoleChart}
          rowKey={(r) => r.label}
          columns={[
            {
              key: 'role',
              label: 'Peranan',
              render: (r) => <span className="font-bold text-[#0B1F3B]">{r.shortLabel}</span>,
            },
            {
              key: 'staff',
              label: 'Pegawai',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.staffCount}</span>,
            },
            {
              key: 'active',
              label: 'Aktif',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.active}</span>,
            },
            {
              key: 'total',
              label: 'Modul',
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
 * 6. KOMPETENSI DIGITAL DAN AI ANALYTICS
 * ========================================================================== */
export const DigitalCompetencyAnalyticsView: React.FC<{
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings: SystemSetting | null;
  onSelectStaff: (staffId: string) => void;
}> = ({ userAccount, profiles, organizations, departments, sysSettings, onSelectStaff }) => {
  const [compRecords, setCompRecords] = useState<CompetencyRecord[]>([]);
  const [expRecords, setExpRecords] = useState<DigitalExpertiseRecord[]>([]);
  const [compLoaded, setCompLoaded] = useState(false);
  const [expLoaded, setExpLoaded] = useState(false);

  const [centerFilter, setCenterFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | 'kepakaran' | 'aplikasi' | 'pengetahuan'>('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');

  useEffect(() => {
    setCompLoaded(false);
    setExpLoaded(false);
    const unsub1 = subscribeScopedCompetencies(userAccount, (list) => {
      setCompRecords(list);
      setCompLoaded(true);
    });
    const unsub2 = subscribeScopedDigitalExpertise(userAccount, (list) => {
      setExpRecords(list);
      setExpLoaded(true);
    });
    return () => {
      unsub1();
      unsub2();
    };
  }, [userAccount]);

  const appSkillOptions = useMemo(
    () =>
      sysSettings?.applicationSkillCategories?.length
        ? sysSettings.applicationSkillCategories
        : DEFAULT_APPLICATION_SKILL_CATEGORIES,
    [sysSettings?.applicationSkillCategories]
  );

  const getEffectiveSkillType = (item: CompetencyItem): 'aplikasi' | 'pengetahuan' => {
    if (item.skillType === 'aplikasi' || item.skillType === 'pengetahuan') return item.skillType;
    return appSkillOptions.includes(item.categoryName) ? 'aplikasi' : 'pengetahuan';
  };

  const { profileMap, matches } = useMemo(
    () => buildScopeFilterCheck(userAccount, profiles, centerFilter, deptFilter),
    [userAccount, profiles, centerFilter, deptFilter]
  );

  const stats = useMemo(() => {
    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));

    const filteredExpEntries: Array<{
      staffId: string;
      departmentId: string;
      entry: DigitalExpertiseEntry;
    }> = [];
    if (sectionFilter === 'ALL' || sectionFilter === 'kepakaran') {
      if (levelFilter === 'ALL') {
        expRecords.forEach((rec) => {
          if (!matches(rec.staffId, rec.centerId, rec.departmentId)) return;
          (rec.entries || []).forEach((entry) => {
            filteredExpEntries.push({
              staffId: rec.staffId,
              departmentId: rec.departmentId,
              entry,
            });
          });
        });
      }
    }

    const filteredAppItems: Array<{ staffId: string; departmentId: string; item: CompetencyItem }> = [];
    const filteredKnowItems: Array<{ staffId: string; departmentId: string; item: CompetencyItem }> = [];

    compRecords.forEach((rec) => {
      if (!matches(rec.staffId, rec.centerId, rec.departmentId)) return;
      (rec.items || []).forEach((item) => {
        if (levelFilter !== 'ALL' && item.level !== levelFilter) return;
        const kind = getEffectiveSkillType(item);
        if (kind === 'aplikasi' && (sectionFilter === 'ALL' || sectionFilter === 'aplikasi')) {
          filteredAppItems.push({ staffId: rec.staffId, departmentId: rec.departmentId, item });
        } else if (kind === 'pengetahuan' && (sectionFilter === 'ALL' || sectionFilter === 'pengetahuan')) {
          filteredKnowItems.push({ staffId: rec.staffId, departmentId: rec.departmentId, item });
        }
      });
    });

    const staffSet = new Set<string>([
      ...filteredExpEntries.map((x) => x.staffId),
      ...filteredAppItems.map((x) => x.staffId),
      ...filteredKnowItems.map((x) => x.staffId),
    ]);

    const activeTaxonomy = sysSettings?.digitalExpertiseTaxonomy?.length
      ? sysSettings.digitalExpertiseTaxonomy
      : DIGITAL_EXPERTISE_TAXONOMY;
    const kelompokTotal = filteredExpEntries.length;
    const byKelompok = activeTaxonomy.map((cat, idx) => {
      const list = filteredExpEntries.filter(
        (x) => x.entry.categoryCode === cat.code || x.entry.categoryName === cat.name
      );
      return {
        key: cat.code,
        label: `${cat.code}: ${cat.name}`,
        shortLabel: cat.name,
        count: list.length,
        staffCount: new Set(list.map((x) => x.staffId)).size,
        pct: kelompokTotal > 0 ? Math.round((list.length / kelompokTotal) * 100) : 0,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      };
    });

    const domainOrSkillMap = new Map<string, number>();
    filteredExpEntries.forEach((x) => {
      const name = x.entry.domainName || 'Domain Lain';
      domainOrSkillMap.set(name, (domainOrSkillMap.get(name) || 0) + 1);
    });
    [...filteredAppItems, ...filteredKnowItems].forEach((x) => {
      const name = x.item.categoryName || 'Kemahiran Lain';
      domainOrSkillMap.set(name, (domainOrSkillMap.get(name) || 0) + 1);
    });

    const byTopDomainOrSkill = Array.from(domainOrSkillMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([label, count], idx) => ({
        label,
        count,
        color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
      }));

    const allSkillItems = [...filteredAppItems, ...filteredKnowItems];
    const chartLevels = Array.from(
      new Set([
        ...COMPETENCY_LEVELS,
        ...(sysSettings?.applicationCompetencyLevels || []),
        ...(sysSettings?.knowledgeCompetencyLevels || []),
        ...allSkillItems.map((x) => x.item.level).filter(Boolean),
      ])
    );
    const byLevel = chartLevels.map((lvl, idx) => ({
      label: lvl,
      count: allSkillItems.filter((x) => x.item.level === lvl).length,
      color: ANALYTICS_PALETTE[idx % ANALYTICS_PALETTE.length],
    }));

    const staffAccum = new Map<
      string,
      {
        staffId: string;
        departmentId: string;
        kepakaran: number;
        aplikasi: number;
        pengetahuan: number;
      }
    >();
    const touchStaff = (sid: string, did: string) => {
      const cur = staffAccum.get(sid) || {
        staffId: sid,
        departmentId: did,
        kepakaran: 0,
        aplikasi: 0,
        pengetahuan: 0,
      };
      staffAccum.set(sid, cur);
      return cur;
    };

    filteredExpEntries.forEach((x) => {
      touchStaff(x.staffId, x.departmentId).kepakaran += 1;
    });
    filteredAppItems.forEach((x) => {
      touchStaff(x.staffId, x.departmentId).aplikasi += 1;
    });
    filteredKnowItems.forEach((x) => {
      touchStaff(x.staffId, x.departmentId).pengetahuan += 1;
    });

    const byStaff = Array.from(staffAccum.values())
      .map((s) => {
        const prof = profileMap.get(s.staffId);
        return {
          staffId: s.staffId,
          staffName: prof?.fullName || s.staffId,
          departmentName: prof?.departmentName || deptNameMap.get(s.departmentId) || '-',
          kepakaran: s.kepakaran,
          skillsText: `Apl: ${s.aplikasi} · Peng: ${s.pengetahuan}`,
          total: s.kepakaran + s.aplikasi + s.pengetahuan,
        };
      })
      .sort((a, b) => b.total - a.total || b.kepakaran - a.kepakaran);

    return {
      staffCount: staffSet.size,
      kepakaranCount: filteredExpEntries.length,
      aplikasiCount: filteredAppItems.length,
      pengetahuanCount: filteredKnowItems.length,
      byKelompok,
      byTopDomainOrSkill,
      byLevel,
      byStaff,
    };
  }, [
    expRecords,
    compRecords,
    matches,
    sectionFilter,
    levelFilter,
    profileMap,
    departments,
    appSkillOptions,
    sysSettings?.applicationCompetencyLevels,
    sysSettings?.knowledgeCompetencyLevels,
    sysSettings?.digitalExpertiseTaxonomy,
  ]);

  if (!compLoaded || !expLoaded) {
    return <AnalyticsLoadingCard message="Memuatkan analitik Kompetensi Digital dan AI..." />;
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
          sectionFilter !== 'ALL' ||
          levelFilter !== 'ALL'
        }
        onResetFilters={() => {
          setCenterFilter('ALL');
          setDeptFilter('ALL');
          setSectionFilter('ALL');
          setLevelFilter('ALL');
        }}
      >
        <select
          value={sectionFilter}
          onChange={(e) =>
            setSectionFilter(
              e.target.value as 'ALL' | 'kepakaran' | 'aplikasi' | 'pengetahuan'
            )
          }
          aria-label="Tapis Bahagian Digital & AI"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Bahagian</option>
          <option value="kepakaran">Kepakaran Utama Digital &amp; AI</option>
          <option value="aplikasi">Kemahiran Aplikasi</option>
          <option value="pengetahuan">Kemahiran Pengetahuan</option>
        </select>

        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value)}
          aria-label="Tapis Tahap Penguasaan"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          <option value="ALL">Semua Tahap Kemahiran</option>
          {Array.from(
            new Set([
              ...COMPETENCY_LEVELS,
              ...(sysSettings?.applicationCompetencyLevels || []),
              ...(sysSettings?.knowledgeCompetencyLevels || []),
            ])
          ).map((lvl) => (
            <option key={lvl} value={lvl}>
              {lvl}
            </option>
          ))}
        </select>
      </AnalyticsFilterBar>

      <AnalyticsKpiGrid
        cards={[
          {
            label: 'Pegawai Ada Kompetensi Digital',
            value: stats.staffCount,
            sublabel: 'Pegawai dengan >= 1 rekod digital/AI',
          },
          {
            label: 'Kepakaran Utama Digital & AI',
            value: stats.kepakaranCount,
            sublabel: 'Entri kepakaran utama berdaftar',
          },
          {
            label: 'Kemahiran Aplikasi',
            value: stats.aplikasiCount,
            sublabel: 'Rekod kemahiran aplikasi digital',
          },
          {
            label: 'Kemahiran Pengetahuan',
            value: stats.pengetahuanCount,
            sublabel: 'Rekod kemahiran pengetahuan digital',
          },
        ]}
      />

      <AnalyticsBreakdownSection
        title="Pecahan Kepakaran Utama Digital dan AI Mengikut Kelompok"
        totalLabel={`Jumlah Kepakaran Utama: ${stats.kepakaranCount}`}
        items={stats.byKelompok}
        unitLabel="daripada kepakaran utama"
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <AnalyticsBarChartCard
          title="Top 8 Domain & Kemahiran Digital / AI"
          data={stats.byTopDomainOrSkill}
          orientation="horizontal"
          valueSuffix="rekod"
        />
        <AnalyticsBarChartCard
          title="Agihan Tahap Penguasaan Kemahiran Aplikasi & Pengetahuan"
          data={stats.byLevel}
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
              key: 'kepakaran',
              label: 'Kepakaran Utama',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-700">{r.kepakaran}</span>,
            },
            {
              key: 'skills',
              label: 'Aplikasi / Pengetahuan',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.skillsText}</span>,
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
          title="Rumusan Kelompok Digital & AI"
          countLabel={`${stats.byKelompok.length} kelompok`}
          emptyLabel="Tiada data kelompok."
          rows={stats.byKelompok}
          rowKey={(r) => r.key}
          columns={[
            {
              key: 'grp',
              label: 'Kelompok',
              render: (r) => <span className="font-bold text-[#0B1F3B]">{r.shortLabel}</span>,
            },
            {
              key: 'staff',
              label: 'Pegawai',
              align: 'right',
              render: (r) => <span className="font-mono-tabular text-slate-600">{r.staffCount}</span>,
            },
            {
              key: 'count',
              label: 'Entri',
              align: 'right',
              render: (r) => <span className="font-bold font-mono-tabular text-[#0B1F3B]">{r.count}</span>,
            },
          ]}
        />
      </div>
    </div>
  );
};
