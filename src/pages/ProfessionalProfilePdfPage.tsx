import React, { useEffect, useMemo, useState } from 'react';
import { Download, Eye, FileText, X } from 'lucide-react';
import { DriveImage } from '../components/DriveImage';
import { StaffScopeSelector, filterScopedProfilesForViewer } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import {
  getIabCertDisplayLabel,
  getProgramEvaluationRating,
  sortPublicationsDefault,
  sortQualificationsHighestFirst,
} from '../lib/constants';
import { fetchDriveFileBlob } from '../services/apiClient';
import { getStaffProfileBundle } from '../services/firestoreService';
import { generateProfessionalProfilePdf, isIgnoredCvValue } from '../utils/pdfGenerator';
import type {
  Certificate,
  CompetencyRecord,
  Department,
  DigitalExpertiseRecord,
  ExpertiseRecord,
  ExternalContributionRecord,
  IabCompetencyRecord,
  Publication,
  Qualification,
  StaffAchievementsRecord,
  StaffFunctionsRecord,
  StaffPrivatePII,
  StaffProfile,
  TeachingExperienceRecord,
} from '../types/iab';

interface ProfessionalProfilePdfPageProps {
  profiles: StaffProfile[];
  departments?: Department[];
  initialStaffId?: string | null;
}

