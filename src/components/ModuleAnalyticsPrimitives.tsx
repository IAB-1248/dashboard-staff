import React from 'react';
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
import { BarChart3, Filter, Layers, List, Loader2 } from 'lucide-react';
import type { Department, OrganizationCenter, UserAccount } from '../types/iab';

export const ANALYTICS_PALETTE = [
  '#0B1F3B',
  '#1D4ED8',
  '#0F766E',
  '#B45309',
  '#7C3AED',
  '#C69738',
  '#0E7490',
  '#475569',
];

export interface AnalyticsKpiCardItem {
  label: string;
  value: string | number;
  sublabel: string;
  compactValue?: boolean;
}

export interface AnalyticsBreakdownItem {
  key: string;
  label: string;
  shortLabel?: string;
  count: number;
  pct: number;
  color: string;
}

export interface AnalyticsTableColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  render: (row: T) => React.ReactNode;
}

interface AnalyticsTabBarProps {
  activeTab: 'records' | 'analytics';
  onTabChange: (tab: 'records' | 'analytics') => void;
  recordsLabel: string;
  isSupervisor: boolean;
  rightSlot?: React.ReactNode;
}

export const AnalyticsTabBar: React.FC<AnalyticsTabBarProps> = ({
  activeTab,
  onTabChange,
  recordsLabel,
  isSupervisor,
  rightSlot,
}) => {
  if (!isSupervisor) return null;
  return (
    <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onTabChange('records')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
            activeTab === 'records'
              ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          <List className="w-4 h-4" />
          <span>{recordsLabel}</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('analytics')}
          className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
            activeTab === 'analytics'
              ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
          }`}
        >
          <BarChart3 className="w-4 h-4" />
          <span>Dashboard &amp; Analitik</span>
        </button>
      </div>
      {rightSlot}
    </div>
  );
};

interface AnalyticsFilterBarProps {
  userAccount: UserAccount | null | undefined;
  organizations: OrganizationCenter[];
  departments: Department[];
  centerFilter: string;
  onCenterFilterChange: (val: string) => void;
  deptFilter: string;
  onDeptFilterChange: (val: string) => void;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  children?: React.ReactNode;
}

export const AnalyticsFilterBar: React.FC<AnalyticsFilterBarProps> = ({
  userAccount,
  organizations,
  departments,
  centerFilter,
  onCenterFilterChange,
  deptFilter,
  onDeptFilterChange,
  hasActiveFilters,
  onResetFilters,
  children,
}) => {
  const activeOrgs = organizations.filter((o) => o.status === 'active');
  const scopedDepartments = departments.filter((d) => {
    if (d.status !== 'active') return false;
    if (userAccount?.isAdmin) return centerFilter === 'ALL' || d.centerId === centerFilter;
    if (userAccount?.role === 'L1' && userAccount.centerId) {
      return d.centerId === userAccount.centerId;
    }
    return false;
  });

  const canFilterCenter = Boolean(userAccount?.isAdmin && activeOrgs.length > 0);
  const canFilterDept = Boolean(
    (userAccount?.isAdmin || userAccount?.role === 'L1') && scopedDepartments.length > 0
  );

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0B1F3B] mr-1">
        <Filter className="w-4 h-4 text-[#C69738]" />
        <span>Penapis Analitik:</span>
      </div>

      {canFilterCenter && (
        <select
          value={centerFilter}
          onChange={(e) => {
            onCenterFilterChange(e.target.value);
            onDeptFilterChange('ALL');
          }}
          aria-label="Tapis Pusat Analitik"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[210px]"
        >
          <option value="ALL">Semua Pusat</option>
          {activeOrgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      )}

      {canFilterDept && (
        <select
          value={deptFilter}
          onChange={(e) => onDeptFilterChange(e.target.value)}
          aria-label="Tapis Jabatan Analitik"
          className="px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[220px]"
        >
          <option value="ALL">Semua Jabatan</option>
          {scopedDepartments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      )}

      {children}

      {hasActiveFilters && (
        <button
          type="button"
          onClick={onResetFilters}
          className="text-xs font-medium text-slate-600 hover:text-[#0B1F3B] underline underline-offset-2 whitespace-nowrap"
        >
          Set Semula
        </button>
      )}
    </div>
  );
};

export const AnalyticsKpiGrid: React.FC<{ cards: AnalyticsKpiCardItem[] }> = ({ cards }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    {cards.map((card) => (
      <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-5">
        <p className="text-xs font-medium text-slate-500">{card.label}</p>
        <p
          className={`mt-2 font-bold text-[#0B1F3B] ${
            card.compactValue ? 'text-base truncate' : 'text-2xl font-mono-tabular'
          }`}
          title={String(card.value)}
        >
          {card.value}
        </p>
        <p className="mt-1 text-[11px] text-slate-500 font-mono-tabular">{card.sublabel}</p>
      </div>
    ))}
  </div>
);

export const AnalyticsBreakdownSection: React.FC<{
  title: string;
  totalLabel?: string;
  items: AnalyticsBreakdownItem[];
  unitLabel?: string;
}> = ({ title, totalLabel, items, unitLabel = 'daripada jumlah rekod' }) => (
  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <Layers className="w-4 h-4 text-[#0B1F3B]" />
        <h2 className="text-sm font-bold text-[#0B1F3B]">{title}</h2>
      </div>
      {totalLabel && (
        <span className="text-xs text-slate-500 font-mono-tabular">{totalLabel}</span>
      )}
    </div>

    {items.length === 0 ? (
      <p className="text-xs text-slate-500 py-4 text-center">Tiada data pecahan.</p>
    ) : (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {items.map((item) => (
          <div
            key={item.key}
            className="p-4 rounded-lg border border-slate-200 bg-slate-50/70 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-bold text-[#0B1F3B]">{item.label}</p>
              <span className="text-sm font-bold text-[#0B1F3B] font-mono-tabular shrink-0">
                {item.count}
              </span>
            </div>
            <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${Math.min(100, Math.max(0, item.pct))}%`, backgroundColor: item.color }}
              />
            </div>
            <p className="text-[11px] text-slate-500 font-mono-tabular">
              {item.pct}% {unitLabel}
            </p>
          </div>
        ))}
      </div>
    )}
  </div>
);

