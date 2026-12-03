import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IabCrest } from './components/IabCrest';
import { LayoutShell } from './components/LayoutShell';
import { filterScopedProfilesForViewer } from './components/StaffScopeSelector';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { isCountableStaff } from './lib/constants';
import { testConnection } from './lib/firebase';
import { AcademicQualificationsPage } from './pages/AcademicQualificationsPage';
import { AdminPage } from './pages/AdminPage';
import { CapacityAnalysisPage } from './pages/CapacityAnalysisPage';
import { CenterDashboardPage } from './pages/CenterDashboardPage';
import { DepartmentDashboardPage } from './pages/DepartmentDashboardPage';
import { DigitalCompetencyPage } from './pages/DigitalCompetencyPage';
import { ExpertiseDirectoryPage } from './pages/ExpertiseDirectoryPage';
import { KompetensiIabPage } from './pages/KompetensiIabPage';
import { LoginPage } from './pages/LoginPage';
import { PencapaianPage } from './pages/PencapaianPage';
import { PengalamanMengajarPage } from './pages/PengalamanMengajarPage';
import { ProfessionalProfilePdfPage } from './pages/ProfessionalProfilePdfPage';
import { ResearchAndPublicationPage } from './pages/ResearchAndPublicationPage';
import { StaffFunctionsPage } from './pages/StaffFunctionsPage';
import { StaffProfilePage } from './pages/StaffProfilePage';
import { WelcomePage } from './pages/WelcomePage';
import {
  getSystemSettings,
  subscribeDepartments,
  subscribeOrganizations,
  subscribeScopedCompetencies,
  subscribeScopedIabCompetencies,
  subscribeScopedStaffProfiles,
  subscribeUsers,
} from './services/firestoreService';
import type {
  AppRoute,
  CompetencyRecord,
  Department,
  IabCompetencyRecord,
  OrganizationCenter,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from './types/iab';

function getDefaultRouteForUser(account: UserAccount): AppRoute {
  if (account.isAdmin || account.role === 'L1') return 'center-dashboard';
  if (account.role === 'L2') return 'department-dashboard';
  return 'profile';
}

function canAccessRoute(route: AppRoute, account: UserAccount): boolean {
  if (account.isAdmin) return true;
  const isL1ToL3 = account.role === 'L1' || account.role === 'L2' || account.role === 'L3';
  switch (route) {
    case 'profile':
    case 'academic-qualifications':
    case 'teaching-experience':
    case 'pencapaian':
    case 'kompetensi-iab':
    case 'digital-competencies':
    case 'professional-pdf':
      return true;
    case 'fungsi-latihan':
    case 'fungsi-konsultasi':
    case 'fungsi-penyelidikan':
    case 'fungsi-penerbitan':
    case 'fungsi-pentaksiran':
    case 'fungsi-pemikir':
      return isL1ToL3;
    case 'center-dashboard':
      return account.role === 'L1';
    case 'department-dashboard':
    case 'expertise-directory':
    case 'capacity-analysis':
      return account.role === 'L1' || account.role === 'L2';
    case 'admin':
      return false;
    default:
      return false;
  }
}

const AppContent: React.FC = () => {
  const { firebaseUser, userAccount, loading } = useAuth();
  const [publicView, setPublicView] = useState<'welcome' | 'login'>('welcome');
  const [activeRoute, setActiveRoute] = useState<AppRoute>('profile');
  const [hasInitializedRoute, setHasInitializedRoute] = useState(false);

  const [organizations, setOrganizations] = useState<OrganizationCenter[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [profiles, setProfiles] = useState<StaffProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserAccount[]>([]);
  const [competencyRecords, setCompetencyRecords] = useState<CompetencyRecord[]>([]);
  const [iabCompetencyRecords, setIabCompetencyRecords] = useState<IabCompetencyRecord[]>([]);
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(null);

  const [inspectStaffId, setInspectStaffId] = useState<string | null>(null);
  const [pdfStaffId, setPdfStaffId] = useState<string | null>(null);

  const refreshSystemSettings = useCallback(async () => {
    try {
      const s = await getSystemSettings();
      setSysSettings(s);
    } catch {
      // Ignore transient settings read failure
    }
  }, []);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    if (!userAccount || userAccount.status !== 'active') {
      setOrganizations([]);
      setDepartments([]);
      setProfiles([]);
      setAllUsers([]);
      setCompetencyRecords([]);
      setIabCompetencyRecords([]);
      setSysSettings(null);
      setHasInitializedRoute(false);
      return;
    }

    if (!hasInitializedRoute) {
      setActiveRoute(getDefaultRouteForUser(userAccount));
      setHasInitializedRoute(true);
    }

    const unsubOrgs = subscribeOrganizations(setOrganizations);
    const unsubDepts = subscribeDepartments(setDepartments);
    const unsubProfiles = subscribeScopedStaffProfiles(userAccount, setProfiles);
    const unsubCompetencies = subscribeScopedCompetencies(userAccount, setCompetencyRecords);
    const unsubIabCompetencies = subscribeScopedIabCompetencies(userAccount, setIabCompetencyRecords);
    const unsubUsers = userAccount.isAdmin ? subscribeUsers(setAllUsers) : () => {};
    if (!userAccount.isAdmin) {
      setAllUsers([]);
    }
    refreshSystemSettings();

    return () => {
      unsubOrgs();
      unsubDepts();
      unsubProfiles();
      unsubCompetencies();
      unsubIabCompetencies();
      unsubUsers();
    };
  }, [
    userAccount?.uid,
    userAccount?.status,
    userAccount?.role,
    userAccount?.isAdmin,
    userAccount?.centerId,
    userAccount?.departmentId,
    refreshSystemSettings,
  ]);

  // L0 Admin tidak dikira dalam bilangan staf dan statistik organisasi
  const countableProfiles = useMemo(
    () => profiles.filter((p) => isCountableStaff(p)),
    [profiles]
  );

  // Untuk L0 Admin pada bahagian KEMASKINI: semua akaun dalam Senarai Akaun Pengguna Sistem boleh dipilih & dibaca
  const adminKemaskiniProfiles = useMemo(() => {
    if (!userAccount?.isAdmin) return countableProfiles;

    const orgNameMap = new Map(organizations.map((o) => [o.id, o.name]));
    const deptNameMap = new Map(departments.map((d) => [d.id, d.name]));
    const merged = new Map<string, StaffProfile>();

    for (const p of profiles) {
      if (p.staffId) {
        merged.set(p.staffId, p);
      }
    }

    for (const u of allUsers) {
      const sid = (u.staffId || '').trim() || `IAB-STF-${u.uid.slice(0, 6).toUpperCase()}`;
      const existing = merged.get(sid);
      if (existing) {
        if (!existing.uid && u.uid) {
          merged.set(sid, { ...existing, uid: u.uid, role: existing.role || u.role });
        }
        continue;
      }
      merged.set(sid, {
        id: sid,
        staffId: sid,
        uid: u.uid,
        fullName: u.displayName || u.email || sid,
        officialEmail: u.email || '',
        role: u.role,
        position: '',
        grade: '',
        kupGrade: 'TIDAK BERKENAAN',
        scheme: '',
        isLecturer: u.role === 'L1' || u.role === 'L2' || u.role === 'L3',
        centerId: u.centerId || '',
        centerName: orgNameMap.get(u.centerId || '') || '',
        departmentId: u.departmentId || '',
        departmentName: deptNameMap.get(u.departmentId || '') || '',
        unit: '',
        orgPosition: '',
        headOfCenter: '',
        headOfDepartment: '',
        highestQualification: '',
        primaryExpertise: '',
        secondaryExpertise: '',
        digitalCompetencies: [],
        expertiseKeywords: [],
        completionPercent: 0,
        missingSections: [],
        hasPhoto: false,
        photoDisplayUrl: '',
        certificateCount: 0,
        publicationCount: 0,
        status: u.status === 'active' ? 'active' : 'draft',
        createdBy: u.createdBy || u.uid,
        updatedBy: u.updatedBy || u.uid,
      });
    }

    return Array.from(merged.values()).sort((a, b) =>
      (a.fullName || '').localeCompare(b.fullName || '', 'ms')
    );
  }, [userAccount?.isAdmin, countableProfiles, profiles, allUsers, organizations, departments]);

  const kemaskiniProfiles = useMemo(() => {
    if (!userAccount) return [];
    if (userAccount.isAdmin) return adminKemaskiniProfiles;
    return filterScopedProfilesForViewer(countableProfiles, userAccount);
  }, [userAccount, adminKemaskiniProfiles, countableProfiles]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 gap-4">
        <IabCrest className="w-14 h-14 animate-pulse" />
        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-[#0B1F3B]">
            Sistem Pengurusan Modal Insan dan Kepakaran IAB
          </p>
          <p className="text-xs text-slate-500">Menyediakan sesi pengesahan dan pangkalan data...</p>
        </div>
      </div>
    );
  }

  // Unauthenticated, unverified email, or non-active account
  if (!firebaseUser || !firebaseUser.emailVerified || !userAccount || userAccount.status !== 'active') {
    if (firebaseUser || publicView === 'login') {
      return <LoginPage onBackToWelcome={() => setPublicView('welcome')} />;
    }
    return <WelcomePage onGoToLogin={() => setPublicView('login')} />;
  }

  const resolvedRoute: AppRoute = canAccessRoute(activeRoute, userAccount)
    ? activeRoute
    : getDefaultRouteForUser(userAccount);

  const handleNavigate = (route: AppRoute) => {
    if (route === 'profile') {
      setInspectStaffId(null);
    }
    if (canAccessRoute(route, userAccount)) {
      setActiveRoute(route);
    }
  };

  const handleInspectProfile = (staffId: string) => {
    setInspectStaffId(staffId);
    setActiveRoute('profile');
  };

  const handleGeneratePdfFor = (staffId: string) => {
    setPdfStaffId(staffId);
    setActiveRoute('professional-pdf');
  };

  return (
    <LayoutShell activeRoute={resolvedRoute} onNavigate={handleNavigate}>
      {resolvedRoute === 'profile' && (
        <StaffProfilePage
          targetStaffId={inspectStaffId}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onClearTarget={() => setInspectStaffId(null)}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'academic-qualifications' && (
        <AcademicQualificationsPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'teaching-experience' && (
        <PengalamanMengajarPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'fungsi-latihan' && (
        <StaffFunctionsPage
          activeSection="latihan"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
        />
      )}

      {resolvedRoute === 'fungsi-konsultasi' && (
        <StaffFunctionsPage
          activeSection="konsultasi"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
        />
      )}

      {resolvedRoute === 'fungsi-penyelidikan' && (
        <ResearchAndPublicationPage
          mode="penyelidikan"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'fungsi-penerbitan' && (
        <ResearchAndPublicationPage
          mode="penerbitan"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'fungsi-pentaksiran' && (
        <StaffFunctionsPage
          activeSection="pentaksiran"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
        />
      )}

      {resolvedRoute === 'fungsi-pemikir' && (
        <StaffFunctionsPage
          activeSection="pemikir"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
        />
      )}

      {resolvedRoute === 'pencapaian' && (
        <PencapaianPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'kompetensi-iab' && (
        <KompetensiIabPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'digital-competencies' && (
        <DigitalCompetencyPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'center-dashboard' && (
        <CenterDashboardPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          sysSettings={sysSettings}
          organizations={organizations}
          departments={departments}
          onGeneratePdfFor={handleGeneratePdfFor}
        />
      )}

      {resolvedRoute === 'department-dashboard' && (
        <DepartmentDashboardPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          sysSettings={sysSettings}
          departments={departments}
          onGeneratePdfFor={handleGeneratePdfFor}
        />
      )}

      {resolvedRoute === 'expertise-directory' && (
        <ExpertiseDirectoryPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          sysSettings={sysSettings}
          departments={departments}
          onInspectProfile={handleInspectProfile}
          onGeneratePdfFor={handleGeneratePdfFor}
        />
      )}

      {resolvedRoute === 'professional-pdf' && (
        <ProfessionalProfilePdfPage
          profiles={userAccount.isAdmin ? profiles : kemaskiniProfiles}
          departments={departments}
          initialStaffId={pdfStaffId}
        />
      )}

      {resolvedRoute === 'capacity-analysis' && (
        <CapacityAnalysisPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          sysSettings={sysSettings}
          departments={departments}
        />
      )}

      {resolvedRoute === 'admin' && (
        <AdminPage
          profiles={profiles}
          organizations={organizations}
          departments={departments}
          onInspectProfile={handleInspectProfile}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}
    </LayoutShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <AppContent />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
