import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IabCrest } from './components/IabCrest';
import { LayoutShell } from './components/LayoutShell';
import { filterScopedProfilesForViewer } from './components/StaffScopeSelector';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { BOOTSTRAP_ADMIN_EMAIL, isCountableStaff } from './lib/constants';
import { testConnection } from './lib/firebase';
import { AcademicQualificationsPage } from './pages/AcademicQualificationsPage';
import { AdminPage } from './pages/AdminPage';
import { AttendedCoursesPage } from './pages/AttendedCoursesPage';
import { CapacityAnalysisPage } from './pages/CapacityAnalysisPage';
import { CenterDashboardPage } from './pages/CenterDashboardPage';
import { DepartmentDashboardPage } from './pages/DepartmentDashboardPage';
import { DigitalCompetencyPage } from './pages/DigitalCompetencyPage';
import { ExpertiseDirectoryPage } from './pages/ExpertiseDirectoryPage';
import { ExternalContributionsPage } from './pages/ExternalContributionsPage';
import { KompetensiIabPage } from './pages/KompetensiIabPage';
import { LoginPage } from './pages/LoginPage';
import { PencapaianPage } from './pages/PencapaianPage';
import { PengalamanMengajarPage } from './pages/PengalamanMengajarPage';
import { ProfessionalProfilePdfPage } from './pages/ProfessionalProfilePdfPage';
import { ResearchAndPublicationPage } from './pages/ResearchAndPublicationPage';
import { ServiceHistoryPage } from './pages/ServiceHistoryPage';
import { StaffFunctionsPage } from './pages/StaffFunctionsPage';
import { StaffProfilePage } from './pages/StaffProfilePage';
import { UserManualPage } from './pages/UserManualPage';
import { WelcomePage } from './pages/WelcomePage';
import {
  getSystemSettings,
  isLecturerRole,
  mapAccountStatusToProfileStatus,
  subscribeDepartments,
  subscribeOrganizations,
  subscribeScopedAttendedCourses,
  subscribeScopedCompetencies,
  subscribeScopedDigitalExpertise,
  subscribeScopedIabCompetencies,
  subscribeScopedServiceHistory,
  subscribeScopedStaffProfiles,
  subscribeUsers,
  syncEmailRegistryFromUsers,
  syncStaffProfilesFromUsers,
} from './services/firestoreService';
import type {
  AppRoute,
  AttendedCourseRecord,
  CompetencyRecord,
  Department,
  DigitalExpertiseRecord,
  IabCompetencyRecord,
  OrganizationCenter,
  ServiceHistoryRecord,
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
    case 'kursus-dihadiri':
    case 'sumbangan-luar':
    case 'sejarah-perkhidmatan':
    case 'user-manual':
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

function profileBySidOrUid(
  bySid: Map<string, StaffProfile>,
  byUid: Map<string, StaffProfile>,
  sid: string,
  uid: string,
  email: string,
  allProfiles: StaffProfile[]
): StaffProfile | undefined {
  return (
    byUid.get(uid) ||
    bySid.get(sid) ||
    (email
      ? allProfiles.find(
          (p) => !p.uid && (p.officialEmail || '').trim().toLowerCase() === email
        )
      : undefined)
  );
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
  const [orgsLoaded, setOrgsLoaded] = useState(false);
  const [deptsLoaded, setDeptsLoaded] = useState(false);
  const [profilesLoaded, setProfilesLoaded] = useState(false);
  const [usersLoaded, setUsersLoaded] = useState(false);
  const [competencyRecords, setCompetencyRecords] = useState<CompetencyRecord[]>([]);
  const [digitalExpertiseRecords, setDigitalExpertiseRecords] = useState<DigitalExpertiseRecord[]>([]);
  const [iabCompetencyRecords, setIabCompetencyRecords] = useState<IabCompetencyRecord[]>([]);
  const [attendedCourseRecords, setAttendedCourseRecords] = useState<AttendedCourseRecord[]>([]);
  const [serviceHistoryRecords, setServiceHistoryRecords] = useState<ServiceHistoryRecord[]>([]);
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(null);

  const [inspectStaffId, setInspectStaffId] = useState<string | null>(null);
  const [pdfStaffId, setPdfStaffId] = useState<string | null>(null);
  const lastSyncSigRef = useRef<string>('');
  const lastEmailRegistrySyncRef = useRef<string>('');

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
      setOrgsLoaded(false);
      setDeptsLoaded(false);
      setProfilesLoaded(false);
      setUsersLoaded(false);
      setCompetencyRecords([]);
      setDigitalExpertiseRecords([]);
      setIabCompetencyRecords([]);
      setAttendedCourseRecords([]);
      setServiceHistoryRecords([]);
      setSysSettings(null);
      setHasInitializedRoute(false);
      lastSyncSigRef.current = '';
      lastEmailRegistrySyncRef.current = '';
      return;
    }

    if (!hasInitializedRoute) {
      setActiveRoute(getDefaultRouteForUser(userAccount));
      setHasInitializedRoute(true);
    }

    const unsubOrgs = subscribeOrganizations((items) => {
      setOrganizations(items);
      setOrgsLoaded(true);
    });
    const unsubDepts = subscribeDepartments((items) => {
      setDepartments(items);
      setDeptsLoaded(true);
    });
    const unsubProfiles = subscribeScopedStaffProfiles(userAccount, (items) => {
      setProfiles(items);
      setProfilesLoaded(true);
    });
    const unsubCompetencies = subscribeScopedCompetencies(userAccount, setCompetencyRecords);
    const unsubDigitalExpertise = subscribeScopedDigitalExpertise(
      userAccount,
      setDigitalExpertiseRecords
    );
    const unsubIabCompetencies = subscribeScopedIabCompetencies(userAccount, setIabCompetencyRecords);
    const unsubAttendedCourses = subscribeScopedAttendedCourses(
      userAccount,
      setAttendedCourseRecords,
      () => {}
    );
    const unsubServiceHistory = subscribeScopedServiceHistory(
      userAccount,
      setServiceHistoryRecords,
      () => {}
    );
    const unsubUsers = userAccount.isAdmin
      ? subscribeUsers((items) => {
          setAllUsers(items);
          setUsersLoaded(true);
        })
      : () => {};
    if (!userAccount.isAdmin) {
      setAllUsers([]);
      setUsersLoaded(false);
    }
    refreshSystemSettings();

    return () => {
      unsubOrgs();
      unsubDepts();
      unsubProfiles();
      unsubCompetencies();
      unsubDigitalExpertise();
      unsubIabCompetencies();
      unsubAttendedCourses();
      unsubServiceHistory();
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

  useEffect(() => {
    if (!userAccount?.isAdmin || !usersLoaded || allUsers.length === 0) return;
    const regSig = allUsers
      .map((u) => `${u.uid}:${(u.email || '').trim().toLowerCase()}:${u.staffId || ''}:${u.status}`)
      .sort()
      .join('|');
    if (lastEmailRegistrySyncRef.current === regSig) return;
    lastEmailRegistrySyncRef.current = regSig;
    syncEmailRegistryFromUsers(allUsers).catch(() => {});
  }, [userAccount?.isAdmin, usersLoaded, allUsers]);

  // Reconcile Firestore staff_profiles and scoped collections with Senarai Akaun Pengguna Sistem (users)
  useEffect(() => {
    if (!userAccount?.isAdmin || !usersLoaded || !profilesLoaded || !orgsLoaded || !deptsLoaded) {
      return;
    }

    const orgMap = new Map(organizations.map((o) => [o.id, o]));
    const deptMap = new Map(departments.map((d) => [d.id, d]));
    const profileByStaffId = new Map<string, StaffProfile>();
    const profileByUid = new Map<string, StaffProfile>();
    for (const p of profiles) {
      if (p.staffId) profileByStaffId.set(p.staffId, p);
      if (p.uid) profileByUid.set(p.uid, p);
    }

    const validUserUids = new Set(allUsers.map((u) => u.uid));
    const validUserStaffIds = new Set(allUsers.map((u) => (u.staffId || '').trim()).filter(Boolean));
    const diffParts: string[] = [];

    for (const u of allUsers) {
      const sid = (u.staffId || '').trim();
      if (!sid) continue;
      const org = orgMap.get(u.centerId || '');
      const dept = deptMap.get(u.departmentId || '');
      const targetCenterId = u.centerId || '';
      const targetDeptId = u.departmentId || '';
      const targetCenterName = org?.name || '';
      const targetDeptName = dept?.name || '';
      const targetStatus = mapAccountStatusToProfileStatus(u.status);
      const targetName = (u.displayName || u.email || sid).trim();
      const targetEmail = (u.email || '').trim().toLowerCase();
      const targetIsLecturer = isLecturerRole(u.role);

      const existing = profileBySidOrUid(profileByStaffId, profileByUid, sid, u.uid, targetEmail, profiles);
      if (!existing) {
        if (u.role !== 'L0') {
          diffParts.push(`C:${sid}:${u.uid}:${u.role}:${targetCenterId}:${targetDeptId}:${targetStatus}`);
        }
        continue;
      }

      const centerChanged = existing.centerId !== targetCenterId;
      const deptChanged = existing.departmentId !== targetDeptId;
      const expectedCenterName = targetCenterName || (centerChanged ? '' : existing.centerName || '');
      const expectedDeptName = targetDeptName || (deptChanged ? '' : existing.departmentName || '');

      const isSuperAdmin =
        u.role === 'L0' || targetEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

      if (
        existing.staffId !== sid ||
        existing.uid !== u.uid ||
        existing.fullName !== targetName ||
        (targetEmail.length >= 3 && existing.officialEmail !== targetEmail) ||
        existing.role !== u.role ||
        existing.centerId !== targetCenterId ||
        existing.centerName !== expectedCenterName ||
        existing.departmentId !== targetDeptId ||
        existing.departmentName !== expectedDeptName ||
        existing.status !== targetStatus ||
        (isSuperAdmin &&
          (existing.unit !== 'TIADA MAKLUMAT' ||
            existing.orgPosition !== 'TIADA MAKLUMAT' ||
            existing.headOfDepartment !== 'TIADA MAKLUMAT'))
      ) {
        diffParts.push(
          `U:${existing.staffId}->${sid}:${u.uid}:${targetName}:${u.role}:${targetCenterId}:${targetDeptId}:${targetStatus}${isSuperAdmin ? ':SA' : ''}`
        );
      }
    }

    for (const p of profiles) {
      const hasValidUser =
        (p.uid && validUserUids.has(p.uid)) || (p.staffId && validUserStaffIds.has(p.staffId));
      if (!hasValidUser && p.status !== 'inactive') {
        diffParts.push(`D:${p.staffId}`);
      }
    }

    if (diffParts.length === 0) return;
    const sig = diffParts.sort().join('|');
    if (lastSyncSigRef.current === sig) return;
    lastSyncSigRef.current = sig;

    syncStaffProfilesFromUsers({
      users: allUsers,
      profiles,
      organizations,
      departments,
    }).catch(() => {});
  }, [
    userAccount?.isAdmin,
    usersLoaded,
    profilesLoaded,
    orgsLoaded,
    deptsLoaded,
    allUsers,
    profiles,
    organizations,
    departments,
  ]);

  // Authoritative StaffProfile list synchronized with Senarai Akaun Pengguna Sistem (users)
  const syncedAdminProfiles = useMemo(() => {
    if (!userAccount?.isAdmin || !usersLoaded) return profiles;

    const orgMap = new Map(organizations.map((o) => [o.id, o]));
    const deptMap = new Map(departments.map((d) => [d.id, d]));
    const profileByStaffId = new Map<string, StaffProfile>();
    const profileByUid = new Map<string, StaffProfile>();

    for (const p of profiles) {
      if (p.staffId) profileByStaffId.set(p.staffId, p);
      if (p.uid) profileByUid.set(p.uid, p);
    }

    const merged = new Map<string, StaffProfile>();

    for (const u of allUsers) {
      const sid = (u.staffId || '').trim() || `IAB-STF-${u.uid.slice(0, 6).toUpperCase()}`;
      const rawEmail = (u.email || '').trim().toLowerCase();
      const existing = profileBySidOrUid(profileByStaffId, profileByUid, sid, u.uid, rawEmail, profiles);

      const org = orgMap.get(u.centerId || '');
      const dept = deptMap.get(u.departmentId || '');
      const centerId = u.centerId || '';
      const departmentId = u.departmentId || '';
      const centerChanged = existing ? existing.centerId !== centerId : true;
      const deptChanged = existing ? existing.departmentId !== departmentId : true;
      const centerName = org?.name || (centerChanged ? '' : existing?.centerName || '');
      const departmentName = dept?.name || (deptChanged ? '' : existing?.departmentName || '');
      const isSuperAdmin =
        u.role === 'L0' || rawEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
      const headOfCenter = org?.headName || (centerChanged ? '' : existing?.headOfCenter || '');
      const headOfDepartment = isSuperAdmin
        ? 'TIADA MAKLUMAT'
        : dept?.headName || (deptChanged ? '' : existing?.headOfDepartment || '');
      const mappedStatus = mapAccountStatusToProfileStatus(u.status);
      const isLecturer =
        typeof existing?.isLecturer === 'boolean' ? existing.isLecturer : isLecturerRole(u.role);
      const fullName = (u.displayName || existing?.fullName || u.email || sid).trim();
      const officialEmail = rawEmail || existing?.officialEmail || '';

      if (existing) {
        merged.set(sid, {
          ...existing,
          id: sid,
          staffId: sid,
          uid: u.uid,
          fullName,
          officialEmail,
          role: u.role,
          isLecturer,
          centerId,
          centerName,
          departmentId,
          departmentName,
          ...(isSuperAdmin
            ? { unit: 'TIADA MAKLUMAT', orgPosition: 'TIADA MAKLUMAT' }
            : {}),
          headOfCenter,
          headOfDepartment,
          status: mappedStatus,
        });
      } else {
        merged.set(sid, {
          id: sid,
          staffId: sid,
          uid: u.uid,
          fullName,
          officialEmail,
          role: u.role,
          position: '',
          grade: '',
          kupGrade: 'TIDAK BERKENAAN',
          scheme: '',
          isLecturer,
          centerId,
          centerName,
          departmentId,
          departmentName,
          unit: isSuperAdmin ? 'TIADA MAKLUMAT' : '',
          orgPosition: isSuperAdmin ? 'TIADA MAKLUMAT' : '',
          headOfCenter,
          headOfDepartment,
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
          status: mappedStatus,
          createdBy: u.createdBy || u.uid,
          updatedBy: u.updatedBy || u.uid,
        });
      }
    }

    return Array.from(merged.values()).sort((a, b) =>
      (a.fullName || '').localeCompare(b.fullName || '', 'ms')
    );
  }, [userAccount?.isAdmin, usersLoaded, profiles, allUsers, organizations, departments]);

  // L0 Admin dan akaun tidak aktif/menunggu tidak dikira dalam bilangan staf dan statistik organisasi
  const countableProfiles = useMemo(() => {
    const source = userAccount?.isAdmin ? syncedAdminProfiles : profiles;
    return source.filter((p) => isCountableStaff(p));
  }, [userAccount?.isAdmin, syncedAdminProfiles, profiles]);

  const kemaskiniProfiles = useMemo(() => {
    if (!userAccount) return [];
    if (userAccount.isAdmin) return syncedAdminProfiles;
    return filterScopedProfilesForViewer(countableProfiles, userAccount);
  }, [userAccount, syncedAdminProfiles, countableProfiles]);

  const professionalPdfProfiles = useMemo(() => {
    if (!userAccount) return [];
    if (userAccount.isAdmin) {
      return syncedAdminProfiles.filter(
        (p) => p.status === 'active' && (p.role !== 'L0' || p.staffId === userAccount.staffId)
      );
    }
    return kemaskiniProfiles;
  }, [userAccount, syncedAdminProfiles, kemaskiniProfiles]);

  if (loading) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 gap-4"
      >
        <IabCrest className="w-14 h-14" />
        <Loader2 className="w-7 h-7 text-[#0B1F3B] animate-spin" aria-hidden="true" />
        <div className="text-center space-y-1">
          <p className="text-sm font-bold text-[#0B1F3B]">
            Sistem Pengurusan Modal Insan dan Kepakaran IAB
          </p>
          <p className="text-xs text-slate-500">Menyemak sesi log masuk SSO dan pangkalan data...</p>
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
    <LayoutShell activeRoute={resolvedRoute} onNavigate={handleNavigate} sysSettings={sysSettings}>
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
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'teaching-experience' && (
        <PengalamanMengajarPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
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
          onSystemSettingsUpdated={refreshSystemSettings}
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
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'fungsi-penyelidikan' && (
        <ResearchAndPublicationPage
          mode="penyelidikan"
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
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
          organizations={organizations}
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
          onSystemSettingsUpdated={refreshSystemSettings}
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
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'kursus-dihadiri' && (
        <AttendedCoursesPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'sumbangan-luar' && (
        <ExternalContributionsPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'sejarah-perkhidmatan' && (
        <ServiceHistoryPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
        />
      )}

      {resolvedRoute === 'pencapaian' && (
        <PencapaianPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'kompetensi-iab' && (
        <KompetensiIabPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'digital-competencies' && (
        <DigitalCompetencyPage
          userAccount={userAccount}
          profiles={kemaskiniProfiles}
          organizations={organizations}
          departments={departments}
          sysSettings={sysSettings}
          onSystemSettingsUpdated={refreshSystemSettings}
        />
      )}

      {resolvedRoute === 'center-dashboard' && (
        <CenterDashboardPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          digitalExpertiseRecords={digitalExpertiseRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          attendedCourseRecords={attendedCourseRecords}
          serviceHistoryRecords={serviceHistoryRecords}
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
          digitalExpertiseRecords={digitalExpertiseRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          attendedCourseRecords={attendedCourseRecords}
          serviceHistoryRecords={serviceHistoryRecords}
          sysSettings={sysSettings}
          departments={departments}
          onGeneratePdfFor={handleGeneratePdfFor}
        />
      )}

      {resolvedRoute === 'expertise-directory' && (
        <ExpertiseDirectoryPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          digitalExpertiseRecords={digitalExpertiseRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          attendedCourseRecords={attendedCourseRecords}
          serviceHistoryRecords={serviceHistoryRecords}
          sysSettings={sysSettings}
          departments={departments}
          onInspectProfile={handleInspectProfile}
          onGeneratePdfFor={handleGeneratePdfFor}
        />
      )}

      {resolvedRoute === 'professional-pdf' && (
        <ProfessionalProfilePdfPage
          profiles={professionalPdfProfiles}
          organizations={organizations}
          departments={departments}
          initialStaffId={pdfStaffId}
        />
      )}

      {resolvedRoute === 'capacity-analysis' && (
        <CapacityAnalysisPage
          profiles={countableProfiles}
          competencyRecords={competencyRecords}
          digitalExpertiseRecords={digitalExpertiseRecords}
          iabCompetencyRecords={iabCompetencyRecords}
          attendedCourseRecords={attendedCourseRecords}
          serviceHistoryRecords={serviceHistoryRecords}
          sysSettings={sysSettings}
          organizations={organizations}
          departments={departments}
        />
      )}

      {resolvedRoute === 'user-manual' && <UserManualPage userAccount={userAccount} />}

      {resolvedRoute === 'admin' && (
        <AdminPage
          profiles={userAccount.isAdmin ? syncedAdminProfiles : profiles}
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