interface AnalyticsBarChartCardProps {
  title: string;
  data: Array<{ label: string; shortLabel?: string; count: number; color: string }>;
  orientation?: 'horizontal' | 'vertical';
  valueSuffix?: string;
}

export const AnalyticsBarChartCard: React.FC<AnalyticsBarChartCardProps> = ({
  title,
  data,
  orientation = 'vertical',
  valueSuffix = 'rekod',
}) => {
  const hasData = data.some((d) => d.count > 0);
  const chartData = data.map((d) => ({
    ...d,
    displayLabel:
      d.shortLabel ||
      (d.label.length > 22 ? `${d.label.slice(0, 20)}...` : d.label),
  }));

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <h3 className="text-sm font-bold text-[#0B1F3B]">{title}</h3>
      {!hasData ? (
        <p className="text-xs text-slate-500 py-12 text-center">
          Tiada data untuk dipaparkan.
        </p>
      ) : orientation === 'horizontal' ? (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 5, right: 20, left: 10, bottom: 5 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
              <YAxis
                dataKey="displayLabel"
                type="category"
                width={140}
                tick={{ fontSize: 11, fill: '#0B1F3B' }}
              />
              <Tooltip
                formatter={(value: unknown) => [`${String(value)} ${valueSuffix}`, 'Bilangan']}
                labelFormatter={(_label, payload) => {
                  const first = Array.isArray(payload) ? payload[0] : null;
                  return first?.payload?.label || String(_label);
                }}
              />
              <Bar dataKey="count" radius={[0, 4, 4, 0]}>
                {chartData.map((entry) => (
                  <Cell key={entry.label} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              margin={{ top: 5, right: 20, left: 0, bottom: 20 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis
                dataKey="displayLabel"
                tick={{ fontSize: 11, fill: '#0B1F3B' }}
                interval={0}
                angle={-15}
                textAnchor="end"
                height={52}
              />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip
                formatter={(value: unknown) => [`${String(value)} ${valueSuffix}`, 'Bilangan']}
                labelFormatter={(_label, payload) => {
                  const first = Array.isArray(payload) ? payload[0] : null;
                  return first?.payload?.label || String(_label);
                }}
              />
              <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                {chartData.map((entry) => (
                  <Cell key={entry.label} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

export function AnalyticsSummaryTableCard<T>({
  title,
  countLabel,
  emptyLabel,
  rows,
  rowKey,
  columns,
  className = '',
}: {
  title: string;
  countLabel: string;
  emptyLabel: string;
  rows: T[];
  rowKey: (row: T, idx: number) => string;
  columns: AnalyticsTableColumn<T>[];
  className?: string;
}) {
  return (
    <div className={`bg-white border border-slate-200 rounded-xl overflow-hidden ${className}`}>
      <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
        <h3 className="text-sm font-bold text-[#0B1F3B]">{title}</h3>
        <span className="text-xs text-slate-500 font-mono-tabular">{countLabel}</span>
      </div>
      {rows.length === 0 ? (
        <p className="p-8 text-center text-xs text-slate-500">{emptyLabel}</p>
      ) : (
        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-slate-50 z-10">
              <tr className="text-slate-600 border-b border-slate-200">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    className={`px-4 py-2.5 font-semibold ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rows.map((row, idx) => (
                <tr key={rowKey(row, idx)} className="hover:bg-slate-50/70">
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-2.5 ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export const AnalyticsLoadingCard: React.FC<{ message?: string }> = ({
  message = 'Memuatkan data Dashboard & Analitik...',
}) => (
  <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
    <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
    <p className="text-xs text-slate-500">{message}</p>
  </div>
);