export const ProfessionalProfilePdfPage: React.FC<ProfessionalProfilePdfPageProps> = ({
  profiles,
  departments = [],
  initialStaffId,
}) => {
  const { userAccount } = useAuth();
  const { showToast } = useToast();

  const canSelectOthers =
    Boolean(userAccount?.isAdmin) || userAccount?.role === 'L1' || userAccount?.role === 'L2';

  const selectableProfiles = useMemo(
    () => filterScopedProfilesForViewer(profiles, userAccount),
    [profiles, userAccount]
  );

  const [selectedStaffId, setSelectedStaffId] = useState<string>(
    initialStaffId || userAccount?.staffId || selectableProfiles[0]?.staffId || ''
  );

  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewFileName, setPreviewFileName] = useState<string>('CV.pdf');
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

  useEffect(() => {
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, [selectedStaffId]);

  const syncedSelectedProfile = useMemo(
    () => selectableProfiles.find((sp) => sp.staffId === selectedStaffId) || null,
    [selectableProfiles, selectedStaffId]
  );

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
        status: syncedSelectedProfile.status,
      };
    }
    return bundle?.profile || syncedSelectedProfile || null;
  }, [bundle?.profile, syncedSelectedProfile]);

  const handlePreviewCv = async () => {
    if (!resolvedProfile || !userAccount) {
      showToast('error', 'Profil pegawai belum disimpan dalam pangkalan data.');
      return;
    }

    setGenerating(true);
    try {
      let photoDataUrl: string | null = null;
      if (resolvedProfile.photoDisplayUrl) {
        try {
          const imgRes = await fetchDriveFileBlob(resolvedProfile.photoDisplayUrl);
          const resp = await fetch(imgRes.blobUrl);
          const blob = await resp.blob();
          photoDataUrl = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(blob);
          });
          URL.revokeObjectURL(imgRes.blobUrl);
        } catch {
          photoDataUrl = null;
        }
      }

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
          publications: bundle?.publications || [],
          certificates: bundle?.certificates || [],
          photoDataUrl,
        },
        'lengkap'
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

  const handleClosePreviewModal = () => {
    setPreviewPdfUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const p = resolvedProfile;
  const pii = bundle?.pii;
  const sortedQuals = sortQualificationsHighestFirst(bundle?.qualifications || []);
  const sortedPubs = sortPublicationsDefault(bundle?.publications || []);
  const researchPubs = sortedPubs.filter((pub) => pub.type === 'Penyelidikan');
  const publicationPubs = sortedPubs.filter((pub) => pub.type !== 'Penyelidikan');

  const compItems = bundle?.competencies?.items || [];
  const appSkills = compItems.filter((c) => c.skillType === 'aplikasi');
  const knowSkills = compItems.filter((c) => c.skillType !== 'aplikasi');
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
  const trainings = fn?.trainings || [];
  const programManagements = fn?.programManagements || [];
  const fungsi1Items = [
    ...trainings.map((t) => ({ id: `tr-${t.id}`, name: t.moduleName, role: t.role, year: t.year })),
    ...programManagements.map((pg) => ({
      id: `pm-${pg.id}`,
      name: pg.programName,
      role: pg.role,
      year: pg.year,
    })),
  ];
  const consultations = fn?.consultations || [];
  const npqelSupervisions = fn?.npqelSupervisions || [];
  const programEvaluations = fn?.programEvaluations || [];
  const thinkTankEntries = fn?.thinkTankEntries || [];

  const ach = bundle?.staffAchievements;
  const apcAwards = ach?.apcAwards || [];
  const innovations = ach?.innovations || [];
  const otherAchievements = ach?.otherAchievements || [];

  const totalAchievementsCount =
    apcAwards.length + innovations.length + otherAchievements.length;

  const externalContributions = bundle?.externalContributions || [];

  const profileInfoItems = p
    ? [
        { label: 'Nama Penuh', value: p.fullName },
        { label: 'ID Staf', value: p.staffId, mono: true },
        { label: 'Emel Rasmi', value: p.officialEmail },
        { label: 'Nombor Telefon', value: pii?.phone, mono: true },
        { label: 'Jantina', value: pii?.gender },
        { label: 'No. Kad Pengenalan', value: pii?.icNumber, mono: true },
        { label: 'Maklumat Hubungan Lain', value: pii?.altContact },
        { label: 'Jawatan', value: p.position },
        { label: 'Gred Hakiki', value: p.grade, mono: true },
        { label: 'Gred KUP', value: p.kupGrade, mono: true },
        { label: 'Skim Perkhidmatan', value: p.scheme },
        { label: 'Tarikh Lantikan', value: pii?.appointmentDate, mono: true },
        { label: 'Status Perkhidmatan', value: pii?.serviceStatus },
        {
          label: 'Pengalaman Perkhidmatan',
          value:
            pii && (Boolean(pii.appointmentDate) || (pii.yearsOfService ?? 0) > 0)
              ? `${pii.yearsOfService ?? 0} tahun`
              : '',
          mono: true,
        },
        {
          label: 'Pensyarah / Tenaga Pengajar IAB',
          value:
            typeof p.isLecturer === 'boolean'
              ? p.isLecturer
                ? 'Ya (Pensyarah / Tenaga Pengajar IAB)'
                : 'Tidak (Bukan Pensyarah)'
              : '',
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
        !isIgnoredCvValue(p.grade) ? `Hakiki: ${p.grade}` : '',
        !isIgnoredCvValue(p.kupGrade) ? `KUP: ${p.kupGrade}` : '',
      ].filter(Boolean)
    : [];

  const mastheadOrgParts = p
    ? [
        !isIgnoredCvValue(p.departmentName) ? p.departmentName : '',
        !isIgnoredCvValue(p.centerName) ? p.centerName : '',
      ].filter(Boolean)
    : [];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-[#0B1F3B]">Curriculum Vitae (CV)</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Pratonton dan muat turun Curriculum Vitae (CV) bersepadu daripada kesemua modul rekod rasmi pegawai.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {canSelectOthers && userAccount && (
            <StaffScopeSelector
              userAccount={userAccount}
              profiles={selectableProfiles}
              departments={departments}
              selectedStaffId={selectedStaffId}
              onSelectStaffId={setSelectedStaffId}
            />
          )}

          <button
            type="button"
            onClick={handlePreviewCv}
            disabled={generating || !p}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
          >
            <Eye className="w-3.5 h-3.5" />
            {generating ? 'Menjana Pratonton...' : 'Preview CV'}
          </button>
        </div>
      </div>

      {/* Live Document View */}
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
          {/* Official Executive Header */}
          <div className="bg-[#0B1F3B] text-white px-8 py-6 border-b-2 border-[#C69738] flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-bold tracking-widest text-[#F5D076] uppercase">
                INSTITUT AMINUDDIN BAKI · KEMENTERIAN PENDIDIKAN
              </p>
              <h3 className="text-lg font-extrabold mt-1 tracking-tight">
                CURRICULUM VITAE (CV)
              </h3>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-slate-300 uppercase tracking-wider">ID Staf Rasmi</p>
              <p className="text-xs font-mono-tabular font-bold text-white mt-0.5">{p.staffId}</p>
            </div>
          </div>

          <div className="p-8 space-y-8 text-xs">
            {/* Bio Identity Masthead */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 pb-6 border-b border-slate-200">
              <div className="space-y-2 min-w-0">
                <h4 className="text-2xl font-extrabold text-[#0B1F3B] tracking-tight">
                  {!isIgnoredCvValue(p.fullName) ? p.fullName : p.staffId}
                </h4>
                {mastheadSubtitleParts.length > 0 && (
                  <p className="text-sm text-slate-800 font-semibold">
                    {mastheadSubtitleParts.join(' · ')}
                  </p>
                )}
                {mastheadOrgParts.length > 0 && (
                  <p className="text-slate-700 font-medium">{mastheadOrgParts.join(' · ')}</p>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-500 pt-1">
                  {!isIgnoredCvValue(p.officialEmail) && <span>Emel Rasmi: {p.officialEmail}</span>}
                  {!isIgnoredCvValue(pii?.phone) && <span>Tel: {pii?.phone}</span>}
                  {!isIgnoredCvValue(p.scheme) && <span>Skim: {p.scheme}</span>}
                </div>
              </div>
              <DriveImage
                driveFileId={p.photoDisplayUrl}
                fullName={p.fullName}
                className="w-28 h-28 rounded-xl border border-slate-200 shrink-0"
              />
            </div>

            {/* Executive Highlight Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 pb-6 border-b border-slate-200">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Kelulusan Tertinggi
                </p>
                <p className="text-sm font-bold text-[#0B1F3B] mt-1">
                  {sortedQuals[0]?.level ||
                    (!isIgnoredCvValue(p.highestQualification) ? p.highestQualification : '-')}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Tempoh Perkhidmatan
                </p>
                <p className="text-sm font-bold text-[#0B1F3B] font-mono-tabular mt-1">
                  {pii?.yearsOfService ?? 0} Tahun
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Kepakaran Utama
                </p>
                <p className="text-sm font-bold text-[#0B1F3B] mt-1">
                  {digitalExpertiseEntries.length > 0
                    ? `${digitalExpertiseEntries.length} Bidang`
                    : !isIgnoredCvValue(p.primaryExpertise)
                    ? p.primaryExpertise
                    : '-'}
                </p>
                {digitalExpertiseEntries.length > 0 && (
                  <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                    {digitalExpertiseEntries
                      .slice(0, 2)
                      .map((de) => de.subExpertise)
                      .join(', ')}
                    {digitalExpertiseEntries.length > 2
                      ? ` +${digitalExpertiseEntries.length - 2}`
                      : ''}
                  </p>
                )}
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Pensijilan IAB
                </p>
                <p className="text-sm font-bold text-[#0B1F3B] font-mono-tabular mt-1">
                  {iabCertsAda.length} Pensijilan · {iabModules.length} Modul
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Rekod Pencapaian
                </p>
                <p className="text-sm font-bold text-[#0B1F3B] font-mono-tabular mt-1">
                  {totalAchievementsCount} Rekod
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  Kompetensi Digital & AI
                </p>
                <p className="text-sm font-bold text-[#0B1F3B] font-mono-tabular mt-1">
                  {appSkills.length + knowSkills.length} Kemahiran
                </p>
                <p className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                  {externalContributions.length} Sumbangan Luar
                </p>
              </div>
            </div>

            <div className="space-y-8">
              {/* 1. PROFIL PEGAWAI */}
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  1. Profil Pegawai (Maklumat Peribadi, Perkhidmatan &amp; Organisasi)
                </h5>
                {profileInfoItems.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-slate-700">
                    {profileInfoItems.map((item) => (
                      <div key={item.label}>
                        <span className="font-semibold text-slate-500">{item.label}:</span>{' '}
                        <span className={item.mono ? 'font-mono-tabular' : undefined}>
                          {item.value}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-500">Tiada maklumat profil pegawai direkodkan.</p>
                )}
              </section>

              {/* 2. KELULUSAN AKADEMIK */}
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
                        <th className="py-2.5 px-3 w-24">Tahun</th>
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
                            <td className="py-2 px-3 font-mono-tabular text-slate-700">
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

              {/* 3. PENGALAMAN MENGAJAR */}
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
                      <div>
                        <p className="font-bold text-[#0B1F3B] mb-1.5">
                          A. Pengalaman Mengajar di IAB
                        </p>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                <th className="py-2 px-3 w-10">Bil.</th>
                                <th className="py-2 px-3">Bidang / Modul</th>
                                <th className="py-2 px-3">Jenis Pengajaran</th>
                                <th className="py-2 px-3 w-32">Tempoh</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {iabTeaching.map((t, idx) => (
                                <tr key={t.id}>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                  <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{t.moduleOrField}</td>
                                  <td className="py-2 px-3 text-slate-700">{t.teachingType}</td>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-700">{t.years} tahun</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {schoolTeaching.length > 0 && (
                      <div>
                        <p className="font-bold text-[#0B1F3B] mb-1.5">
                          B. Pengalaman Mengajar di Sekolah
                        </p>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                <th className="py-2 px-3 w-10">Bil.</th>
                                <th className="py-2 px-3">Mata Pelajaran</th>
                                <th className="py-2 px-3 w-32">Tempoh</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {schoolTeaching.map((s, idx) => (
                                <tr key={s.id}>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                  <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{s.subject}</td>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-700">{s.years} tahun</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {extTeaching.length > 0 && (
                      <div>
                        <p className="font-bold text-[#0B1F3B] mb-1.5">
                          C. Pengalaman Mengajar Selain Di IAB &amp; Sekolah
                        </p>
                        <div className="overflow-x-auto border border-slate-200 rounded-lg">
                          <table className="w-full text-left border-collapse">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                                <th className="py-2 px-3 w-10">Bil.</th>
                                <th className="py-2 px-3">Institusi / Organisasi</th>
                                <th className="py-2 px-3">Bidang / Modul</th>
                                <th className="py-2 px-3">Jenis Pengajaran</th>
                                <th className="py-2 px-3 w-28">Tempoh</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {extTeaching.map((e, idx) => (
                                <tr key={e.id}>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                  <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{e.institution}</td>
                                  <td className="py-2 px-3 text-slate-700">{e.moduleOrField}</td>
                                  <td className="py-2 px-3 text-slate-700">{e.teachingType}</td>
                                  <td className="py-2 px-3 font-mono-tabular text-slate-700">{e.years} tahun</td>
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

              {/* 4. PENGLIBATAN 6 FUNGSI TERAS IAB */}
              <section className="space-y-4">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  4. Penglibatan Dalam 6 Fungsi Teras IAB
                </h5>

                <div className="grid grid-cols-1 gap-4">
                  {/* Fungsi 1: Nama Program, Peranan, Tahun sahaja */}
                  <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
                    <p className="font-bold text-[#0B1F3B]">
                      Fungsi 1: Latihan dan Pembangunan ({fungsi1Items.length})
                    </p>
                    {fungsi1Items.length === 0 ? (
                      <p className="text-slate-500">Tiada rekod latihan atau pengurusan program.</p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                              <th className="py-2 px-3 w-10">Bil.</th>
                              <th className="py-2 px-3">Nama Program</th>
                              <th className="py-2 px-3">Peranan</th>
                              <th className="py-2 px-3 w-24">Tahun</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {fungsi1Items.map((item, idx) => (
                              <tr key={item.id}>
                                <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{item.name}</td>
                                <td className="py-2 px-3 text-slate-700">{item.role}</td>
                                <td className="py-2 px-3 font-mono-tabular text-slate-700">{item.year}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Fungsi 2: Tajuk / Program Konsultasi, Peranan, Tahun sahaja */}
                  <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
                    <p className="font-bold text-[#0B1F3B]">
                      Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi) ({consultations.length})
                    </p>
                    {consultations.length === 0 ? (
                      <p className="text-slate-500">Tiada rekod konsultasi.</p>
                    ) : (
                      <div className="overflow-x-auto border border-slate-200 rounded-lg">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                              <th className="py-2 px-3 w-10">Bil.</th>
                              <th className="py-2 px-3">Tajuk / Program Konsultasi</th>
                              <th className="py-2 px-3">Peranan</th>
                              <th className="py-2 px-3 w-24">Tahun</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200">
                            {consultations.map((c, idx) => (
                              <tr key={c.id}>
                                <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                                <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{c.title}</td>
                                <td className="py-2 px-3 text-slate-700">{c.role}</td>
                                <td className="py-2 px-3 font-mono-tabular text-slate-700">{c.year}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>

                  {/* Fungsi 3 & 4 */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                      <p className="font-bold text-[#0B1F3B]">
                        Fungsi 3: Penyelidikan ({researchPubs.length})
                      </p>
                      {researchPubs.length === 0 ? (
                        <p className="text-slate-500">Tiada rekod penyelidikan.</p>
                      ) : (
                        <ul className="space-y-1 text-slate-700">
                          {researchPubs.map((r, i) => (
                            <li key={r.id}>
                              {i + 1}. {r.title} (
                              <span className="font-mono-tabular">{r.year}</span>)
                              {r.achievement ? ` · ${r.achievement}` : ''}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                      <p className="font-bold text-[#0B1F3B]">
                        Fungsi 4: Penerbitan ({publicationPubs.length})
                      </p>
                      {publicationPubs.length === 0 ? (
                        <p className="text-slate-500">Tiada rekod penerbitan.</p>
                      ) : (
                        <ul className="space-y-1 text-slate-700">
                          {publicationPubs.map((pub, i) => (
                            <li key={pub.id}>
                              {i + 1}. [{pub.type}] {pub.title} (
                              <span className="font-mono-tabular">{pub.year}</span>)
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* Fungsi 5: Tanpa nama pusat */}
                  <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                    <p className="font-bold text-[#0B1F3B]">
                      Fungsi 5: Pentaksiran ({npqelSupervisions.length} Penyeliaan NPQEL ·{' '}
                      {programEvaluations.length} Penilaian Program)
                    </p>
                    {npqelSupervisions.length === 0 && programEvaluations.length === 0 ? (
                      <p className="text-slate-500">Tiada rekod pentaksiran.</p>
                    ) : (
                      <ul className="space-y-1 text-slate-700">
                        {npqelSupervisions.map((n, i) => (
                          <li key={n.id}>
                            {i + 1}. [Penyeliaan NPQEL] {n.participantName} (Kelas{' '}
                            {n.participantClass},{' '}
                            <span className="font-mono-tabular">{n.year}</span>)
                          </li>
                        ))}
                        {programEvaluations.map((ev, i) => (
                          <li key={ev.id}>
                            {i + 1}. [Penilaian Program] {ev.programName} — {ev.role} · Skor{' '}
                            <span className="font-mono-tabular">{ev.score}%</span> (
                            {getProgramEvaluationRating(ev.score)},{' '}
                            <span className="font-mono-tabular">{ev.year}</span>)
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {/* Fungsi 6 */}
                  <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                    <p className="font-bold text-[#0B1F3B]">
                      Fungsi 6: Pasukan Pemikir ({thinkTankEntries.length})
                    </p>
                    {thinkTankEntries.length === 0 ? (
                      <p className="text-slate-500">Tiada rekod keahlian pasukan pemikir.</p>
                    ) : (
                      <ul className="space-y-1 text-slate-700">
                        {thinkTankEntries.map((tk, i) => (
                          <li key={tk.id}>
                            {i + 1}. {tk.committeeName} [{tk.level}] — {tk.role} ·{' '}
                            {tk.focusArea} (<span className="font-mono-tabular">{tk.year}</span>,{' '}
                            {tk.activeStatus})
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </section>

              {/* 5. KOMPETENSI IAB & KOMPETENSI DIGITAL DAN AI */}
              <section className="space-y-4">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  5. Kompetensi IAB &amp; Kompetensi Digital dan AI
                </h5>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                    <p className="font-bold text-[#0B1F3B]">Kompetensi IAB</p>
                    {iabCertsAda.length === 0 && iabModules.length === 0 ? (
                      <p className="text-slate-500">Tiada rekod Kompetensi IAB.</p>
                    ) : (
                      <div className="space-y-2 text-slate-700">
                        {iabCertsAda.length > 0 && (
                          <ul className="space-y-1">
                            {iabCertsAda.map((c) => (
                              <li key={c.key}>
                                • {getIabCertDisplayLabel(c.key, c.label)} (Tahun Lulus:{' '}
                                <span className="font-mono-tabular">{c.passYear || '-'}</span>)
                              </li>
                            ))}
                          </ul>
                        )}
                        {iabModules.length > 0 && (
                          <div className="pt-1 border-t border-slate-200">
                            <p className="font-semibold text-slate-600 mb-1">Modul / CPD:</p>
                            <ul className="space-y-1">
                              {iabModules.map((m) => (
                                <li key={m.id}>
                                  • {m.moduleName} — {m.contribution} (
                                  <span className="font-mono-tabular">{m.year}</span>,{' '}
                                  {m.activeStatus})
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="p-4 border border-slate-200 rounded-lg space-y-2">
                    <p className="font-bold text-[#0B1F3B]">Kompetensi Digital &amp; AI</p>
                    {compItems.length === 0 ? (
                      <p className="text-slate-500">
                        Tiada rekod kemahiran aplikasi atau pengetahuan digital &amp; AI.
                      </p>
                    ) : (
                      <div className="space-y-2 text-slate-700">
                        {appSkills.length > 0 && (
                          <div>
                            <p className="font-semibold text-slate-600">Kemahiran Aplikasi:</p>
                            <ul className="space-y-1 mt-0.5">
                              {appSkills.map((c) => (
                                <li key={c.categoryId}>
                                  • {c.categoryName} — {c.level} ({c.years} thn)
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {knowSkills.length > 0 && (
                          <div className="pt-1 border-t border-slate-200">
                            <p className="font-semibold text-slate-600">Kemahiran Pengetahuan:</p>
                            <ul className="space-y-1 mt-0.5">
                              {knowSkills.map((c) => (
                                <li key={c.categoryId}>
                                  • {c.categoryName} — {c.level} ({c.years} thn)
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Kepakaran Utama Digital dan AI: Kategori Kepakaran, Domain, Subkepakaran sahaja */}
                <div className="p-4 border border-slate-200 rounded-lg space-y-2.5">
                  <p className="font-bold text-[#0B1F3B]">
                    Kepakaran Utama Digital dan AI ({digitalExpertiseEntries.length})
                  </p>
                  {digitalExpertiseEntries.length === 0 ? (
                    <p className="text-slate-500">
                      Tiada rekod Kepakaran Utama Digital dan AI didaftarkan.
                    </p>
                  ) : (
                    <div className="overflow-x-auto border border-slate-200 rounded-lg">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                            <th className="py-2 px-3 w-10">Bil.</th>
                            <th className="py-2 px-3">Kategori Kepakaran</th>
                            <th className="py-2 px-3">Domain</th>
                            <th className="py-2 px-3">Subkepakaran</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {digitalExpertiseEntries.map((de, idx) => (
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
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </section>

              {/* 6. PENCAPAIAN & PENGIKTIRAFAN */}
              <section className="space-y-4">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  6. Rekod Pencapaian &amp; Pengiktirafan
                </h5>
                {totalAchievementsCount === 0 ? (
                  <p className="text-slate-500">Tiada rekod pencapaian didaftarkan.</p>
                ) : (
                  <div className="space-y-3">
                    {apcAwards.length > 0 && (
                      <div className="p-4 border border-slate-200 rounded-lg">
                        <p className="font-bold text-[#0B1F3B] mb-1">
                          A. Anugerah Perkhidmatan Cemerlang (APC)
                        </p>
                        <ul className="space-y-1 text-slate-700">
                          {apcAwards.map((a, idx) => (
                            <li key={a.id}>
                              {idx + 1}. {a.awardName} — Tahun{' '}
                              <span className="font-mono-tabular">{a.year}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {innovations.length > 0 && (
                      <div className="p-4 border border-slate-200 rounded-lg">
                        <p className="font-bold text-[#0B1F3B] mb-1">
                          B. Inovasi, Kreativiti &amp; Penambahbaikan
                        </p>
                        <ul className="space-y-1 text-slate-700">
                          {innovations.map((inv, idx) => (
                            <li key={inv.id}>
                              {idx + 1}. {inv.projectName} ({inv.innovationType}) — {inv.role} ·
                              Peringkat {inv.level} (
                              <span className="font-mono-tabular">{inv.year}</span>)
                              {inv.recognition ? ` · Pengiktirafan: ${inv.recognition}` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {otherAchievements.length > 0 && (
                      <div className="p-4 border border-slate-200 rounded-lg">
                        <p className="font-bold text-[#0B1F3B] mb-1">
                          C. Lain-lain Pencapaian / Pengiktirafan
                        </p>
                        <ul className="space-y-1 text-slate-700">
                          {otherAchievements.map((o, idx) => (
                            <li key={o.id}>
                              {idx + 1}. {o.title} [{o.achievementType}] — {o.role} ·{' '}
                              {o.organization || '-'} (Peringkat {o.level},{' '}
                              <span className="font-mono-tabular">{o.dateOrYear}</span>)
                              {o.impact ? ` · Impak: ${o.impact}` : ''}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* 7. SUMBANGAN LUAR (Nama Aktiviti / Program, Peranan Pegawai, Tahun sahaja) */}
              <section className="space-y-3">
                <h5 className="text-sm font-bold text-[#0B1F3B] uppercase tracking-wider border-b border-slate-200 pb-2">
                  7. Sumbangan Luar ({externalContributions.length})
                </h5>
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase">
                        <th className="py-2.5 px-3 w-10">Bil.</th>
                        <th className="py-2.5 px-3">Nama Aktiviti / Program</th>
                        <th className="py-2.5 px-3">Peranan Pegawai</th>
                        <th className="py-2.5 px-3 w-24">Tahun</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {externalContributions.length > 0 ? (
                        externalContributions.map((ec, idx) => (
                          <tr key={ec.id}>
                            <td className="py-2 px-3 font-mono-tabular text-slate-500">{idx + 1}.</td>
                            <td className="py-2 px-3 font-semibold text-[#0B1F3B]">{ec.activityName}</td>
                            <td className="py-2 px-3 text-slate-700">{ec.role}</td>
                            <td className="py-2 px-3 font-mono-tabular text-slate-700">{ec.year}</td>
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
            </div>
          </div>
        </div>
      )}

      {/* Modal Preview CV PDF -> Muat Turun PDF */}
      {previewPdfUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Preview CV"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-5xl flex flex-col overflow-hidden max-h-[92vh]">
            <div className="px-5 py-3.5 bg-[#0B1F3B] text-white flex items-center justify-between gap-4 border-b border-[#C69738]">
              <div className="min-w-0">
                <h3 className="text-sm font-bold tracking-tight">Preview Curriculum Vitae (CV)</h3>
                <p className="text-[11px] text-slate-300 truncate">{previewFileName}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleDownloadPreviewPdf}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#C69738] hover:bg-[#b5862c] text-[#0B1F3B] rounded-lg transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Muat Turun PDF
                </button>
                <button
                  type="button"
                  onClick={handleClosePreviewModal}
                  className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label="Tutup Preview CV"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 p-3 overflow-hidden">
              <iframe
                src={previewPdfUrl}
                title="Preview Curriculum Vitae (CV)"
                className="w-full h-[72vh] rounded-lg border border-slate-200 bg-white"
              />
            </div>

            <div className="px-5 py-3 bg-white border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleClosePreviewModal}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleDownloadPreviewPdf}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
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
