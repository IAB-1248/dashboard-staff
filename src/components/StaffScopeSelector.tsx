import React, { useMemo, useState } from 'react';
import { Building2, Search, Users } from 'lucide-react';
import type {
  Department,
  OrganizationCenter,
  StaffProfile,
  UserAccount,
} from '../types/iab';
import {
  formatStaffFilterLabel,
  getStaffFilterSearchText,
  userAccountToStaffDisplayPerson,
} from '../lib/staffDisplay';

export function filterScopedProfilesForViewer(
  profiles: StaffProfile[],
  userAccount: UserAccount | null | undefined
): StaffProfile[] {
  if (!userAccount) return [];
  if (userAccount.isAdmin) return profiles;
  if (userAccount.role === 'L1') {
    return profiles.filter(
      (p) =>
        (Boolean(userAccount.centerId) && p.centerId === userAccount.centerId) ||
        (Boolean(userAccount.staffId) && p.staffId === userAccount.staffId)
    );
  }
  if (userAccount.role === 'L2') {
    return profiles.filter(
      (p) =>
        (Boolean(userAccount.departmentId) && p.departmentId === userAccount.departmentId) ||
        (Boolean(userAccount.staffId) && p.staffId === userAccount.staffId)
    );
  }
  return profiles.filter((p) => Boolean(userAccount.staffId) && p.staffId === userAccount.staffId);
}

interface StaffScopeSelectorProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  selectedStaffId: string;
  onSelectStaffId: (staffId: string) => void;
}

export const StaffScopeSelector: React.FC<StaffScopeSelectorProps> = ({
  userAccount,
  profiles,
  organizations = [],
  departments = [],
  selectedStaffId,
  onSelectStaffId,
}) => {
  const [selectedDeptId, setSelectedDeptId] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const canSwitchStaff = Boolean(
    userAccount.isAdmin || userAccount.role === 'L1' || userAccount.role === 'L2'
  );

  const scopedProfiles = useMemo(
    () => filterScopedProfilesForViewer(profiles, userAccount),
    [profiles, userAccount]
  );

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

  const showDeptFilter =
    (userAccount.isAdmin || userAccount.role === 'L1') && scopedDepartments.length > 0;

  const effectiveDeptId =
    selectedDeptId === 'ALL' || scopedDepartments.some((d) => d.id === selectedDeptId)
      ? selectedDeptId
      : 'ALL';

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedProfiles.filter((p) => {
      if (effectiveDeptId !== 'ALL' && p.departmentId !== effectiveDeptId) return false;
      if (!q) return true;
      return getStaffFilterSearchText(p, organizations, departments).includes(q);
    });
  }, [scopedProfiles, effectiveDeptId, searchQuery, organizations, departments]);

  if (!canSwitchStaff) return null;

  const hasOwnInScoped = scopedProfiles.some((p) => p.staffId === userAccount.staffId);
  const selectedOutsideFiltered =
    selectedStaffId &&
    selectedStaffId !== userAccount.staffId &&
    !filteredProfiles.some((p) => p.staffId === selectedStaffId)
      ? scopedProfiles.find((p) => p.staffId === selectedStaffId)
      : null;

  const handleDeptChange = (nextDeptId: string) => {
    setSelectedDeptId(nextDeptId);
    if (nextDeptId === 'ALL') return;
    const matches = scopedProfiles.filter((p) => p.departmentId === nextDeptId);
    if (matches.length > 0 && !matches.some((p) => p.staffId === selectedStaffId)) {
      onSelectStaffId(matches[0].staffId);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showDeptFilter && (
        <div className="flex items-center gap-1.5">
          <Building2 className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <select
            value={effectiveDeptId}
            onChange={(e) => handleDeptChange(e.target.value)}
            aria-label="Tapis Jabatan"
            className="px-2.5 py-2 text-xs font-medium border border-slate-300 rounded-lg bg-white text-[#0B1F3B] max-w-[220px]"
          >
            <option value="ALL">
              {userAccount.role === 'L1' ? 'Semua Jabatan (Pusat)' : 'Semua Jabatan'}
            </option>
            {scopedDepartments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari pegawai..."
          aria-label="Cari pegawai"
          className="pl-8 pr-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white text-[#0B1F3B] w-36 sm:w-44"
        />
      </div>

      <div className="flex items-center gap-1.5 min-w-[230px] max-w-[360px]">
        <Users className="w-4 h-4 text-slate-500 shrink-0" />
        <select
          value={selectedStaffId}
          onChange={(e) => onSelectStaffId(e.target.value)}
          aria-label="Pilih Pegawai"
          className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-[#0B1F3B]"
        >
          {!hasOwnInScoped && userAccount.staffId && (
            <option value={userAccount.staffId}>
              {formatStaffFilterLabel(
                userAccountToStaffDisplayPerson(userAccount),
                organizations,
                departments
              )}
            </option>
          )}
          {selectedOutsideFiltered && (
            <option value={selectedOutsideFiltered.staffId}>
              {formatStaffFilterLabel(selectedOutsideFiltered, organizations, departments)}
            </option>
          )}
          {filteredProfiles.length === 0 ? (
            <option value={selectedStaffId || ''} disabled>
              Tiada pegawai sepadan
            </option>
          ) : (
            filteredProfiles.map((p) => (
              <option key={p.staffId} value={p.staffId}>
                {formatStaffFilterLabel(p, organizations, departments)}
              </option>
            ))
          )}
        </select>
      </div>
    </div>
  );
};
