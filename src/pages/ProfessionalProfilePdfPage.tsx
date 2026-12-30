import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronDown, ChevronUp, Download, Eye, FileText, SlidersHorizontal, X } from 'lucide-react';
import { DriveImage } from '../components/DriveImage';
import { PdfPreviewViewer } from '../components/PdfPreviewViewer';
import { StaffScopeSelector, filterScopedProfilesForViewer } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import {
  formatApproxYearsDisplay,
  formatOrganizationWithState,
  getIabCertDisplayLabel,
  getProgramEvaluationRating,
  sortPublicationsDefault,
  sortQualificationsHighestFirst,
} from '../lib/constants';
import { fetchCachedDriveImageUrl } from '../services/apiClient';
import { getStaffProfileBundle } from '../services/firestoreService';
import {
  ALL_CV_SECTION_IDS,
  CV_SECTION_OPTIONS,
  CvSectionId,
  formatOrgTitleCase,
  generateProfessionalProfilePdf,
  isIgnoredCvValue,
} from '../utils/pdfGenerator';
import { generateProfessionalProfileDocx } from '../utils/docxGenerator';
import type {
  AttendedCourseRecord,
  Certificate,
  CompetencyRecord,
  Department,
  DigitalExpertiseRecord,
  ExpertiseRecord,
  ExternalContributionRecord,
  IabCompetencyRecord,
  OrganizationCenter,
  Publication,
  Qualification,
  ServiceHistoryRecord,
  StaffAchievementsRecord,
  StaffFunctionsRecord,
  StaffPrivatePII,
  StaffProfile,
  TeachingExperienceRecord,
} from '../types/iab';

interface ProfessionalProfilePdfPageProps {
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  initialStaffId?: string | null;
}

