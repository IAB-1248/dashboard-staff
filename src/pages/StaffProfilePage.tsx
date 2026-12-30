import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  Edit3,
  Link2,
  Save,
  Settings,
  UserCircle2,
  X,
} from 'lucide-react';
import { AdminCatalogModal, type CatalogTabConfig } from '../components/AdminCatalogModal';
import { DriveImage } from '../components/DriveImage';
import { AnalyticsTabBar } from '../components/ModuleAnalyticsPrimitives';
import { StaffProfileAnalyticsView } from '../components/analytics/ProfileAndCareerAnalytics';
import { PhotoEditorModal } from '../components/PhotoEditorModal';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_SERVICE_SCHEMES,
  DEFAULT_SERVICE_STATUSES,
  SERVICE_GRADES_HAKIKI,
  SERVICE_POSITIONS,
  computeProfileCompletion,
  computeYearsOfService,
  formatKemaskiniTimestamp,
  getHighestQualificationFromList,
  toTimestampMillis,
} from '../lib/constants';
import { fetchCachedDriveImageUrl } from '../services/apiClient';
import {
  getStaffProfileBundle,
  getSystemSettings,
  saveBasicStaffProfile,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  Certificate,
  CompetencyItem,
  Department,
  ExpertiseRecord,
  OrganizationCenter,
  ProfilePhoto,
  Publication,
  Qualification,
  StaffAchievementsRecord,
  StaffPrivatePII,
  StaffProfile,
  SystemSetting,
  TeachingExperienceRecord,
} from '../types/iab';

