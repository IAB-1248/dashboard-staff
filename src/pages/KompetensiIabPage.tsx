import React, { useEffect, useState } from 'react';
import { Award, Edit3, Eye, Loader2 } from 'lucide-react';
import { KompetensiIabSection } from '../components/KompetensiIabSection';
import { AnalyticsTabBar } from '../components/ModuleAnalyticsPrimitives';
import { IabCompetencyAnalyticsView } from '../components/analytics/CompetencyAnalytics';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { getIabCompetency } from '../services/firestoreService';
import type {
  Department,
  IabCompetencyRecord,
  OrganizationCenter,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../types/iab';

interface KompetensiIabPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  sysSettings: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

export const KompetensiIabPage: React.FC<KompetensiIabPageProps> = ({
  userAccount,
  profiles,
  organizations = [],
  departments = [],
  sysSettings,
  onSystemSettingsUpdated,
}) => {
  const canSwitchStaff =
    userAccount.isAdmin || userAccount.role === 'L1' || userAccount.role === 'L2';
  const isSupervisor = canSwitchStaff;
  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [selectedStaffId, setSelectedStaffId] = useState(userAccount.staffId);
  const [record, setRecord] = useState<IabCompetencyRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!selectedStaffId && userAccount.staffId) {
      setSelectedStaffId(userAccount.staffId);
    }
  }, [userAccount.staffId, selectedStaffId]);

  const [adminEditMode, setAdminEditMode] = useState(false);

  useEffect(() => {
    setAdminEditMode(false);
  }, [selectedStaffId]);

  const activeProfile = profiles.find((p) => p.staffId === selectedStaffId);
  const isOwnRecord = selectedStaffId === userAccount.staffId;
  const canEdit = isOwnRecord || (userAccount.isAdmin && adminEditMode);

  useEffect(() => {
    if (!selectedStaffId) return;
    let cancelled = false;
    setLoading(true);
    getIabCompetency(selectedStaffId)
      .then((res) => {
        if (!cancelled) setRecord(res);
      })
      .catch(() => {
        if (!cancelled) setRecord(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStaffId]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">Kompetensi IAB</h1>
              <p className="text-xs text-slate-500 mt-1">
                Pengurusan pensijilan kejurulatihan, latihan, penilaian, perundingan serta penggubalan modul IAB.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canSwitchStaff && (profiles.length > 0 || Boolean(userAccount.staffId)) && (
              <StaffScopeSelector
                userAccount={userAccount}
                profiles={profiles}
                organizations={organizations}
                departments={departments}
                selectedStaffId={selectedStaffId}
                onSelectStaffId={(sid) => {
                  setSelectedStaffId(sid);
                  setActiveTab('records');
                }}
              />
            )}
            {userAccount.isAdmin && !isOwnRecord && (
              <button
                type="button"
                onClick={() => setAdminEditMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  adminEditMode
                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    : 'bg-[#0B1F3B] text-white border-[#0B1F3B] hover:bg-[#14325C]'
                }`}
              >
                {adminEditMode ? (
                  <>
                    <Eye className="w-3.5 h-3.5" /> Mod Lihat Sahaja
                  </>
                ) : (
                  <>
                    <Edit3 className="w-3.5 h-3.5" /> Kemas Kini
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <AnalyticsTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          recordsLabel="Rekod Kompetensi IAB"
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' ? (
        <IabCompetencyAnalyticsView
          userAccount={userAccount}
          profiles={profiles}
          organizations={organizations}
          departments={departments}
          onSelectStaff={(sid) => {
            setSelectedStaffId(sid);
            setActiveTab('records');
          }}
        />
      ) : loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
          <p className="text-xs text-slate-500">Memuatkan rekod Kompetensi IAB...</p>
        </div>
      ) : (
        <KompetensiIabSection
          staffId={selectedStaffId || userAccount.staffId}
          uid={isOwnRecord ? userAccount.uid : activeProfile?.uid || ''}
          centerId={activeProfile?.centerId || userAccount.centerId}
          departmentId={activeProfile?.departmentId || userAccount.departmentId}
          staffName={activeProfile?.fullName || userAccount.displayName}
          staffEmail={activeProfile?.officialEmail || userAccount.email}
          record={record}
          canEdit={canEdit}
          isAdmin={userAccount.isAdmin}
          sysSettings={sysSettings}
          onRecordSaved={(next) => setRecord(next)}
          onSystemSettingsUpdated={onSystemSettingsUpdated}
        />
      )}
    </div>
  );
};