export const ProfessionalProfilePdfPage: React.FC<ProfessionalProfilePdfPageProps> = ({
  profiles,
  organizations = [],
  departments = [],
  initialStaffId,
}) => {
  const { userAccount } = useAuth();
  const { showToast } = useToast();
  const currentYear = String(new Date().getFullYear());

  const canSelectOthers =
    Boolean(userAccount?.isAdmin) || userAccount?.role === 'L1' || userAccount?.role === 'L2';

  const selectableProfiles = useMemo(
    () => filterScopedProfilesForViewer(profiles, userAccount),
    [profiles, userAccount]
  );

  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    initialStaffId || userAccount?.staffId || selectableProfiles[0]?.staffId || ''
  );
  const [selectedYear, setSelectedYear] = useState<string>(currentYear);
  const [selectedSections, setSelectedSections] = useState<CvSectionId[]>(ALL_CV_SECTION_IDS);
  const [showSectionFilter, setShowSectionFilter] = useState<boolean>(false);

  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generatingDocx, setGeneratingDocx] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewFileName, setPreviewFileName] = useState<string>('CV.pdf');
  const [cachedPhotoDataUrl, setCachedPhotoDataUrl] = useState<string | null>(null);
  const [bundle, setBundle] = useState<{
    profile: StaffProfile | null;
    pii: StaffPrivatePII | null;
    qualifications: Qualification[];
    expertise: ExpertiseRecord | null;
    competencies: CompetencyRecord | null;
    digitalExpertise?: DigitalExpertiseRecord | null;
    iabCompetencies?: IabCompetencyRecord | null;
    staffFunctions?: StaffFunctionsRecord | null;
    staffAchievements?: StaffAchievementsRecord | null;
    teachingExperience?: TeachingExperienceRecord | null;
    externalContributions?: ExternalContributionRecord[];
    attendedCourses?: AttendedCourseRecord[];
    serviceHistory?: ServiceHistoryRecord[];
    publications: Publication[];
    certificates: Certificate[];
  } | null>(null);

  useEffect(() => {
    if (initialStaffId) setSelectedStaffId(initialStaffId);
  }, [initialStaffId]);

  useEffect(() => {
    if (initialStaffId) return;
    if (
      selectableProfiles.length > 0 &&
      (!selectedStaffId || !selectableProfiles.some((sp) => sp.staffId === selectedStaffId))
    ) {
      setSelectedStaffId(selectableProfiles[0].staffId);
    }
  }, [initialStaffId, selectableProfiles, selectedStaffId]);

  useEffect(() => {
    if (!selectedStaffId || !userAccount) return;
    setLoading(true);
    getStaffProfileBundle(selectedStaffId, userAccount)
      .then((res) => setBundle(res))
      .catch((err) => showToast('error', err?.message || 'Gagal memuatkan data profil.'))
      .finally(() => setLoading(false));
  }, [selectedStaffId, userAccount?.uid]);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) {
        URL.revokeObjectURL(previewPdfUrl);
      }
    };
  }, [previewPdfUrl]);

  const selectedSectionsKey = selectedSections.join(',');

  useEffect(() => {
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [selectedStaffId, selectedYear, selectedSectionsKey]);

  useEffect(() => {
    setCachedPhotoDataUrl(null);
  }, [selectedStaffId]);

  const syncedSelectedProfile = useMemo(
    () => selectableProfiles.find((sp) => sp.staffId === selectedStaffId) || null,
    [selectableProfiles, selectedStaffId]
  );

  const prefetchedPhotoId = bundle?.profile?.photoDisplayUrl || syncedSelectedProfile?.photoDisplayUrl || '';
  useEffect(() => {
    if (!prefetchedPhotoId) return;
    fetchCachedDriveImageUrl(prefetchedPhotoId).catch(() => {});
  }, [prefetchedPhotoId]);

  const resolvedProfile = useMemo<StaffProfile | null>(() => {
    if (bundle?.profile && syncedSelectedProfile) {
      return {
        ...bundle.profile,
        fullName: syncedSelectedProfile.fullName || bundle.profile.fullName,
        officialEmail: syncedSelectedProfile.officialEmail || bundle.profile.officialEmail,
        role: syncedSelectedProfile.role || bundle.profile.role,
        isLecturer: syncedSelectedProfile.isLecturer,
        centerId: syncedSelectedProfile.centerId,
        centerName: syncedSelectedProfile.centerName || bundle.profile.centerName,
        departmentId: syncedSelectedProfile.departmentId,
        departmentName: syncedSelectedProfile.departmentName || bundle.profile.departmentName,
        headOfCenter: syncedSelectedProfile.headOfCenter || bundle.profile.headOfCenter,
        headOfDepartment: syncedSelectedProfile.headOfDepartment || bundle.profile.headOfDepartment,
        photoDisplayUrl: bundle.profile.photoDisplayUrl || syncedSelectedProfile.photoDisplayUrl,
        status: syncedSelectedProfile.status,
      };
    }
    return bundle?.profile || syncedSelectedProfile || null;
  }, [bundle?.profile, syncedSelectedProfile]);

  const availableYears = useMemo(() => {
    const yearSet = new Set<string>([currentYear]);
    const fnData = bundle?.staffFunctions;
    (fnData?.trainings || []).forEach((t) => t.year && yearSet.add(String(t.year).trim()));
    (fnData?.programManagements || []).forEach((p) => p.year && yearSet.add(String(p.year).trim()));
    (fnData?.consultations || []).forEach((c) => c.year && yearSet.add(String(c.year).trim()));
    (fnData?.npqelSupervisions || []).forEach((n) => n.year && yearSet.add(String(n.year).trim()));
    (fnData?.programEvaluations || []).forEach((e) => e.year && yearSet.add(String(e.year).trim()));
    (fnData?.thinkTankEntries || []).forEach((tk) => tk.year && yearSet.add(String(tk.year).trim()));
    (bundle?.publications || []).forEach((pub) => pub.year && yearSet.add(String(pub.year).trim()));
    (bundle?.externalContributions || []).forEach(
      (ec) => ec.year && yearSet.add(String(ec.year).trim())
    );
    (bundle?.attendedCourses || []).forEach(
      (ac) => ac.year && yearSet.add(String(ac.year).trim())
    );
    return Array.from(yearSet)
      .filter((y) => /^\d{4}$/.test(y))
      .sort((a, b) => Number(b) - Number(a));
  }, [bundle, currentYear]);

  const toggleSection = (id: CvSectionId) => {
    setSelectedSections((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      return [...prev, id].sort((a, b) => a - b);
    });
  };

  const resolvePhotoDataUrl = async (): Promise<string | null> => {
    if (cachedPhotoDataUrl) return cachedPhotoDataUrl;
    if (!resolvedProfile?.photoDisplayUrl) return null;
    try {
      const cachedUrl = await fetchCachedDriveImageUrl(resolvedProfile.photoDisplayUrl);
      const resp = await fetch(cachedUrl);
      const blob = await resp.blob();
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result || ''));
        reader.readAsDataURL(blob);
      });
      if (dataUrl) setCachedPhotoDataUrl(dataUrl);
      return dataUrl || null;
    } catch {
      return null;
    }
  };

  const handlePreviewCv = async () => {
    if (!resolvedProfile || !userAccount) {
      showToast('error', 'Profil pegawai belum disimpan dalam pangkalan data.');
      return;
    }
    if (selectedSections.length === 0) {
      showToast('error', 'Sila pilih sekurang-kurangnya satu bahagian CV sebelum pratonton.');
      return;
    }

    setGenerating(true);
    try {
      const photoDataUrl = await resolvePhotoDataUrl();

      const { blob, fileName } = generateProfessionalProfilePdf(
        {
          profile: resolvedProfile,
          pii: bundle?.pii || null,
          qualifications: bundle?.qualifications || [],
          expertise: bundle?.expertise || null,
          competencies: bundle?.competencies || null,
          digitalExpertise: bundle?.digitalExpertise || null,
          iabCompetencies: bundle?.iabCompetencies,
          staffFunctions: bundle?.staffFunctions,
          staffAchievements: bundle?.staffAchievements,
          teachingExperience: bundle?.teachingExperience,
          externalContributions: bundle?.externalContributions || [],
          attendedCourses: bundle?.attendedCourses || [],
          serviceHistory: bundle?.serviceHistory || [],
          publications: bundle?.publications || [],
          certificates: bundle?.certificates || [],
          photoDataUrl,
        },
        'lengkap',
        selectedYear,
        selectedSections
      );

      const url = URL.createObjectURL(blob);
      setPreviewFileName(fileName);
      setPreviewPdfUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menjana pratonton CV.';
      showToast('error', msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPreviewPdf = () => {
    if (!previewPdfUrl) return;
    const a = document.createElement('a');
    a.href = previewPdfUrl;
    a.download = previewFileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast('success', 'Curriculum Vitae (CV) PDF berjaya dimuat turun.');
  };

  const handleDownloadPreviewDocx = async () => {
    if (!resolvedProfile || !userAccount) {
      showToast('error', 'Profil pegawai belum disimpan dalam pangkalan data.');
      return;
    }
    if (selectedSections.length === 0) {
      showToast('error', 'Sila pilih sekurang-kurangnya satu bahagian CV sebelum muat turun.');
      return;
    }

    setGeneratingDocx(true);
    try {
      const photoDataUrl = await resolvePhotoDataUrl();
      const { blob, fileName } = await generateProfessionalProfileDocx(
        {
          profile: resolvedProfile,
          pii: bundle?.pii || null,
          qualifications: bundle?.qualifications || [],
          expertise: bundle?.expertise || null,
          competencies: bundle?.competencies || null,
          digitalExpertise: bundle?.digitalExpertise || null,
          iabCompetencies: bundle?.iabCompetencies,
          staffFunctions: bundle?.staffFunctions,
          staffAchievements: bundle?.staffAchievements,
          teachingExperience: bundle?.teachingExperience,
          externalContributions: bundle?.externalContributions || [],
          attendedCourses: bundle?.attendedCourses || [],
          serviceHistory: bundle?.serviceHistory || [],
          publications: bundle?.publications || [],
          certificates: bundle?.certificates || [],
          photoDataUrl,
        },
        selectedYear,
        selectedSections
      );

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('success', 'Curriculum Vitae (CV) DOCX berjaya dimuat turun.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Gagal menjana fail CV DOCX.';
      showToast('error', msg);
    } finally {
      setGeneratingDocx(false);
    }
  };

  const handleClosePreviewModal = () => {
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const todayFormatted = useMemo(
    () =>
      new Date().toLocaleDateString('ms-MY', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const yearMatches = (yearVal: string | undefined | null) =>
    selectedYear === 'ALL' || String(yearVal || '').trim() === selectedYear;

  const yearSuffix = selectedYear !== 'ALL' ? ` (Tahun ${selectedYear})` : '';

  const p = resolvedProfile;
  const pii = bundle?.pii;
  const sortedQuals = sortQualificationsHighestFirst(bundle?.qualifications || []);
  const sortedPubs = sortPublicationsDefault(bundle?.publications || []);
  const researchPubs = sortedPubs
    .filter((pub) => pub.type === 'Penyelidikan')
    .filter((pub) => yearMatches(pub.year));
  const publicationPubs = sortedPubs
    .filter((pub) => pub.type !== 'Penyelidikan')
    .filter((pub) => yearMatches(pub.year));

  const compItems = bundle?.competencies?.items || [];
  const digitalExpertiseEntries = bundle?.digitalExpertise?.entries || [];

  const iabCerts = bundle?.iabCompetencies?.certifications || [];
  const iabCertsAda = iabCerts.filter((c) => c.status === 'Ada');
  const iabModules = bundle?.iabCompetencies?.modules || [];

  const iabTeaching =
    bundle?.teachingExperience?.iabTeachingList || bundle?.expertise?.iabTeachingList || [];
  const schoolTeaching =
    bundle?.teachingExperience?.schoolTeachingList || bundle?.expertise?.schoolTeachingList || [];
  const extTeaching =
    bundle?.teachingExperience?.externalTeachingList ||
    bundle?.expertise?.externalTeachingList ||
    [];

  const fn = bundle?.staffFunctions;
  const trainings = (fn?.trainings || []).filter((t) => yearMatches(t.year));
  const programManagements = (fn?.programManagements || []).filter((pg) => yearMatches(pg.year));
  const fungsi1Items = [
    ...trainings.map((t) => ({ id: `tr-${t.id}`, name: t.moduleName, role: t.role, year: t.year })),
    ...programManagements.map((pg) => ({
      id: `pm-${pg.id}`,
      name: pg.programName,
      role: pg.role,
      year: pg.year,
    })),
  ];
  const consultations = (fn?.consultations || []).filter((c) => yearMatches(c.year));
  const npqelSupervisions = (fn?.npqelSupervisions || []).filter((n) => yearMatches(n.year));
  const programEvaluations = (fn?.programEvaluations || []).filter((ev) => yearMatches(ev.year));
  const fungsi5Items = [
    ...npqelSupervisions.map((n) => ({
      id: `npqel-${n.id}`,
      type: 'Penyeliaan NPQEL',
      item: `${n.participantName} (Kelas ${n.participantClass})`,
      detail: 'Penyelia',
      year: n.year,
    })),
    ...programEvaluations.map((ev) => ({
      id: `eval-${ev.id}`,
      type: 'Penilaian Program',
      item: ev.programName,
      detail: `${ev.role} · Skor ${ev.score}% (${getProgramEvaluationRating(ev.score)})`,
      year: ev.year,
    })),
  ];
  const thinkTankEntries = (fn?.thinkTankEntries || []).filter((tk) => yearMatches(tk.year));

  const ach = bundle?.staffAchievements;
  const apcAwards = ach?.apcAwards || [];
  const innovations = ach?.innovations || [];
  const otherAchievements = ach?.otherAchievements || [];
  const achievementRows = [
    ...apcAwards.map((a) => ({
      id: `apc-${a.id}`,
      category: 'Anugerah APC',
      title: a.awardName,
      detail: '-',
      year: a.year,
    })),
    ...innovations.map((inv) => ({
      id: `inv-${inv.id}`,
      category: `Inovasi (${inv.innovationType})`,
      title: inv.projectName,
      detail: `${inv.role} · Peringkat ${inv.level}${inv.recognition ? ` · ${inv.recognition}` : ''}`,
      year: inv.year,
    })),
    ...otherAchievements.map((o) => ({
      id: `oth-${o.id}`,
      category: o.achievementType,
      title: o.title,
      detail: `${o.role}${o.organization ? ` · ${o.organization}` : ''} (Peringkat ${o.level})${
        o.impact ? ` · Impak: ${o.impact}` : ''
      }`,
      year: o.dateOrYear,
    })),
  ];

  const externalContributions = (bundle?.externalContributions || []).filter((ec) =>
    yearMatches(ec.year)
  );
  const attendedCourses = (bundle?.attendedCourses || []).filter((ac) => yearMatches(ac.year));
  const serviceHistory = useMemo(
    () =>
      [...(bundle?.serviceHistory || [])]
        .filter((sh) => sh.status !== 'archived')
        .sort((a, b) => {
          const endDiff = Number(b.endYear || 0) - Number(a.endYear || 0);
          if (endDiff !== 0) return endDiff;
          return Number(b.startYear || 0) - Number(a.startYear || 0);
        }),
    [bundle?.serviceHistory]
  );

  const profileInfoItems = p
    ? [
        { label: 'Nama Penuh', value: p.fullName },
        { label: 'Emel Rasmi', value: p.officialEmail },
        { label: 'Nombor Telefon', value: pii?.phone, mono: true },
        { label: 'Jantina', value: pii?.gender },
        { label: 'No. Kad Pengenalan', value: pii?.icNumber, mono: true },
        { label: 'Maklumat Hubungan Lain', value: pii?.altContact },
        { label: 'Jawatan', value: p.position },
        { label: 'Gred Hakiki', value: p.grade, mono: true },
        { label: 'Gred KUP', value: p.kupGrade, mono: true },
        { label: 'Skim Perkhidmatan', value: p.scheme },
        { label: 'Tarikh Lantikan Pertama', value: pii?.appointmentDate, mono: true },
        { label: 'Status Perkhidmatan', value: pii?.serviceStatus },
        {
          label: 'Pengalaman Perkhidmatan',
          value:
            pii && (Boolean(pii.appointmentDate) || (pii.yearsOfService ?? 0) > 0)
              ? `${pii.yearsOfService ?? 0} tahun`
              : '',
          mono: true,
        },
        { label: 'Pusat', value: p.centerName },
        { label: 'Jabatan', value: p.departmentName },
        { label: 'Unit', value: p.unit },
        { label: 'Jawatan Organisasi', value: p.orgPosition },
        { label: 'Ketua Pusat', value: p.headOfCenter },
        { label: 'Ketua Jabatan', value: p.headOfDepartment },
      ].filter((item) => !isIgnoredCvValue(item.value))
    : [];

  const mastheadSubtitleParts = p
    ? [
        !isIgnoredCvValue(p.position) ? p.position : '',
        !isIgnoredCvValue(p.grade) ? `Gred: ${p.grade}` : '',
        !isIgnoredCvValue(p.kupGrade) ? `KUP: ${p.kupGrade}` : '',
      ].filter(Boolean)
    : [];

  const deptFormatted =
    p && !isIgnoredCvValue(p.departmentName) ? formatOrgTitleCase(p.departmentName) : '';
  const centerFormatted =
    p && !isIgnoredCvValue(p.centerName) ? formatOrgTitleCase(p.centerName) : '';

  const mastheadContactParts = p
    ? [
        !isIgnoredCvValue(p.officialEmail) ? `Emel Rasmi: ${p.officialEmail}` : '',
        !isIgnoredCvValue(pii?.phone) ? `Tel: ${pii?.phone}` : '',
      ].filter(Boolean)
    : [];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-[#0B1F3B]">Curriculum Vitae (CV)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pratonton dan muat turun Curriculum Vitae (CV) bersepadu dalam format PDF atau DOCX mengikut bahagian yang ditapis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {canSelectOthers && userAccount && (
              <StaffScopeSelector
                userAccount={userAccount}
                profiles={selectableProfiles}
                organizations={organizations}
                departments={departments}
                selectedStaffId={selectedStaffId}
                onSelectStaffId={setSelectedStaffId}
              />
            )}

            <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#0B1F3B] shrink-0" />
              <label htmlFor="cv-year-filter" className="text-xs font-semibold text-slate-600">
                Tahun (Fungsi, Kursus Dihadiri &amp; Sumbangan Luar):
              </label>
              <select
                id="cv-year-filter"
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                className="text-xs font-semibold text-[#0B1F3B] bg-transparent focus:outline-none cursor-pointer"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
                <option value="ALL">Semua Tahun</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowSectionFilter((prev) => !prev)}
              aria-expanded={showSectionFilter}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                showSectionFilter
                  ? 'bg-[#0B1F3B]/5 border-[#0B1F3B]/40 text-[#0B1F3B]'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#0B1F3B]" />
              <span>
                Tapis Bahagian ({selectedSections.length}/{CV_SECTION_OPTIONS.length})
              </span>
              {showSectionFilter ? (
                <ChevronUp className="w-3.5 h-3.5 text-slate-500" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              )}
            </button>

            <button
              type="button"
              onClick={handlePreviewCv}
              disabled={generating || !p || selectedSections.length === 0}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
            >
              <Eye className="w-3.5 h-3.5" />
              {generating ? 'Menjana Pratonton...' : 'Preview CV'}
            </button>
          </div>
        </div>

        {/* Penapis Bahagian CV untuk Semua Pengguna (disembunyikan secara lalai) */}
        {showSectionFilter && (
          <div className="pt-4 border-t border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#0B1F3B]">
                  Tapis Bahagian CV Untuk Dipaparkan ({selectedSections.length} / {CV_SECTION_OPTIONS.length} dipilih)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Tandakan bahagian yang ingin dipaparkan dalam paparan langsung, Preview CV serta muat turun PDF / DOCX.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSections(ALL_CV_SECTION_IDS)}
                  className="px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                >
                  Pilih Semua
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSections([])}
                  className="px-2.5 py-1 text-[11px] font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
                >
                  Nyahpilih Semua
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {CV_SECTION_OPTIONS.map((sec) => {
                const checked = selectedSections.includes(sec.id);
                return (
                  <label
                    key={sec.id}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#0B1F3B]/5 border-[#0B1F3B]/30 text-[#0B1F3B] font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSection(sec.id)}
                      className="rounded border-slate-300 text-[#0B1F3B] focus:ring-[#0B1F3B]"
                    />
                    <span className="truncate">{sec.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Live Document View (Selaras dengan Preview CV PDF) */}
      {loading ? (
        <div className="h-96 bg-white border border-slate-200 rounded-xl animate-pulse" />
      ) : !p ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <FileText className="w-8 h-8 text-slate-400 mx-auto mb-2" />
          <p className="text-sm font-semibold text-[#0B1F3B]">Rekod profil pegawai belum wujud</p>
          <p className="text-xs text-slate-500 mt-1">
            Sila lengkapkan dan simpan Profil Pegawai terlebih dahulu sebelum menjana Curriculum Vitae (CV).
          </p>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl max-w-4xl mx-auto overflow-hidden shadow-sm">
          {/* Header Banner: CURRICULUM VITAE (CV) sahaja */}
          <div className="bg-[#0B1F3B] text-white px-8 py-5 border-b-2 border-[#C69738] flex flex-wrap items-center justify-between gap-4">
            <h3 className="text-xl font-extrabold tracking-tight">CURRICULUM VITAE (CV)</h3>
            <div className="text-right">
              <p className="text-[11px] text-slate-300 uppercase tracking-wider">Tarikh</p>
              <p className="text-xs font-semibold text-white mt-0.5">{todayFormatted}</p>
            </div>
          </div>

          <div className="p-8 space-y-8 text-xs">
            {/* Bio Identity Masthead */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-slate-200">
              <div className="space-y-1.5 min-w-0">
                <h4 className="text-2xl font-extrabold text-[#0B1F3B] tracking-tight">
                  {!isIgnoredCvValue(p.fullName) ? p.fullName : 'Pegawai IAB'}
                </h4>
                {mastheadSubtitleParts.length > 0 && (
                  <p className="text-sm text-slate-800 font-semibold">
                    {mastheadSubtitleParts.join(' · ')}
                  </p>
                )}
                {deptFormatted && <p className="text-slate-700 font-medium">{deptFormatted}</p>}
                {centerFormatted && (
                  <p className="text-slate-700 font-medium">{centerFormatted}</p>
                )}
                <p className="text-slate-700 font-medium">Institut Aminuddin Baki</p>
                {mastheadContactParts.length > 0 && (
                  <p className="text-slate-500 pt-1">{mastheadContactParts.join(' · ')}</p>
                )}
              </div>
              <DriveImage
                driveFileId={p.photoDisplayUrl}
                fullName={p.fullName}
                className="w-28 h-28 rounded-xl border border-slate-200 shrink-0"
              />
            </div>

            <div className="space-y-8">
              {selectedSections.length === 0 && (
                <div className="p-6 text-center bg-slate-50 border border-dashed border-slate-300 rounded-lg text-xs text-slate-600">
                  Tiada bahagian dipilih. Sila tandakan sekurang-kurangnya satu bahagian CV pada penapis di atas.
                </div>
              )}

              {/* 1. PROFIL PEGAWAI */}
              {selectedSections.includes(1) && (
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  1. Profil Pegawai
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-64">Perkara</th>
                        <th className="py-2.5 px-3">MAKLUMAT PERIBADI</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {profileInfoItems.length > 0 ? (
                        profileInfoItems.map((item) => (
                          <tr key={item.label}>
                            <td className="py-2 px-3 font-semibold text-slate-600 bg-slate-50/50">
                              {item.label}
                            </td>
                            <td
                              className={`py-2 px-3 text-slate-800 ${
                                item.mono ? 'font-mono-tabular' : ''
                              }`}
                            >
                              {item.value}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={2} className="py-4 px-3 text-center text-slate-500">
                            Tiada maklumat profil pegawai direkodkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {/* 2. KELULUSAN AKADEMIK */}
              {selectedSections.includes(2) && (
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  2. Kelulusan Akademik
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-10">Bil.</th>
                        <th className="py-2.5 px-3">Tahap</th>
                        <th className="py-2.5 px-3">Institusi</th>
                        <th className="py-2.5 px-3">Bidang Pengajian</th>
                        <th className="py-2.5 px-3 w-24 text-center">Tahun</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {sortedQuals.length > 0 ? (
                        sortedQuals.map((q, idx) => (
                          <tr key={q.id}>
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{q.level}</td>
                            <td className="py-2 px-3 text-slate-700">{q.institution}</td>
                            <td className="py-2 px-3 text-slate-700">{q.fieldOfStudy}</td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                              {q.graduationYear}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                            Tiada kelayakan akademik direkodkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {/* 3. PENGALAMAN MENGAJAR */}
              {selectedSections.includes(3) && (
              <section className="space-y-4">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  3. Pengalaman Mengajar
                </h5>
                {iabTeaching.length === 0 &&
                schoolTeaching.length === 0 &&
                extTeaching.length === 0 ? (
                  <p className="text-slate-500">Tiada rekod pengalaman mengajar didaftarkan.</p>
                ) : (
                  <div className="space-y-4">
                    {iabTeaching.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-bold text-[#0B1F3B]">
                          A. Pengalaman Mengajar di IAB
                        </p>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                <th className="py-2 px-3 w-12">Bil.</th>
                                <th className="py-2 px-3">Bidang / Modul</th>
                                <th className="py-2 px-3">Jenis Pengajaran</th>
                                <th className="py-2 px-3 w-28 text-center">Tempoh</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {iabTeaching.map((t, idx) => (
                                <tr key={t.id}>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                  <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{t.moduleOrField}</td>
                                  <td className="py-2 px-3 text-slate-700">{t.teachingType}</td>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                    {formatApproxYearsDisplay(undefined, t.years)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {schoolTeaching.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-bold text-[#0B1F3B]">
                          B. Pengalaman Mengajar di Sekolah
                        </p>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                <th className="py-2 px-3 w-12">Bil.</th>
                                <th className="py-2 px-3">Mata Pelajaran</th>
                                <th className="py-2 px-3 w-28 text-center">Tempoh</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {schoolTeaching.map((s, idx) => (
                                <tr key={s.id}>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                  <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{s.subject}</td>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                    {formatApproxYearsDisplay(undefined, s.years)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {extTeaching.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="font-bold text-[#0B1F3B]">
                          C. Pengalaman Mengajar Selain Di IAB &amp; Sekolah
                        </p>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                <th className="py-2 px-3 w-12">Bil.</th>
                                <th className="py-2 px-3">Institusi / Organisasi</th>
                                <th className="py-2 px-3">Bidang / Modul</th>
                                <th className="py-2 px-3">Jenis Pengajaran</th>
                                <th className="py-2 px-3 w-28 text-center">Tempoh</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {extTeaching.map((e, idx) => (
                                <tr key={e.id}>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                  <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{e.institution}</td>
                                  <td className="py-2 px-3 text-slate-700">{e.moduleOrField}</td>
                                  <td className="py-2 px-3 text-slate-700">{e.teachingType}</td>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                    {formatApproxYearsDisplay(undefined, e.years)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </section>
              )}

              {/* 4. PENGLIBATAN 6 FUNGSI TERAS IAB (DITAPIS MENGIKUT TAHUN) */}
              {selectedSections.includes(4) && (
              <section className="space-y-5">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  4. Penglibatan Dalam 6 Fungsi Teras IAB{yearSuffix}
                </h5>

                {/* Fungsi 1 */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">
                    Fungsi 1: Latihan dan Pembangunan
                  </p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Nama Program</th>
                          <th className="py-2 px-3 w-56">Peranan</th>
                          <th className="py-2 px-3 w-24 text-center">Tahun</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {fungsi1Items.length > 0 ? (
                          fungsi1Items.map((item, idx) => (
                            <tr key={item.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{item.name}</td>
                              <td className="py-2 px-3 text-slate-700">{item.role}</td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {item.year}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod latihan atau pengurusan program.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fungsi 2 */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">
                    Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)
                  </p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Tajuk / Program Konsultasi</th>
                          <th className="py-2 px-3 w-36">Peringkat</th>
                          <th className="py-2 px-3 w-48">Peranan</th>
                          <th className="py-2 px-3 w-24 text-center">Tahun</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {consultations.length > 0 ? (
                          consultations.map((c, idx) => (
                            <tr key={c.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{c.title}</td>
                              <td className="py-2 px-3 text-slate-700">{c.level || '-'}</td>
                              <td className="py-2 px-3 text-slate-700">{c.role}</td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {c.year}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod konsultasi.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fungsi 3 */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">Fungsi 3: Penyelidikan</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Tajuk Penyelidikan</th>
                          <th className="py-2 px-3 w-36">Peringkat</th>
                          <th className="py-2 px-3 w-48">Peranan / Pencapaian</th>
                          <th className="py-2 px-3 w-24 text-center">Tahun</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {researchPubs.length > 0 ? (
                          researchPubs.map((r, idx) => (
                            <tr key={r.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{r.title}</td>
                              <td className="py-2 px-3 text-slate-700">{r.level || '-'}</td>
                              <td className="py-2 px-3 text-slate-700">
                                {r.achievement || r.publisherOrVenue || 'Penyelidik'}
                              </td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {r.year}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod penyelidikan.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fungsi 4 */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">Fungsi 4: Penerbitan</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Kategori</th>
                          <th className="py-2 px-3 w-32">Peringkat</th>
                          <th className="py-2 px-3">Tajuk Penerbitan</th>
                          <th className="py-2 px-3">Penerbit / Butiran</th>
                          <th className="py-2 px-3 w-24 text-center">Tahun</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {publicationPubs.length > 0 ? (
                          publicationPubs.map((pub, idx) => (
                            <tr key={pub.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 text-slate-700">{pub.type}</td>
                              <td className="py-2 px-3 text-slate-700">{pub.level || '-'}</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{pub.title}</td>
                              <td className="py-2 px-3 text-slate-700">
                                {pub.publisherOrVenue || pub.achievement || '-'}
                              </td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {pub.year}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod penerbitan.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fungsi 5 (Tanpa nama pusat) */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">Fungsi 5: Pentaksiran</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Jenis Pentaksiran</th>
                          <th className="py-2 px-3">Program / Calon</th>
                          <th className="py-2 px-3">Peranan &amp; Skor</th>
                          <th className="py-2 px-3 w-24 text-center">Tahun</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {fungsi5Items.length > 0 ? (
                          fungsi5Items.map((item, idx) => (
                            <tr key={item.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 text-slate-700">{item.type}</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{item.item}</td>
                              <td className="py-2 px-3 text-slate-700">{item.detail}</td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {item.year}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod pentaksiran.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Fungsi 6 */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">Fungsi 6: Pasukan Pemikir</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Nama Jawatankuasa</th>
                          <th className="py-2 px-3">Peringkat</th>
                          <th className="py-2 px-3">Peranan &amp; Bidang Fokus</th>
                          <th className="py-2 px-3 w-20 text-center">Tahun</th>
                          <th className="py-2 px-3 w-24 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {thinkTankEntries.length > 0 ? (
                          thinkTankEntries.map((tk, idx) => (
                            <tr key={tk.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">
                                {tk.committeeName}
                              </td>
                              <td className="py-2 px-3 text-slate-700">{tk.level}</td>
                              <td className="py-2 px-3 text-slate-700">
                                {tk.role} · {tk.focusArea}
                              </td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {tk.year}
                              </td>
                              <td className="py-2 px-3 text-slate-700 text-center">
                                {tk.activeStatus}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={6} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod keahlian pasukan pemikir.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
              )}

              {/* 5. KOMPETENSI IAB & KOMPETENSI DIGITAL DAN AI */}
              {selectedSections.includes(5) && (
              <section className="space-y-5">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  5. Kompetensi IAB &amp; Kompetensi Digital dan AI
                </h5>

                {/* 5A */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">5A. Kompetensi IAB — Pensijilan</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Pensijilan</th>
                          <th className="py-2 px-3 w-32 text-center">Tahun Lulus</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {iabCertsAda.length > 0 ? (
                          iabCertsAda.map((c, idx) => (
                            <tr key={c.key}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">
                                {getIabCertDisplayLabel(c.key, c.label)}
                              </td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {c.passYear || '-'}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={3} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod pensijilan IAB.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 5B */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">5B. Kompetensi IAB — Modul / CPD</p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Nama Modul / CPD</th>
                          <th className="py-2 px-3">Sumbangan</th>
                          <th className="py-2 px-3 w-20 text-center">Tahun</th>
                          <th className="py-2 px-3 w-24 text-center">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {iabModules.length > 0 ? (
                          iabModules.map((m, idx) => (
                            <tr key={m.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{m.moduleName}</td>
                              <td className="py-2 px-3 text-slate-700">{m.contribution}</td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {m.year}
                              </td>
                              <td className="py-2 px-3 text-slate-700 text-center">{m.activeStatus}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-slate-500">
                              Tiada sumbangan modul/CPD direkodkan.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 5C */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">
                    5C. Kepakaran Utama Digital dan AI
                  </p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Kategori Kepakaran</th>
                          <th className="py-2 px-3">Domain</th>
                          <th className="py-2 px-3">Subkepakaran</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {digitalExpertiseEntries.length > 0 ? (
                          digitalExpertiseEntries.map((de, idx) => (
                            <tr key={de.id}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 text-slate-700">
                                {de.categoryCode} – {de.categoryName}
                              </td>
                              <td className="py-2 px-3 text-slate-700">
                                {de.domainCode} {de.domainName}
                              </td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">
                                {de.subExpertise}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={4} className="py-3 px-3 text-center text-slate-500">
                              Tiada rekod Kepakaran Utama Digital dan AI.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* 5D */}
                <div className="space-y-1.5">
                  <p className="font-bold text-[#0B1F3B]">
                    5D. Kompetensi Digital dan AI (Kemahiran)
                  </p>
                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                          <th className="py-2 px-3 w-12">Bil.</th>
                          <th className="py-2 px-3">Kemahiran</th>
                          <th className="py-2 px-3">Kategori</th>
                          <th className="py-2 px-3 text-center">Tahap</th>
                          <th className="py-2 px-3 w-28 text-center">Pengalaman</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {compItems.length > 0 ? (
                          compItems.map((c, idx) => (
                            <tr key={c.categoryId}>
                              <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                              <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{c.categoryName}</td>
                              <td className="py-2 px-3 text-slate-700">
                                {c.skillType === 'aplikasi'
                                  ? 'Kemahiran Aplikasi'
                                  : 'Kemahiran Pengetahuan'}
                              </td>
                              <td className="py-2 px-3 text-slate-700 text-center">{c.level}</td>
                              <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                                {c.years} tahun
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} className="py-3 px-3 text-center text-slate-500">
                              Tiada kemahiran digital/AI direkodkan.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </section>
              )}

              {/* 6. REKOD PENCAPAIAN & PENGIKTIRAFAN */}
              {selectedSections.includes(6) && (
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  6. Rekod Pencapaian &amp; Pengiktirafan
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-12">Bil.</th>
                        <th className="py-2.5 px-3">Kategori Pencapaian</th>
                        <th className="py-2.5 px-3">Nama / Tajuk</th>
                        <th className="py-2.5 px-3">Peranan &amp; Butiran</th>
                        <th className="py-2.5 px-3 w-28 text-center">Tahun / Tarikh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {achievementRows.length > 0 ? (
                        achievementRows.map((row, idx) => (
                          <tr key={row.id}>
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                            <td className="py-2 px-3 text-slate-700">{row.category}</td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{row.title}</td>
                            <td className="py-2 px-3 text-slate-700">{row.detail}</td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                              {row.year}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                            Tiada rekod pencapaian didaftarkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {/* 7. KURSUS DIHADIRI (DITAPIS MENGIKUT TAHUN) */}
              {selectedSections.includes(7) && (
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  7. Kursus Dihadiri{yearSuffix}
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-12">Bil.</th>
                        <th className="py-2.5 px-3">Nama Program / Latihan / Kursus / Seminar</th>
                        <th className="py-2.5 px-3 w-32">Peringkat</th>
                        <th className="py-2.5 px-3 w-44">Tarikh &amp; Tempoh</th>
                        <th className="py-2.5 px-3">Penganjur</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {attendedCourses.length > 0 ? (
                        attendedCourses.map((ac, idx) => (
                          <tr key={ac.id}>
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3B]">
                              {ac.courseName}
                            </td>
                            <td className="py-2 px-3 text-slate-700">{ac.level}</td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700">
                              {ac.dateOrDuration ||
                                `${ac.startDate} – ${ac.endDate} (${ac.durationDays} hari)`}
                            </td>
                            <td className="py-2 px-3 text-slate-700">{ac.organizer}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                            Tiada rekod Kursus Dihadiri didaftarkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {/* 8. SUMBANGAN LUAR (DITAPIS MENGIKUT TAHUN) */}
              {selectedSections.includes(8) && (
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  8. Sumbangan Luar{yearSuffix}
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-12">Bil.</th>
                        <th className="py-2.5 px-3">Nama Aktiviti / Program</th>
                        <th className="py-2.5 px-3">Peranan Pegawai</th>
                        <th className="py-2.5 px-3 w-24 text-center">Tahun</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {externalContributions.length > 0 ? (
                        externalContributions.map((ec, idx) => (
                          <tr key={ec.id}>
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3B]">
                              {ec.activityName}
                            </td>
                            <td className="py-2 px-3 text-slate-700">{ec.role}</td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                              {ec.year}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={4} className="py-4 px-3 text-center text-slate-500">
                            Tiada rekod Sumbangan Luar didaftarkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {/* 9. SEJARAH PERKHIDMATAN */}
              {selectedSections.includes(9) && (
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  9. Sejarah Perkhidmatan
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-12">Bil.</th>
                        <th className="py-2.5 px-3">Nama Jawatan</th>
                        <th className="py-2.5 px-3">Nama Organisasi</th>
                        <th className="py-2.5 px-3 w-36 text-center">Tahun Mula – Akhir</th>
                        <th className="py-2.5 px-3 w-28 text-center">Tempoh</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {serviceHistory.length > 0 ? (
                        serviceHistory.map((sh, idx) => (
                          <tr key={sh.id}>
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3B]">
                              {sh.positionTitle}
                            </td>
                            <td className="py-2 px-3 text-slate-700">
                              {formatOrganizationWithState(sh.organizationName, sh.state)}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                              {sh.startYear} – {sh.endYear}
                            </td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700 text-center">
                              {formatApproxYearsDisplay(
                                sh.durationDisplay,
                                sh.durationYears,
                                '≈ < 1 tahun'
                              )}
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={5} className="py-4 px-3 text-center text-slate-500">
                            Tiada rekod Sejarah Perkhidmatan didaftarkan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
              )}

              {/* PENGESAHAN & RUANGAN TANDATANGAN */}
              <section className="pt-6 border-t border-slate-200 space-y-4">
                <p className="text-xs text-slate-800 font-medium">
                  Saya sahkan maklumat dinyatakan adalah betul, benar dan tepat.
                </p>
                <div className="pt-12">
                  <div className="w-72 border-b border-slate-500" />
                  <div className="mt-2 space-y-0.5">
                    {!isIgnoredCvValue(p.fullName) && (
                      <p className="font-bold text-[#0B1F3B] text-xs">{p.fullName}</p>
                    )}
                    {!isIgnoredCvValue(p.position) && (
                      <p className="text-slate-700 text-xs">{p.position}</p>
                    )}
                    {deptFormatted && <p className="text-slate-700 text-xs">{deptFormatted}</p>}
                    {centerFormatted && <p className="text-slate-700 text-xs">{centerFormatted}</p>}
                    <p className="text-slate-600 text-xs">{todayFormatted}</p>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview CV -> Muat Turun PDF atau DOCX */}
      {previewPdfUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Preview CV"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-5xl h-[92dvh] sm:h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 sm:px-5 py-3 bg-[#0B1F3B] text-white flex items-center justify-between gap-3 border-b border-[#C69738] shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight">Preview Curriculum Vitae (CV)</h3>
                <p className="text-[11px] text-slate-300 truncate">
                  {previewFileName} ({selectedSections.length} bahagian)
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadPreviewPdf}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold bg-[#C69738] hover:bg-[#b5862c] text-[#0B1F3B] rounded-lg transition-colors touch-manipulation"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Muat Turun PDF</span>
                  <span className="sm:hidden">PDF</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPreviewDocx}
                  disabled={generatingDocx}
                  className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 text-xs font-semibold bg-white hover:bg-slate-100 text-[#0B1F3B] rounded-lg transition-colors disabled:opacity-60 touch-manipulation"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {generatingDocx ? 'Menjana DOCX...' : 'Muat Turun DOCX'}
                  </span>
                  <span className="sm:hidden">DOCX</span>
                </button>
                <button
                  type="button"
                  onClick={handleClosePreviewModal}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors touch-manipulation"
                  aria-label="Tutup Preview CV"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-hidden">
              <PdfPreviewViewer
                blobUrl={previewPdfUrl}
                title="Preview Curriculum Vitae (CV)"
                fileName={previewFileName}
                showDownloadButton={false}
              />
            </div>

            <div className="px-4 sm:px-5 py-3 bg-white border-t border-slate-200 flex flex-wrap items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={handleClosePreviewModal}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg touch-manipulation"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleDownloadPreviewDocx}
                disabled={generatingDocx}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B1F3B] bg-[#C69738] hover:bg-[#b5862c] rounded-lg disabled:opacity-60 touch-manipulation"
              >
                <Download className="w-3.5 h-3.5" />
                {generatingDocx ? 'Menjana DOCX...' : 'Muat Turun DOCX'}
              </button>
              <button
                type="button"
                onClick={handleDownloadPreviewPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg touch-manipulation"
              >
                <Download className="w-3.5 h-3.5" />
                Muat Turun PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