interface StaffProfilePageProps {
  targetStaffId?: string | null;
  profiles?: StaffProfile[];
  organizations: OrganizationCenter[];
  departments: Department[];
  sysSettings?: SystemSetting | null;
  onClearTarget?: () => void;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

function splitCsv(val: string): string[] {
  return val
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const StaffProfilePage: React.FC<StaffProfilePageProps> = ({
  targetStaffId,
  profiles = [],
  organizations,
  departments,
  sysSettings: propSysSettings,
  onClearTarget,
  onSystemSettingsUpdated,
}) => {
  const { userAccount, firebaseUser, linkGoogleProviderToCurrentUser } = useAuth();
  const { showToast } = useToast();

  const canSwitchStaff = Boolean(
    userAccount?.isAdmin || userAccount?.role === 'L1' || userAccount?.role === 'L2'
  );
  const isSupervisor = canSwitchStaff;
  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    targetStaffId || userAccount?.staffId || ''
  );

  useEffect(() => {
    if (targetStaffId) {
      setSelectedStaffId(targetStaffId);
      setActiveTab('records');
    } else if (!selectedStaffId && userAccount?.staffId) {
      setSelectedStaffId(userAccount.staffId);
    }
  }, [targetStaffId, userAccount?.staffId]);

  const effectiveStaffId = selectedStaffId || targetStaffId || userAccount?.staffId || '';
  const isOwnProfile = !effectiveStaffId || effectiveStaffId === userAccount?.staffId;
  const canEdit = Boolean(isOwnProfile || userAccount?.isAdmin);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(propSysSettings || null);
  const [photoModalOpen, setPhotoModalOpen] = useState(false);
  const [catalogModalKind, setCatalogModalKind] = useState<
    null | 'position' | 'grade' | 'scheme' | 'status'
  >(null);
  const [savingCatalog, setSavingCatalog] = useState(false);

  // Core state
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [pii, setPii] = useState<StaffPrivatePII | null>(null);
  const [qualifications, setQualifications] = useState<Qualification[]>([]);
  const [expertise, setExpertise] = useState<ExpertiseRecord | null>(null);
  const [teachingExperience, setTeachingExperience] = useState<TeachingExperienceRecord | null>(null);
  const [staffAchievements, setStaffAchievements] = useState<StaffAchievementsRecord | null>(null);
  const [competencyItems, setCompetencyItems] = useState<CompetencyItem[]>([]);
  const [publications, setPublications] = useState<Publication[]>([]);
  const [certificates, setCertificates] = useState<Certificate[]>([]);
  const [photo, setPhoto] = useState<ProfilePhoto | null>(null);
  const [profileUpdatedAt, setProfileUpdatedAt] = useState<unknown>(null);

  // Editable form state
  const [fullName, setFullName] = useState('');
  const [officialEmail, setOfficialEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState('');
  const [icNumber, setIcNumber] = useState('');
  const [altContact, setAltContact] = useState('');

  const [position, setPosition] = useState('');
  const [grade, setGrade] = useState('');
  const [kupGrade, setKupGrade] = useState('TIDAK BERKENAAN');
  const [scheme, setScheme] = useState('Pegawai Perkhidmatan Pendidikan');
  const [isLecturer, setIsLecturer] = useState(true);
  const [appointmentDate, setAppointmentDate] = useState('');
  const [serviceStatus, setServiceStatus] = useState('Tetap');
  const [yearsOfService, setYearsOfService] = useState<number>(0);

  const [centerId, setCenterId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [unit, setUnit] = useState('TIADA');
  const [orgPosition, setOrgPosition] = useState('TIADA');
  const [headOfCenter, setHeadOfCenter] = useState('');
  const [headOfDepartment, setHeadOfDepartment] = useState('');

  // Expertise & Experience loaded from bundle to keep saveFullStaffProfile & completion intact
  const [primaryExpertise, setPrimaryExpertise] = useState('');
  const [secondaryExpertise, setSecondaryExpertise] = useState('');
  const [specializationsText, setSpecializationsText] = useState('');
  const [researchAreasText, setResearchAreasText] = useState('');
  const [teachingAreasText, setTeachingAreasText] = useState('');
  const [trainingAreasText, setTrainingAreasText] = useState('');
  const [keywordsText, setKeywordsText] = useState('');
  const [teachingExp, setTeachingExp] = useState('');
  const [managementExp, setManagementExp] = useState('');
  const [facilitatorExp, setFacilitatorExp] = useState('');
  const [speakerExp, setSpeakerExp] = useState('');
  const [coachExp, setCoachExp] = useState('');
  const [projectExp, setProjectExp] = useState('');
  const [professionalExp, setProfessionalExp] = useState('');

  useEffect(() => {
    if (propSysSettings) {
      setSysSettings(propSysSettings);
    }
  }, [propSysSettings]);

  const positionOptions = useMemo(
    () =>
      sysSettings?.positionCategories?.length
        ? sysSettings.positionCategories
        : SERVICE_POSITIONS,
    [sysSettings?.positionCategories]
  );

  const gradeHakikiOptions = useMemo(
    () =>
      sysSettings?.gradeCategories?.length
        ? sysSettings.gradeCategories
        : SERVICE_GRADES_HAKIKI,
    [sysSettings?.gradeCategories]
  );

  const gradeKupOptions = useMemo(
    () => Array.from(new Set([...gradeHakikiOptions, 'TIDAK BERKENAAN'])),
    [gradeHakikiOptions]
  );

  const serviceSchemeOptions = useMemo(
    () =>
      sysSettings?.serviceSchemeCategories?.length
        ? sysSettings.serviceSchemeCategories
        : DEFAULT_SERVICE_SCHEMES,
    [sysSettings?.serviceSchemeCategories]
  );

  const serviceStatusOptions = useMemo(
    () =>
      sysSettings?.serviceStatusCategories?.length
        ? sysSettings.serviceStatusCategories
        : DEFAULT_SERVICE_STATUSES,
    [sysSettings?.serviceStatusCategories]
  );

  const loadBundle = async () => {
    if (!effectiveStaffId || !userAccount) return;
    setLoading(true);
    try {
      const [bundle, settings] = await Promise.all([
        getStaffProfileBundle(effectiveStaffId, userAccount),
        getSystemSettings().catch(() => null),
      ]);
      if (settings) setSysSettings(settings);
      setProfile(bundle.profile);
      setPii(bundle.pii);
      setQualifications(bundle.qualifications);
      setExpertise(bundle.expertise);
      setTeachingExperience(bundle.teachingExperience);
      setStaffAchievements(bundle.staffAchievements);
      setCompetencyItems(bundle.competencies?.items || []);
      setPublications(bundle.publications);
      setCertificates(bundle.certificates);
      setPhoto(bundle.photo);

      const tsCandidates = [
        bundle.profile?.updatedAt,
        bundle.profile?.createdAt,
        bundle.pii?.updatedAt,
        bundle.pii?.createdAt,
        bundle.photo?.updatedAt,
      ];
      let latestTs: unknown = null;
      let latestMs = 0;
      for (const c of tsCandidates) {
        const ms = toTimestampMillis(c);
        if (ms !== null && ms > latestMs) {
          latestMs = ms;
          latestTs = c;
        }
      }
      setProfileUpdatedAt(latestTs);

      const p = bundle.profile;
      const priv = bundle.pii;
      const exp = bundle.expertise;
      const targetStub = profiles.find((x) => x.staffId === effectiveStaffId);

      setFullName(p?.fullName || (isOwnProfile ? userAccount.displayName : targetStub?.fullName || ''));
      setOfficialEmail(p?.officialEmail || (isOwnProfile ? userAccount.email : targetStub?.officialEmail || ''));
      setPhone(priv?.phone || '');
      setGender(priv?.gender || '');
      setIcNumber(priv?.icNumber || '');
      setAltContact(priv?.altContact || '');

      setPosition(p?.position || '');
      setGrade(p?.grade || '');
      setKupGrade(p?.kupGrade || 'TIDAK BERKENAAN');
      setScheme(p?.scheme || 'Pegawai Perkhidmatan Pendidikan');
      const resolvedStubRole =
        p?.role || targetStub?.role || (isOwnProfile ? userAccount.role : undefined);
      const resolvedTargetEmail = (
        p?.officialEmail ||
        (isOwnProfile ? userAccount.email : targetStub?.officialEmail || '')
      )
        .trim()
        .toLowerCase();
      const isSuperAdminTarget =
        resolvedStubRole === 'L0' ||
        resolvedTargetEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
      setIsLecturer(
        typeof p?.isLecturer === 'boolean'
          ? p.isLecturer
          : typeof targetStub?.isLecturer === 'boolean'
          ? targetStub.isLecturer
          : (resolvedStubRole === 'L1' || resolvedStubRole === 'L2' || resolvedStubRole === 'L3')
      );
      const loadedApptDate = priv?.appointmentDate || '';
      setAppointmentDate(loadedApptDate);
      setServiceStatus(priv?.serviceStatus || 'Tetap');
      setYearsOfService(
        loadedApptDate ? computeYearsOfService(loadedApptDate) : (priv?.yearsOfService ?? 0)
      );

      const cid =
        p?.centerId ||
        targetStub?.centerId ||
        (isOwnProfile ? userAccount.centerId : '') ||
        organizations[0]?.id ||
        '';
      const did = p?.departmentId || targetStub?.departmentId || (isOwnProfile ? userAccount.departmentId : '') || '';
      setCenterId(cid);
      setDepartmentId(did);
      setUnit(
        isSuperAdminTarget
          ? 'TIADA MAKLUMAT'
          : p?.unit || 'TIADA'
      );
      setOrgPosition(
        isSuperAdminTarget
          ? 'TIADA MAKLUMAT'
          : p?.orgPosition || 'TIADA'
      );
      setHeadOfCenter(p?.headOfCenter || '');
      setHeadOfDepartment(isSuperAdminTarget ? 'TIADA MAKLUMAT' : p?.headOfDepartment || '');

      setPrimaryExpertise(exp?.primaryExpertise || p?.primaryExpertise || '');
      setSecondaryExpertise(exp?.secondaryExpertise || p?.secondaryExpertise || '');
      setSpecializationsText(exp?.specializations?.join(', ') || '');
      setResearchAreasText(exp?.researchAreas?.join(', ') || '');
      setTeachingAreasText(exp?.teachingAreas?.join(', ') || '');
      setTrainingAreasText(exp?.trainingAreas?.join(', ') || '');
      setKeywordsText(exp?.keywords?.join(', ') || p?.expertiseKeywords?.join(', ') || '');

      setTeachingExp(exp?.teachingExp || '');
      setManagementExp(exp?.managementExp || '');
      setFacilitatorExp(exp?.facilitatorExp || '');
      setSpeakerExp(exp?.speakerExp || '');
      setCoachExp(exp?.coachExp || '');
      setProjectExp(exp?.projectExp || '');
      setProfessionalExp(exp?.professionalExp || '');
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal memuatkan rekod profil pegawai.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (position.trim() === 'Ketua Pusat') {
      setDepartmentId('');
    }
  }, [position]);

  useEffect(() => {
    setEditModalOpen(false);
    loadBundle();
  }, [effectiveStaffId]);

  const filteredDepts = useMemo(
    () => departments.filter((d) => !centerId || d.centerId === centerId),
    [departments, centerId]
  );

  const activeProfileStub = useMemo(
    () => profiles.find((x) => x.staffId === effectiveStaffId),
    [profiles, effectiveStaffId]
  );

  const prefetchedPhotoId =
    photo?.displayDriveFileId || profile?.photoDisplayUrl || activeProfileStub?.photoDisplayUrl || '';
  useEffect(() => {
    if (!prefetchedPhotoId) return;
    fetchCachedDriveImageUrl(prefetchedPhotoId).catch(() => {});
  }, [prefetchedPhotoId]);

  const resolvedRoleForCompletion =
    profile?.role || activeProfileStub?.role || (isOwnProfile ? userAccount?.role : undefined);
  const resolvedEmailForSuperAdmin = (
    officialEmail ||
    profile?.officialEmail ||
    activeProfileStub?.officialEmail ||
    ''
  )
    .trim()
    .toLowerCase();
  const isSuperAdminProfile =
    resolvedRoleForCompletion === 'L0' ||
    resolvedEmailForSuperAdmin === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

  const selectedCenter = organizations.find((c) => c.id === centerId);
  const selectedDept = departments.find((d) => d.id === departmentId);
  const resolvedHeadOfCenter = selectedCenter?.headName?.trim() || 'TIADA MAKLUMAT';
  const resolvedHeadOfDepartment = isSuperAdminProfile
    ? 'TIADA MAKLUMAT'
    : selectedDept?.headName?.trim() || 'TIADA MAKLUMAT';

  const liveCompletion = useMemo(() => {
    return computeProfileCompletion({
      profile: {
        fullName,
        officialEmail,
        position,
        grade,
        scheme,
        centerId,
        departmentId,
        highestQualification: profile?.highestQualification || '',
        primaryExpertise,
        digitalCompetencies: competencyItems.map((i) => i.categoryName),
        hasPhoto: Boolean(photo || profile?.hasPhoto),
        role: profile?.role,
      },
      pii: { phone },
      role: resolvedRoleForCompletion,
      qualificationsCount: qualifications.length,
      expertise: {
        primaryExpertise,
        teachingExp,
        managementExp,
        facilitatorExp,
        speakerExp,
        coachExp,
        projectExp,
        professionalExp,
      },
      teachingExperience,
      staffAchievements,
      competencies: { items: competencyItems },
      publicationsCount: publications.length,
      certificatesCount: certificates.length,
    });
  }, [
    fullName,
    officialEmail,
    phone,
    position,
    grade,
    scheme,
    centerId,
    departmentId,
    profile?.highestQualification,
    profile?.hasPhoto,
    profile?.role,
    resolvedRoleForCompletion,
    primaryExpertise,
    competencyItems,
    photo,
    qualifications.length,
    teachingExp,
    managementExp,
    facilitatorExp,
    speakerExp,
    coachExp,
    projectExp,
    professionalExp,
    teachingExperience,
    staffAchievements,
    publications.length,
    certificates.length,
  ]);

  const handleSaveAll = async () => {
    if (!userAccount || !effectiveStaffId) return;
    const isKetuaPusat = position.trim() === 'Ketua Pusat';
    if (
      !fullName.trim() ||
      officialEmail.trim().length < 3 ||
      !gender.trim() ||
      !position.trim() ||
      !grade.trim() ||
      !scheme.trim() ||
      !appointmentDate.trim() ||
      !serviceStatus.trim() ||
      (!isKetuaPusat && !departmentId.trim())
    ) {
      showToast('error', 'Sila lengkapkan semua maklumat wajib: Nama Penuh, Emel Rasmi, Jantina, Jawatan, Gred Hakiki, Skim Perkhidmatan, Tarikh Lantikan Pertama, Status Perkhidmatan dan Jabatan.');
      return;
    }

    const normalizedEmail = officialEmail.trim().toLowerCase();
    const emailConflict = profiles.find(
      (p) =>
        p.staffId !== effectiveStaffId &&
        (p.officialEmail || '').trim().toLowerCase() === normalizedEmail
    );
    if (emailConflict) {
      showToast(
        'error',
        `Emel rasmi ${normalizedEmail} sudah digunakan oleh pegawai lain (${emailConflict.fullName}). Setiap ID emel mestilah unik.`
      );
      return;
    }

    setSaving(true);
    try {
      const ownUid = firebaseUser?.uid || userAccount.uid;
      const targetUid = isOwnProfile ? ownUid : (profile?.uid || activeProfileStub?.uid || '');
      const centerName = selectedCenter?.name || profile?.centerName || '';
      const resolvedDeptId = isKetuaPusat ? '' : departmentId;
      const resolvedDeptName = isKetuaPusat ? '' : (selectedDept?.name || profile?.departmentName || '');
      const resolvedRole = profile?.role || activeProfileStub?.role || (isOwnProfile ? userAccount.role : undefined);

      await saveBasicStaffProfile({
        profile: {
          id: effectiveStaffId,
          staffId: effectiveStaffId,
          uid: targetUid,
          ...(resolvedRole ? { role: resolvedRole } : {}),
          fullName: fullName.trim(),
          officialEmail: officialEmail.trim().toLowerCase(),
          position: position.trim(),
          grade: grade.trim(),
          kupGrade: kupGrade.trim() || 'TIDAK BERKENAAN',
          scheme: scheme.trim(),
          isLecturer,
          centerId,
          centerName,
          departmentId: resolvedDeptId,
          departmentName: resolvedDeptName,
          unit: isSuperAdminProfile && (!unit.trim() || unit.trim().toUpperCase() === 'TIADA') ? 'TIADA MAKLUMAT' : unit.trim(),
          orgPosition: isSuperAdminProfile && (!orgPosition.trim() || orgPosition.trim().toUpperCase() === 'TIADA') ? 'TIADA MAKLUMAT' : orgPosition.trim(),
          headOfCenter: resolvedHeadOfCenter,
          headOfDepartment: resolvedHeadOfDepartment,
          highestQualification:
            getHighestQualificationFromList(qualifications) || profile?.highestQualification || '',
          primaryExpertise: primaryExpertise.trim(),
          secondaryExpertise: secondaryExpertise.trim(),
          digitalCompetencies: competencyItems.map((i) => i.categoryName),
          expertiseKeywords: splitCsv(keywordsText),
          completionPercent: liveCompletion.completionPercent,
          missingSections: liveCompletion.missingSections,
          hasPhoto: Boolean(photo || profile?.hasPhoto),
          photoDisplayUrl: photo?.displayDriveFileId || profile?.photoDisplayUrl || '',
          certificateCount: certificates.length,
          publicationCount: publications.length,
          status:
            profile?.status === 'inactive' || activeProfileStub?.status === 'inactive'
              ? 'inactive'
              : 'active',
        },
        pii: {
          staffId: effectiveStaffId,
          uid: targetUid,
          centerId,
          departmentId: resolvedDeptId,
          phone: phone.trim(),
          gender: gender.trim(),
          icNumber: icNumber.trim(),
          altContact: altContact.trim(),
          appointmentDate: appointmentDate.trim(),
          serviceStatus: serviceStatus.trim(),
          yearsOfService: appointmentDate.trim()
            ? computeYearsOfService(appointmentDate)
            : Number(yearsOfService) || 0,
        },
        expertise: expertise || {
          primaryExpertise: primaryExpertise.trim(),
          secondaryExpertise: secondaryExpertise.trim(),
          keywords: splitCsv(keywordsText),
          teachingExp: teachingExp.trim(),
          managementExp: managementExp.trim(),
          facilitatorExp: facilitatorExp.trim(),
          speakerExp: speakerExp.trim(),
          coachExp: coachExp.trim(),
          projectExp: projectExp.trim(),
          professionalExp: professionalExp.trim(),
        },
        competencies: { items: competencyItems },
        qualificationsCount: qualifications.length,
        publicationsCount: publications.length,
        certificatesCount: certificates.length,
      });

      setProfileUpdatedAt(new Date().toISOString());
      showToast('success', 'Profil pegawai berjaya disimpan.');
      setEditModalOpen(false);
      await loadBundle();
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal menyimpan profil pegawai.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCatalogModal = async (updatedByKey: Record<string, string[]>) => {
    if (!userAccount?.isAdmin || !catalogModalKind) return;
    setSavingCatalog(true);
    try {
      if (catalogModalKind === 'position') {
        await saveSystemSettings({ positionCategories: updatedByKey.position || [] });
      } else if (catalogModalKind === 'grade') {
        await saveSystemSettings({ gradeCategories: updatedByKey.grade || [] });
      } else if (catalogModalKind === 'scheme') {
        await saveSystemSettings({ serviceSchemeCategories: updatedByKey.scheme || [] });
      } else if (catalogModalKind === 'status') {
        await saveSystemSettings({ serviceStatusCategories: updatedByKey.status || [] });
      }
      const latest = await getSystemSettings().catch(() => null);
      if (latest) setSysSettings(latest);
      await onSystemSettingsUpdated?.();
      showToast('success', 'Senarai pilihan berjaya dikemas kini.');
      setCatalogModalKind(null);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal menyimpan senarai pilihan.');
    } finally {
      setSavingCatalog(false);
    }
  };

  const catalogModalConfig = useMemo((): {
    title: string;
    description: string;
    tabs: CatalogTabConfig[];
  } => {
    if (catalogModalKind === 'position') {
      return {
        title: 'Urus Senarai Jawatan (Admin)',
        description: 'Tambah, sunting atau padam pilihan Jawatan bagi Maklumat Perkhidmatan.',
        tabs: [
          {
            key: 'position',
            label: 'Senarai Jawatan',
            placeholder: 'Contoh: Pensyarah Cemerlang',
            items: positionOptions,
          },
        ],
      };
    }
    if (catalogModalKind === 'grade') {
      return {
        title: 'Urus Senarai Gred (Admin)',
        description:
          'Senarai gred digunakan untuk Gred Hakiki & Gred KUP (TIDAK BERKENAAN ditambah automatik untuk Gred KUP).',
        tabs: [
          {
            key: 'grade',
            label: 'Senarai Gred',
            placeholder: 'Contoh: DG15 / F14',
            items: gradeHakikiOptions,
          },
        ],
      };
    }
    if (catalogModalKind === 'scheme') {
      return {
        title: 'Urus Senarai Skim Perkhidmatan (Admin)',
        description: 'Tambah, sunting atau padam pilihan Skim Perkhidmatan.',
        tabs: [
          {
            key: 'scheme',
            label: 'Skim Perkhidmatan',
            placeholder: 'Contoh: Pegawai Perkhidmatan Pendidikan',
            items: serviceSchemeOptions,
          },
        ],
      };
    }
    return {
      title: 'Urus Senarai Status Perkhidmatan (Admin)',
      description: 'Tambah, sunting atau padam pilihan Status Perkhidmatan.',
      tabs: [
        {
          key: 'status',
          label: 'Status Perkhidmatan',
          placeholder: 'Contoh: Sementara / Sambilan',
          items: serviceStatusOptions,
        },
      ],
    };
  }, [
    catalogModalKind,
    positionOptions,
    gradeHakikiOptions,
    serviceSchemeOptions,
    serviceStatusOptions,
  ]);

  if (loading && activeTab === 'records') {
    return (
      <div className="space-y-4">
        <div className="h-32 bg-white border border-slate-200 rounded-xl animate-pulse" />
        <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  const hasGoogleLinked = firebaseUser?.providerData.some((p) => p.providerId === 'google.com');

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <UserCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">Profil Pegawai</h1>
              <p className="text-xs text-slate-500 mt-1">
                Maklumat peribadi, perkhidmatan, organisasi serta gambar rasmi pegawai IAB.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canSwitchStaff && userAccount && (profiles.length > 0 || Boolean(userAccount.staffId)) && (
              <StaffScopeSelector
                userAccount={userAccount}
                profiles={profiles}
                organizations={organizations}
                departments={departments}
                selectedStaffId={effectiveStaffId}
                onSelectStaffId={(nextId) => {
                  setSelectedStaffId(nextId);
                  setActiveTab('records');
                  if (targetStaffId && nextId !== targetStaffId) {
                    onClearTarget?.();
                  }
                }}
              />
            )}
          </div>
        </div>

        <AnalyticsTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          recordsLabel="Rekod Profil Pegawai"
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' && userAccount ? (
        <StaffProfileAnalyticsView
          userAccount={userAccount}
          profiles={profiles}
          organizations={organizations}
          departments={departments}
          onSelectStaff={(sid) => {
            setSelectedStaffId(sid);
            setActiveTab('records');
          }}
        />
      ) : (
        <>

      {targetStaffId && effectiveStaffId === targetStaffId && !isOwnProfile && onClearTarget && (
        <div className="flex items-center justify-between bg-[#0B1F3B] text-white px-4 py-3 rounded-xl text-xs">
          <span>
            Sedang memaparkan profil pegawai: <strong>{fullName || targetStaffId}</strong> ({targetStaffId})
          </span>
          <button
            type="button"
            onClick={() => {
              setSelectedStaffId(userAccount?.staffId || '');
              onClearTarget();
            }}
            className="px-3 py-1 bg-white/15 hover:bg-white/25 rounded-md font-semibold"
          >
            Kembali ke Profil Saya
          </button>
        </div>
      )}

      {/* Top Profile Summary & Completion Progress */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="flex items-center gap-4 min-w-0">
          <DriveImage
            driveFileId={photo?.displayDriveFileId || profile?.photoDisplayUrl || activeProfileStub?.photoDisplayUrl}
            fullName={fullName || 'Pegawai IAB'}
            className="w-20 h-20 rounded-xl"
          />
          <div className="min-w-0 space-y-1">
            <h2 className="text-xl font-bold text-[#0B1F3B] truncate">
              {fullName || 'Profil Pegawai Baharu'}
            </h2>
            <p className="text-sm text-slate-600 truncate">
              {position || 'Jawatan belum diisi'}
              {grade ? ` (Hakiki: ${grade}${kupGrade && kupGrade !== 'TIDAK BERKENAAN' ? ` | KUP: ${kupGrade}` : ''})` : ''} · {selectedDept?.name || profile?.departmentName || 'Jabatan belum ditetapkan'}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-mono-tabular">{effectiveStaffId}</span>
              <span aria-hidden="true">·</span>
              <span>{officialEmail}</span>
              {isOwnProfile && !hasGoogleLinked && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => linkGoogleProviderToCurrentUser().then(() => showToast('success', 'Akaun Google berjaya dipautkan.')).catch((e) => showToast('error', e.message))}
                    className="inline-flex items-center gap-1 text-[#0B1F3B] font-semibold underline hover:text-[#9D741E]"
                  >
                    <Link2 className="w-3 h-3" /> Pautkan Google Sign-In
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Completion Meter & Mode Controls */}
        <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-4 shrink-0">
          <div className="w-full sm:w-64">
            <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
              <span className="text-slate-600">Kelengkapan Profil</span>
              <span className="font-mono-tabular text-[#0B1F3B]">{liveCompletion.completionPercent}%</span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#C69738] transition-all duration-300"
                style={{ width: `${liveCompletion.completionPercent}%` }}
              />
            </div>
            {liveCompletion.missingSections.length > 0 && (
              <p className="text-[11px] text-amber-700 mt-1.5">
                Belum lengkap: {liveCompletion.missingSections.slice(0, 3).join(', ')}
                {liveCompletion.missingSections.length > 3
                  ? ` (+${liveCompletion.missingSections.length - 3} lagi)`
                  : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] text-slate-500 font-mono-tabular">
              Kemaskini: {formatKemaskiniTimestamp(profileUpdatedAt) || '-'}
            </span>
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg shadow-sm"
              >
                <Edit3 className="w-3.5 h-3.5" /> Kemas Kini
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Section Header Bar & Muat Naik Gambar Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <span className="px-3.5 py-2 text-xs font-semibold rounded-lg border bg-[#0B1F3B] text-white border-[#0B1F3B] whitespace-nowrap shrink-0">
            A–C. Biodata, Perkhidmatan &amp; Organisasi
          </span>
          {canEdit && (
            <button
              type="button"
              onClick={() => setPhotoModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border bg-white text-[#0B1F3B] border-slate-200 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Camera className="w-3.5 h-3.5" />
              Muat Naik Gambar
            </button>
          )}
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[11px] text-slate-500">
            {userAccount?.role === 'L4' || userAccount?.role === 'L5'
              ? 'Kelulusan Akademik, Pengalaman Mengajar & Kompetensi boleh diakses terus melalui menu sisi.'
              : 'Kelulusan Akademik, Pengalaman Mengajar, Fungsi 1–6 & Kompetensi boleh diakses terus melalui menu sisi.'}
          </p>
        </div>
      </div>

      {/* Read-only Profile View Card (A-C) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-8">
        <div>
          <h3 className="text-base font-bold text-[#0B1F3B] mb-1">A. Maklumat Peribadi</h3>
          <p className="text-xs text-slate-500 mb-4">
            Maklumat sensitif (no. telefon &amp; no. KP) diasingkan ke storan PII terhad dan hanya boleh dilihat oleh pemilik, Ketua Jabatan/Pusat dalam skop, dan Admin.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Penuh *</label>
              <input
                type="text"
                disabled
                value={fullName}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Emel Rasmi *</label>
              <input
                type="email"
                disabled
                value={officialEmail}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nombor Telefon</label>
              <input
                type="text"
                disabled
                value={phone}
                placeholder="01X-XXXXXXX"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jantina <span className="text-red-500">*</span>
              </label>
              <select
                disabled
                value={gender}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              >
                <option value="">-- Pilih --</option>
                <option value="Lelaki">Lelaki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                No. Kad Pengenalan (Akses Terhad)
              </label>
              <input
                type="text"
                disabled
                value={icNumber}
                placeholder="Pilihan / Jika diperlukan"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Maklumat Hubungan Lain</label>
              <input
                type="text"
                disabled
                value={altContact}
                placeholder="Sambungan pejabat / Bilik"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-6">
          <h3 className="text-base font-bold text-[#0B1F3B] mb-4">B. Maklumat Perkhidmatan</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Jawatan <span className="text-red-500">*</span>
                </label>
                {userAccount?.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('position')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                  >
                    <Settings className="w-3 h-3" /> Edit (Admin)
                  </button>
                )}
              </div>
              <select
                disabled
                value={position}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
              >
                <option value="">-- Pilih Jawatan --</option>
                {position && !positionOptions.includes(position) && (
                  <option value={position}>{position}</option>
                )}
                {positionOptions.map((pos) => (
                  <option key={pos} value={pos}>
                    {pos}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Gred Hakiki <span className="text-red-500">*</span>
                </label>
                {userAccount?.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('grade')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                  >
                    <Settings className="w-3 h-3" /> Edit (Admin)
                  </button>
                )}
              </div>
              <select
                disabled
                value={grade}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
              >
                <option value="">-- Pilih Gred Hakiki --</option>
                {grade && !gradeHakikiOptions.includes(grade) && (
                  <option value={grade}>{grade}</option>
                )}
                {gradeHakikiOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gred KUP</label>
              <select
                disabled
                value={kupGrade}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
              >
                {kupGrade && !gradeKupOptions.includes(kupGrade) && (
                  <option value={kupGrade}>{kupGrade}</option>
                )}
                {gradeKupOptions.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Skim Perkhidmatan <span className="text-red-500">*</span>
                </label>
                {userAccount?.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('scheme')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                  >
                    <Settings className="w-3 h-3" /> Edit (Admin)
                  </button>
                )}
              </div>
              <select
                disabled
                value={scheme}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
              >
                <option value="">-- Pilih Skim Perkhidmatan --</option>
                {scheme && !serviceSchemeOptions.includes(scheme) && (
                  <option value={scheme}>{scheme}</option>
                )}
                {serviceSchemeOptions.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tarikh Lantikan Pertama <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                disabled
                value={appointmentDate}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Status Perkhidmatan <span className="text-red-500">*</span>
                </label>
                {userAccount?.isAdmin && (
                  <button
                    type="button"
                    onClick={() => setCatalogModalKind('status')}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                  >
                    <Settings className="w-3 h-3" /> Edit (Admin)
                  </button>
                )}
              </div>
              <select
                disabled
                value={serviceStatus}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
              >
                <option value="">-- Pilih Status Perkhidmatan --</option>
                {serviceStatus && !serviceStatusOptions.includes(serviceStatus) && (
                  <option value={serviceStatus}>{serviceStatus}</option>
                )}
                {serviceStatusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pengalaman Perkhidmatan (Tahun)
              </label>
              <input
                type="number"
                readOnly
                disabled
                value={appointmentDate ? computeYearsOfService(appointmentDate) : yearsOfService}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100 text-slate-700 cursor-not-allowed font-mono-tabular"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Dikira secara automatik berdasarkan Tarikh Lantikan Pertama.
              </p>
            </div>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-6">
          <h3 className="text-base font-bold text-[#0B1F3B] mb-4">C. Maklumat Organisasi</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Pusat</label>
              <select
                disabled
                value={centerId}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              >
                <option value="">-- Pilih Pusat --</option>
                {organizations.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jabatan {position.trim() !== 'Ketua Pusat' && <span className="text-red-500">*</span>}
              </label>
              {position.trim() === 'Ketua Pusat' ? (
                <input
                  type="text"
                  disabled
                  value="TIDAK BERKENAAN"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-not-allowed"
                />
              ) : (
                <select
                  disabled
                  value={departmentId}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                >
                  <option value="">-- Pilih Jabatan --</option>
                  {filteredDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
              <input
                type="text"
                disabled
                value={unit}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jawatan Organisasi</label>
              <input
                type="text"
                disabled
                value={orgPosition}
                placeholder="Contoh: Penyelaras Program"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ketua Pusat</label>
              <input
                type="text"
                disabled
                value={resolvedHeadOfCenter}
                className="w-full px-3 py-2 text-sm border border-blue-200 rounded-lg bg-blue-50 text-slate-800 font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ketua Jabatan</label>
              <input
                type="text"
                disabled
                value={resolvedHeadOfDepartment}
                className="w-full px-3 py-2 text-sm border border-blue-200 rounded-lg bg-blue-50 text-slate-800 font-semibold"
              />
            </div>
          </div>
        </div>
      </div>
        </>
      )}

      {/* Popup Modal for Updating Staff Profile */}
      {editModalOpen && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-xl border border-slate-200 max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-6 py-4 bg-[#0B1F3B] text-white flex items-center justify-between shrink-0">
              <div>
                <h2 className="text-base font-bold">Kemas Kini Profil Pegawai</h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  A. Maklumat Peribadi, B. Maklumat Perkhidmatan &amp; C. Maklumat Organisasi
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  loadBundle();
                  setEditModalOpen(false);
                }}
                className="p-1.5 text-slate-300 hover:text-white rounded-lg"
                aria-label="Tutup borang kemas kini profil"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-8">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3B] mb-1">A. Maklumat Peribadi</h3>
                <p className="text-xs text-slate-500 mb-4">
                  Maklumat sensitif (no. telefon &amp; no. KP) diasingkan ke storan PII terhad dan hanya boleh dilihat oleh pemilik, Ketua Jabatan/Pusat dalam skop, dan Admin.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Penuh *</label>
                    <input
                      type="text"
                      disabled={saving}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Emel Rasmi *</label>
                    <input
                      type="email"
                      disabled={saving || !userAccount?.isAdmin}
                      value={officialEmail}
                      onChange={(e) => setOfficialEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                    {!userAccount?.isAdmin && (
                      <p className="text-[11px] text-slate-500 mt-1">
                        Emel rasmi dipautkan secara unik kepada akaun log masuk Google anda.
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombor Telefon</label>
                    <input
                      type="text"
                      disabled={saving}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01X-XXXXXXX"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Jantina <span className="text-red-500">*</span>
                    </label>
                    <select
                      disabled={saving}
                      value={gender}
                      onChange={(e) => setGender(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    >
                      <option value="">-- Pilih --</option>
                      <option value="Lelaki">Lelaki</option>
                      <option value="Perempuan">Perempuan</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      No. Kad Pengenalan (Akses Terhad)
                    </label>
                    <input
                      type="text"
                      disabled={saving}
                      value={icNumber}
                      onChange={(e) => setIcNumber(e.target.value)}
                      placeholder="Pilihan / Jika diperlukan"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Maklumat Hubungan Lain</label>
                    <input
                      type="text"
                      disabled={saving}
                      value={altContact}
                      onChange={(e) => setAltContact(e.target.value)}
                      placeholder="Sambungan pejabat / Bilik"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-6">
                <h3 className="text-base font-bold text-[#0B1F3B] mb-4">B. Maklumat Perkhidmatan</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Jawatan <span className="text-red-500">*</span>
                      </label>
                      {userAccount?.isAdmin && (
                        <button
                          type="button"
                          onClick={() => setCatalogModalKind('position')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                        >
                          <Settings className="w-3 h-3" /> Edit (Admin)
                        </button>
                      )}
                    </div>
                    <select
                      disabled={saving}
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value="">-- Pilih Jawatan --</option>
                      {position && !positionOptions.includes(position) && (
                        <option value={position}>{position}</option>
                      )}
                      {positionOptions.map((pos) => (
                        <option key={pos} value={pos}>
                          {pos}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Gred Hakiki <span className="text-red-500">*</span>
                      </label>
                      {userAccount?.isAdmin && (
                        <button
                          type="button"
                          onClick={() => setCatalogModalKind('grade')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                        >
                          <Settings className="w-3 h-3" /> Edit (Admin)
                        </button>
                      )}
                    </div>
                    <select
                      disabled={saving}
                      value={grade}
                      onChange={(e) => setGrade(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value="">-- Pilih Gred Hakiki --</option>
                      {grade && !gradeHakikiOptions.includes(grade) && (
                        <option value={grade}>{grade}</option>
                      )}
                      {gradeHakikiOptions.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">Gred KUP</label>
                      {userAccount?.isAdmin && (
                        <button
                          type="button"
                          onClick={() => setCatalogModalKind('grade')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                        >
                          <Settings className="w-3 h-3" /> Edit (Admin)
                        </button>
                      )}
                    </div>
                    <select
                      disabled={saving}
                      value={kupGrade}
                      onChange={(e) => setKupGrade(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      {kupGrade && !gradeKupOptions.includes(kupGrade) && (
                        <option value={kupGrade}>{kupGrade}</option>
                      )}
                      {gradeKupOptions.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Skim Perkhidmatan <span className="text-red-500">*</span>
                      </label>
                      {userAccount?.isAdmin && (
                        <button
                          type="button"
                          onClick={() => setCatalogModalKind('scheme')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                        >
                          <Settings className="w-3 h-3" /> Edit (Admin)
                        </button>
                      )}
                    </div>
                    <select
                      disabled={saving}
                      value={scheme}
                      onChange={(e) => setScheme(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value="">-- Pilih Skim Perkhidmatan --</option>
                      {scheme && !serviceSchemeOptions.includes(scheme) && (
                        <option value={scheme}>{scheme}</option>
                      )}
                      {serviceSchemeOptions.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tarikh Lantikan Pertama <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      disabled={saving}
                      value={appointmentDate}
                      onChange={(e) => {
                        const val = e.target.value;
                        setAppointmentDate(val);
                        setYearsOfService(computeYearsOfService(val));
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        Status Perkhidmatan <span className="text-red-500">*</span>
                      </label>
                      {userAccount?.isAdmin && (
                        <button
                          type="button"
                          onClick={() => setCatalogModalKind('status')}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1F3B] hover:underline"
                        >
                          <Settings className="w-3 h-3" /> Edit (Admin)
                        </button>
                      )}
                    </div>
                    <select
                      disabled={saving}
                      value={serviceStatus}
                      onChange={(e) => setServiceStatus(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50"
                    >
                      <option value="">-- Pilih Status Perkhidmatan --</option>
                      {serviceStatus && !serviceStatusOptions.includes(serviceStatus) && (
                        <option value={serviceStatus}>{serviceStatus}</option>
                      )}
                      {serviceStatusOptions.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Pengalaman Perkhidmatan (Tahun)
                    </label>
                    <input
                      type="number"
                      readOnly
                      disabled
                      value={appointmentDate ? computeYearsOfService(appointmentDate) : yearsOfService}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100 text-slate-700 cursor-not-allowed font-mono-tabular"
                    />
                    <p className="text-[11px] text-slate-500 mt-1">
                      Dikira secara automatik berdasarkan Tarikh Lantikan Pertama.
                    </p>
                  </div>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-6">
                <h3 className="text-base font-bold text-[#0B1F3B] mb-4">C. Maklumat Organisasi</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Pusat</label>
                    <select
                      disabled={saving}
                      value={centerId}
                      onChange={(e) => {
                        setCenterId(e.target.value);
                        setDepartmentId('');
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    >
                      <option value="">-- Pilih Pusat --</option>
                      {organizations.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Jabatan {position.trim() !== 'Ketua Pusat' && <span className="text-red-500">*</span>}
                    </label>
                    {position.trim() === 'Ketua Pusat' ? (
                      <input
                        type="text"
                        disabled
                        value="TIDAK BERKENAAN"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-not-allowed"
                      />
                    ) : (
                      <select
                        disabled={saving}
                        value={departmentId}
                        onChange={(e) => setDepartmentId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                      >
                        <option value="">-- Pilih Jabatan --</option>
                        {filteredDepts.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Unit</label>
                    <input
                      type="text"
                      disabled={saving}
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Jawatan Organisasi</label>
                    <input
                      type="text"
                      disabled={saving}
                      value={orgPosition}
                      onChange={(e) => setOrgPosition(e.target.value)}
                      placeholder="Contoh: Penyelaras Program"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ketua Pusat</label>
                    <input
                      type="text"
                      disabled
                      value={resolvedHeadOfCenter}
                      className="w-full px-3 py-2 text-sm border border-blue-200 rounded-lg bg-blue-50 text-slate-800 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Ketua Jabatan</label>
                    <input
                      type="text"
                      disabled
                      value={resolvedHeadOfDepartment}
                      className="w-full px-3 py-2 text-sm border border-blue-200 rounded-lg bg-blue-50 text-slate-800 font-semibold"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  loadBundle();
                  setEditModalOpen(false);
                }}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Menyimpan...' : 'Simpan Profil'}
              </button>
            </div>
          </div>
        </div>
      )}

      <PhotoEditorModal
        open={photoModalOpen}
        staffId={effectiveStaffId}
        staffName={fullName || userAccount?.displayName || ''}
        staffEmail={officialEmail || userAccount?.email || ''}
        uid={
          userAccount && (!userAccount.isAdmin || userAccount.staffId === effectiveStaffId)
            ? userAccount.uid
            : profile?.uid || userAccount?.uid || ''
        }
        centerId={centerId}
        departmentId={departmentId}
        existingPhoto={photo}
        onClose={() => setPhotoModalOpen(false)}
        onSaved={loadBundle}
      />

      {userAccount?.isAdmin && (
        <AdminCatalogModal
          open={Boolean(catalogModalKind)}
          title={catalogModalConfig.title}
          description={catalogModalConfig.description}
          tabs={catalogModalConfig.tabs}
          saving={savingCatalog}
          onClose={() => setCatalogModalKind(null)}
          onSave={handleSaveCatalogModal}
        />
      )}
    </div>
  );
};
