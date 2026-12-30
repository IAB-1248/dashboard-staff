import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildSafeDriveFilePrefix,
  formatApproxYearsDisplay,
  formatOrganizationWithState,
  getIabCertDisplayLabel,
  getProgramEvaluationRating,
  sortPublicationsDefault,
  sortQualificationsHighestFirst,
} from '../lib/constants';
import type {
  AttendedCourseRecord,
  Certificate,
  CompetencyRecord,
  DigitalExpertiseRecord,
  ExpertiseRecord,
  ExternalContributionRecord,
  IabCompetencyRecord,
  Publication,
  Qualification,
  ServiceHistoryRecord,
  StaffAchievementsRecord,
  StaffFunctionsRecord,
  StaffPrivatePII,
  StaffProfile,
  TeachingExperienceRecord,
} from '../types/iab';

export type CvSectionId = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export const CV_SECTION_OPTIONS: Array<{
  id: CvSectionId;
  label: string;
  shortLabel: string;
}> = [
  { id: 1, label: '1. Profil Pegawai', shortLabel: '1. Profil Pegawai' },
  { id: 2, label: '2. Kelulusan Akademik', shortLabel: '2. Kelulusan Akademik' },
  { id: 3, label: '3. Pengalaman Mengajar', shortLabel: '3. Pengalaman Mengajar' },
  {
    id: 4,
    label: '4. Penglibatan Dalam 6 Fungsi Teras IAB',
    shortLabel: '4. 6 Fungsi Teras IAB',
  },
  {
    id: 5,
    label: '5. Kompetensi IAB & Kompetensi Digital dan AI',
    shortLabel: '5. Kompetensi IAB & Digital',
  },
  {
    id: 6,
    label: '6. Rekod Pencapaian & Pengiktirafan',
    shortLabel: '6. Pencapaian & Pengiktirafan',
  },
  { id: 7, label: '7. Kursus Dihadiri', shortLabel: '7. Kursus Dihadiri' },
  { id: 8, label: '8. Sumbangan Luar', shortLabel: '8. Sumbangan Luar' },
  { id: 9, label: '9. Sejarah Perkhidmatan', shortLabel: '9. Sejarah Perkhidmatan' },
];

export const ALL_CV_SECTION_IDS: CvSectionId[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export interface ProfilePdfBundle {
  profile: StaffProfile;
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
  photoDataUrl?: string | null;
}

const IGNORED_CV_VALUES = new Set([
  '-',
  '--',
  'tiada',
  'tiada pengisian',
  'tiada maklumat',
  'tidak berkenaan',
  'belum diisi',
  'terhad / belum diisi',
  'jawatan belum diisi',
  'jabatan belum diisi',
  'pusat belum diisi',
  'tiada nama direkodkan',
  'null',
  'undefined',
]);

const UPPERCASE_ACRONYMS = new Set([
  'ICT',
  'IAB',
  'AI',
  'NPQEL',
  'STEM',
  'HRMIS',
  'KPM',
  'PPD',
  'JPN',
  'TVET',
  'PDPR',
  'PJJ',
  'SQL',
  'PKPO',
  'PKP',
  'IPG',
  'MOE',
]);

export function isIgnoredCvValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  const normalized = String(val).trim().toLowerCase();
  if (!normalized) return true;
  return IGNORED_CV_VALUES.has(normalized);
}

export function formatOrgTitleCase(val: string | undefined | null): string {
  if (!val) return '';
  return val
    .trim()
    .split(/\s+/)
    .map((word) => {
      const stripped = word.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
      const upperStripped = stripped.toUpperCase();
      if (upperStripped && UPPERCASE_ACRONYMS.has(upperStripped)) {
        return word.toUpperCase();
      }
      if (/^\([A-Za-z0-9]+\)$/.test(word) && word.length <= 7) {
        return word.toUpperCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

export function generateProfessionalProfilePdf(
  bundle: ProfilePdfBundle,
  templateType: 'ringkas' | 'lengkap' = 'lengkap',
  selectedYear: string = 'ALL',
  selectedSections: CvSectionId[] = ALL_CV_SECTION_IDS
): { blob: Blob; fileName: string; dataVersion: string } {
  const {
    profile,
    pii,
    qualifications,
    expertise,
    competencies,
    digitalExpertise,
    iabCompetencies,
    staffFunctions,
    staffAchievements,
    teachingExperience,
    externalContributions = [],
    attendedCourses = [],
    serviceHistory = [],
    publications,
    photoDataUrl,
  } = bundle;

  const includedSections = new Set<CvSectionId>(
    selectedSections.length > 0 ? selectedSections : ALL_CV_SECTION_IDS
  );

  const yearMatches = (yearVal: string | undefined | null) =>
    selectedYear === 'ALL' || String(yearVal || '').trim() === selectedYear;

  const sortedQualifications = sortQualificationsHighestFirst(qualifications);
  const sortedPublications = sortPublicationsDefault(publications);
  const researchPubs = sortedPublications
    .filter((p) => p.type === 'Penyelidikan')
    .filter((p) => yearMatches(p.year));
  const publishingPubs = sortedPublications
    .filter((p) => p.type !== 'Penyelidikan')
    .filter((p) => yearMatches(p.year));

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const nowDate = new Date();
  const todayFormatted = nowDate.toLocaleDateString('ms-MY', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const nowStr = nowDate.toLocaleString('ms-MY', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
  const dataVersion = `v-${nowDate.toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;

  // Header Banner: CURRICULUM VITAE (CV) sahaja (tanpa INSTITUT AMINUDDIN BAKI (IAB) KEMENTERIAN PENDIDIKAN)
  doc.setFillColor(11, 31, 59); // #0B1F3B
  doc.rect(0, 0, 210, 26, 'F');
  doc.setFillColor(198, 151, 56); // #C69738 gold stripe
  doc.rect(0, 26, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(
    templateType === 'ringkas' ? 'CURRICULUM VITAE (CV) - RINGKAS' : 'CURRICULUM VITAE (CV)',
    14,
    16
  );

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Tarikh: ${todayFormatted}`, 196, 12, { align: 'right' });
  doc.text(`Dijana: ${nowStr}`, 196, 17.5, { align: 'right' });

  let cursorY = 36;

  // Identity + Optional Photo
  if (photoDataUrl) {
    try {
      const imgFmt =
        photoDataUrl.startsWith('data:image/jpeg') || photoDataUrl.startsWith('data:image/jpg')
          ? 'JPEG'
          : 'PNG';
      doc.addImage(photoDataUrl, imgFmt, 162, cursorY, 34, 34);
      doc.setDrawColor(198, 151, 56);
      doc.setLineWidth(0.4);
      doc.rect(162, cursorY, 34, 34);
    } catch {
      // Skip image if unreadable
    }
  }

  const gradeParts = [
    !isIgnoredCvValue(profile.grade) ? `Gred: ${profile.grade}` : '',
    !isIgnoredCvValue(profile.kupGrade) ? `KUP: ${profile.kupGrade}` : '',
  ].filter(Boolean);
  const gradeText = gradeParts.join(' · ');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(
    !isIgnoredCvValue(profile.fullName) ? profile.fullName : 'Pegawai IAB',
    14,
    cursorY + 6,
    { maxWidth: 142 }
  );

  let lineY = cursorY + 13.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(51, 65, 85);

  const posLine = [
    !isIgnoredCvValue(profile.position) ? profile.position : '',
    gradeText,
  ]
    .filter(Boolean)
    .join(' · ');
  if (posLine) {
    doc.text(posLine, 14, lineY, { maxWidth: 142 });
    lineY += 5.5;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(51, 65, 85);

  const deptFormatted = !isIgnoredCvValue(profile.departmentName)
    ? formatOrgTitleCase(profile.departmentName)
    : '';
  const centerFormatted = !isIgnoredCvValue(profile.centerName)
    ? formatOrgTitleCase(profile.centerName)
    : '';

  if (deptFormatted) {
    doc.text(deptFormatted, 14, lineY, { maxWidth: 142 });
    lineY += 5.2;
  }

  if (centerFormatted) {
    doc.text(centerFormatted, 14, lineY, { maxWidth: 142 });
    lineY += 5.2;
  }

  doc.text('Institut Aminuddin Baki', 14, lineY, { maxWidth: 142 });
  lineY += 5.5;

  const contactLine = [
    !isIgnoredCvValue(profile.officialEmail) ? `Emel Rasmi: ${profile.officialEmail}` : '',
    !isIgnoredCvValue(pii?.phone) ? `Tel: ${pii?.phone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  if (contactLine) {
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(contactLine, 14, lineY, { maxWidth: 142 });
    lineY += 5.5;
  }

  cursorY = Math.max(cursorY + 40, lineY + 4);

  const compItems = competencies?.items || [];
  const digitalExpertiseEntries = digitalExpertise?.entries || [];

  const iabCertsAda = (iabCompetencies?.certifications || []).filter((c) => c.status === 'Ada');
  const iabModulesList = iabCompetencies?.modules || [];
  const iabTeaching = teachingExperience?.iabTeachingList || expertise?.iabTeachingList || [];
  const schoolTeaching =
    teachingExperience?.schoolTeachingList || expertise?.schoolTeachingList || [];
  const extTeaching =
    teachingExperience?.externalTeachingList || expertise?.externalTeachingList || [];

  const apcAwards = staffAchievements?.apcAwards || [];
  const innovations = staffAchievements?.innovations || [];
  const otherAch = staffAchievements?.otherAchievements || [];

  const filteredExternalContributions = externalContributions.filter((ec) => yearMatches(ec.year));
  const filteredAttendedCourses = attendedCourses.filter((ac) => yearMatches(ac.year));
  const activeServiceHistory = [...serviceHistory]
    .filter((sh) => sh.status !== 'archived')
    .sort((a, b) => {
      const endDiff = Number(b.endYear || 0) - Number(a.endYear || 0);
      if (endDiff !== 0) return endDiff;
      return Number(b.startYear || 0) - Number(a.startYear || 0);
    });

  const syncCursorFromTable = () => {
    cursorY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ||
        cursorY) + 7;
  };

  const ensureSpace = (minSpace = 30) => {
    if (cursorY + minSpace > 276) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const drawSectionTitle = (title: string, minFollowingSpace = 28) => {
    ensureSpace(minFollowingSpace);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(11, 31, 59);
    doc.text(title.toUpperCase(), 14, cursorY);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.35);
    doc.line(14, cursorY + 1.8, 196, cursorY + 1.8);
    cursorY += 5.5;
  };

  const drawSubTableTitle = (title: string, minFollowingSpace = 24) => {
    ensureSpace(minFollowingSpace);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(11, 31, 59);
    doc.text(title, 14, cursorY);
    cursorY += 3;
  };

  const drawEmptyNote = (message: string) => {
    ensureSpace(12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(message, 14, cursorY + 1);
    cursorY += 7;
  };

  const baseTableStyles = {
    theme: 'grid' as const,
    margin: { left: 14, right: 14, top: 16, bottom: 18 },
    styles: { overflow: 'linebreak' as const, cellPadding: 2.4, fontSize: 8.4 },
    headStyles: {
      fillColor: [241, 245, 249] as [number, number, number],
      textColor: [51, 65, 85] as [number, number, number],
      fontSize: 8.2,
      fontStyle: 'bold' as const,
      lineColor: [203, 213, 225] as [number, number, number],
      lineWidth: 0.25,
    },
    bodyStyles: {
      textColor: [30, 41, 59] as [number, number, number],
      lineColor: [226, 232, 240] as [number, number, number],
      lineWidth: 0.2,
    },
  };

  if (templateType === 'ringkas') {
    const ringkasRows: [string, string][] = [];
    const jawatanVal = [
      !isIgnoredCvValue(profile.position) ? profile.position : '',
      gradeText ? `(${gradeText})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (jawatanVal) ringkasRows.push(['Jawatan & Gred', jawatanVal]);

    const orgVal = [centerFormatted, deptFormatted].filter(Boolean).join(' / ');
    if (orgVal) ringkasRows.push(['Pusat / Jabatan', orgVal]);

    if (sortedQualifications[0]) {
      ringkasRows.push([
        'Kelayakan Akademik Tertinggi',
        `${sortedQualifications[0].level} — ${sortedQualifications[0].fieldOfStudy} (${sortedQualifications[0].institution}, ${sortedQualifications[0].graduationYear})`,
      ]);
    } else if (!isIgnoredCvValue(profile.highestQualification)) {
      ringkasRows.push(['Kelayakan Akademik Tertinggi', profile.highestQualification]);
    }

    if (!isIgnoredCvValue(profile.primaryExpertise)) {
      ringkasRows.push(['Kepakaran Utama', profile.primaryExpertise]);
    }

    if (filteredAttendedCourses.length > 0) {
      const totalCourseDays = filteredAttendedCourses.reduce(
        (sum, ac) => sum + (Number(ac.durationDays) || 0),
        0
      );
      ringkasRows.push([
        `Kursus Dihadiri${selectedYear !== 'ALL' ? ` (${selectedYear})` : ''}`,
        `${filteredAttendedCourses.length} program (${totalCourseDays} hari)`,
      ]);
    }

    drawSectionTitle('Ringkasan Curriculum Vitae (CV)', 40);
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 55, fillColor: [248, 250, 252] },
        1: { cellWidth: 127 },
      },
      head: [['Perkara', 'Butiran Rekod Rasmi']],
      body: ringkasRows.length > 0 ? ringkasRows : [['Maklumat Profil', 'Tiada maklumat direkodkan']],
    });
    syncCursorFromTable();
  } else {
    const yearSuffix = selectedYear !== 'ALL' ? ` (Tahun ${selectedYear})` : '';

    // =========================================================
    // 1. PROFIL PEGAWAI
    // =========================================================
    if (includedSections.has(1)) {
      const yearsVal =
        pii && (Boolean(pii.appointmentDate) || (pii.yearsOfService ?? 0) > 0)
          ? `${pii.yearsOfService ?? 0} tahun`
          : '';

      const rawProfileRows: Array<[string, unknown]> = [
        ['Nama Penuh', profile.fullName],
        ['Emel Rasmi', profile.officialEmail],
        ['Nombor Telefon', pii?.phone],
        ['Jantina', pii?.gender],
        ['No. Kad Pengenalan', pii?.icNumber],
        ['Maklumat Hubungan Lain', pii?.altContact],
        ['Jawatan', profile.position],
        ['Gred Hakiki', profile.grade],
        ['Gred KUP', profile.kupGrade],
        ['Skim Perkhidmatan', profile.scheme],
        ['Tarikh Lantikan Pertama', pii?.appointmentDate],
        ['Status Perkhidmatan', pii?.serviceStatus],
        ['Pengalaman Perkhidmatan', yearsVal],
        ['Pusat', profile.centerName],
        ['Jabatan', profile.departmentName],
        ['Unit', profile.unit],
        ['Jawatan Organisasi', profile.orgPosition],
        ['Ketua Pusat', profile.headOfCenter],
        ['Ketua Jabatan', profile.headOfDepartment],
      ];

      const filteredProfileRows = rawProfileRows
        .filter(([, val]) => !isIgnoredCvValue(val))
        .map(([label, val]) => [label, String(val).trim()]);

      drawSectionTitle('1. Profil Pegawai', 36);
      autoTable(doc, {
        ...baseTableStyles,
        startY: cursorY,
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 62, fillColor: [248, 250, 252] },
          1: { cellWidth: 120 },
        },
        head: [['Perkara', 'MAKLUMAT PERIBADI']],
        body:
          filteredProfileRows.length > 0
            ? filteredProfileRows
            : [['Maklumat Profil', 'Tiada maklumat direkodkan']],
      });
      syncCursorFromTable();
    }

    // =========================================================
    // 2. KELULUSAN AKADEMIK
    // =========================================================
    if (includedSections.has(2)) {
      drawSectionTitle('2. Kelulusan Akademik', 32);
      autoTable(doc, {
        ...baseTableStyles,
        startY: cursorY,
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 32 },
          2: { cellWidth: 58 },
          3: { cellWidth: 60 },
          4: { cellWidth: 20, halign: 'center' },
        },
        head: [['Bil.', 'Tahap', 'Institusi', 'Bidang Pengajian', 'Tahun']],
        body:
          sortedQualifications.length > 0
            ? sortedQualifications.map((q, idx) => [
                `${idx + 1}.`,
                q.level,
                q.institution,
                q.fieldOfStudy,
                q.graduationYear,
              ])
            : [['-', '-', 'Tiada kelayakan akademik direkodkan', '-', '-']],
      });
      syncCursorFromTable();
    }

    // =========================================================
    // 3. PENGALAMAN MENGAJAR
    // =========================================================
    if (includedSections.has(3)) {
      drawSectionTitle('3. Pengalaman Mengajar', 32);
      if (iabTeaching.length === 0 && schoolTeaching.length === 0 && extTeaching.length === 0) {
        drawEmptyNote('Tiada rekod pengalaman mengajar didaftarkan.');
      } else {
        if (iabTeaching.length > 0) {
          drawSubTableTitle('A. Pengalaman Mengajar di IAB');
          autoTable(doc, {
            ...baseTableStyles,
            startY: cursorY,
            columnStyles: {
              0: { cellWidth: 12, halign: 'center' },
              1: { cellWidth: 78 },
              2: { cellWidth: 64 },
              3: { cellWidth: 28, halign: 'center' },
            },
            head: [['Bil.', 'Bidang / Modul', 'Jenis Pengajaran', 'Tempoh']],
            body: iabTeaching.map((t, i) => [
              `${i + 1}.`,
              t.moduleOrField,
              t.teachingType,
              formatApproxYearsDisplay(undefined, t.years),
            ]),
          });
          syncCursorFromTable();
        }

        if (schoolTeaching.length > 0) {
          drawSubTableTitle('B. Pengalaman Mengajar di Sekolah');
          autoTable(doc, {
            ...baseTableStyles,
            startY: cursorY,
            columnStyles: {
              0: { cellWidth: 12, halign: 'center' },
              1: { cellWidth: 142 },
              2: { cellWidth: 28, halign: 'center' },
            },
            head: [['Bil.', 'Mata Pelajaran', 'Tempoh']],
            body: schoolTeaching.map((s, i) => [
              `${i + 1}.`,
              s.subject,
              formatApproxYearsDisplay(undefined, s.years),
            ]),
          });
          syncCursorFromTable();
        }

        if (extTeaching.length > 0) {
          drawSubTableTitle('C. Pengalaman Mengajar Selain Di IAB & Sekolah');
          autoTable(doc, {
            ...baseTableStyles,
            startY: cursorY,
            columnStyles: {
              0: { cellWidth: 12, halign: 'center' },
              1: { cellWidth: 50 },
              2: { cellWidth: 52 },
              3: { cellWidth: 40 },
              4: { cellWidth: 28, halign: 'center' },
            },
            head: [['Bil.', 'Institusi / Organisasi', 'Bidang / Modul', 'Jenis Pengajaran', 'Tempoh']],
            body: extTeaching.map((e, i) => [
              `${i + 1}.`,
              e.institution,
              e.moduleOrField,
              e.teachingType,
              formatApproxYearsDisplay(undefined, e.years),
            ]),
          });
          syncCursorFromTable();
        }
      }
    }

    // =========================================================
    // 4. PENGLIBATAN DALAM 6 FUNGSI TERAS IAB (DITAPIS MENGIKUT TAHUN)
    // =========================================================
    if (includedSections.has(4)) {
      const f1Trainings = (staffFunctions?.trainings || []).filter((t) => yearMatches(t.year));
      const f1Programs = (staffFunctions?.programManagements || []).filter((p) =>
        yearMatches(p.year)
      );
      const fungsi1Items = [
        ...f1Trainings.map((t) => ({ name: t.moduleName, role: t.role, year: t.year })),
        ...f1Programs.map((p) => ({ name: p.programName, role: p.role, year: p.year })),
      ];
      const f2Consults = (staffFunctions?.consultations || []).filter((c) => yearMatches(c.year));
      const f5Npqel = (staffFunctions?.npqelSupervisions || []).filter((n) => yearMatches(n.year));
      const f5Evals = (staffFunctions?.programEvaluations || []).filter((e) => yearMatches(e.year));
      const f5Combined = [
        ...f5Npqel.map((n) => ({
          type: 'Penyeliaan NPQEL',
          item: `${n.participantName} (Kelas ${n.participantClass})`,
          detail: 'Penyelia',
          year: n.year,
        })),
        ...f5Evals.map((e) => ({
          type: 'Penilaian Program',
          item: e.programName,
          detail: `${e.role} · Skor ${e.score}% (${getProgramEvaluationRating(e.score)})`,
          year: e.year,
        })),
      ];
      const f6Think = (staffFunctions?.thinkTankEntries || []).filter((tk) => yearMatches(tk.year));

      drawSectionTitle(`4. Penglibatan Dalam 6 Fungsi Teras IAB${yearSuffix}`, 34);

      // Fungsi 1
      drawSubTableTitle('Fungsi 1: Latihan dan Pembangunan');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 100 },
        2: { cellWidth: 48 },
        3: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Nama Program', 'Peranan', 'Tahun']],
      body:
        fungsi1Items.length > 0
          ? fungsi1Items.map((item, idx) => [`${idx + 1}.`, item.name, item.role, item.year])
          : [['-', 'Tiada rekod latihan atau pengurusan program', '-', '-']],
    });
    syncCursorFromTable();

    // Fungsi 2
    drawSubTableTitle('Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 74 },
        2: { cellWidth: 28 },
        3: { cellWidth: 46 },
        4: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Tajuk / Program Konsultasi', 'Peringkat', 'Peranan', 'Tahun']],
      body:
        f2Consults.length > 0
          ? f2Consults.map((c, idx) => [`${idx + 1}.`, c.title, c.level || '-', c.role, c.year])
          : [['-', 'Tiada rekod konsultasi', '-', '-', '-']],
    });
    syncCursorFromTable();

    // Fungsi 3
    drawSubTableTitle('Fungsi 3: Penyelidikan');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 74 },
        2: { cellWidth: 28 },
        3: { cellWidth: 46 },
        4: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Tajuk Penyelidikan', 'Peringkat', 'Peranan / Pencapaian', 'Tahun']],
      body:
        researchPubs.length > 0
          ? researchPubs.map((r, idx) => [
              `${idx + 1}.`,
              r.title,
              r.level || '-',
              r.achievement || r.publisherOrVenue || 'Penyelidik',
              r.year,
            ])
          : [['-', 'Tiada rekod penyelidikan', '-', '-', '-']],
    });
    syncCursorFromTable();

    // Fungsi 4
    drawSubTableTitle('Fungsi 4: Penerbitan');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 28 },
        2: { cellWidth: 26 },
        3: { cellWidth: 58 },
        4: { cellWidth: 36 },
        5: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Kategori', 'Peringkat', 'Tajuk Penerbitan', 'Penerbit / Butiran', 'Tahun']],
      body:
        publishingPubs.length > 0
          ? publishingPubs.map((p, idx) => [
              `${idx + 1}.`,
              p.type,
              p.level || '-',
              p.title,
              p.publisherOrVenue || p.achievement || '-',
              p.year,
            ])
          : [['-', '-', '-', 'Tiada rekod penerbitan', '-', '-']],
    });
    syncCursorFromTable();

    // Fungsi 5 (Tanpa nama pusat)
    drawSubTableTitle('Fungsi 5: Pentaksiran');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 36 },
        2: { cellWidth: 64 },
        3: { cellWidth: 48 },
        4: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Jenis Pentaksiran', 'Program / Calon', 'Peranan & Skor', 'Tahun']],
      body:
        f5Combined.length > 0
          ? f5Combined.map((item, idx) => [
              `${idx + 1}.`,
              item.type,
              item.item,
              item.detail,
              item.year,
            ])
          : [['-', '-', 'Tiada rekod pentaksiran', '-', '-']],
    });
    syncCursorFromTable();

    // Fungsi 6
    drawSubTableTitle('Fungsi 6: Pasukan Pemikir');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 54 },
        2: { cellWidth: 28 },
        3: { cellWidth: 48 },
        4: { cellWidth: 18, halign: 'center' },
        5: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Nama Jawatankuasa', 'Peringkat', 'Peranan & Bidang Fokus', 'Tahun', 'Status']],
      body:
        f6Think.length > 0
          ? f6Think.map((tk, idx) => [
              `${idx + 1}.`,
              tk.committeeName,
              tk.level,
              `${tk.role} · ${tk.focusArea}`,
              tk.year,
              tk.activeStatus,
            ])
          : [['-', 'Tiada rekod keahlian pasukan pemikir', '-', '-', '-', '-']],
    });
    syncCursorFromTable();
    } // end section 4

    // =========================================================
    // 5. KOMPETENSI IAB & KOMPETENSI DIGITAL DAN AI
    // =========================================================
    if (includedSections.has(5)) {
      drawSectionTitle('5. Kompetensi IAB & Kompetensi Digital dan AI', 34);

      drawSubTableTitle('5A. Kompetensi IAB — Pensijilan');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 140 },
        2: { cellWidth: 30, halign: 'center' },
      },
      head: [['Bil.', 'Pensijilan', 'Tahun Lulus']],
      body:
        iabCertsAda.length > 0
          ? iabCertsAda.map((c, idx) => [
              `${idx + 1}.`,
              getIabCertDisplayLabel(c.key, c.label),
              c.passYear || '-',
            ])
          : [['-', 'Tiada rekod pensijilan IAB', '-']],
    });
    syncCursorFromTable();

    drawSubTableTitle('5B. Kompetensi IAB — Modul / CPD');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 86 },
        2: { cellWidth: 44 },
        3: { cellWidth: 18, halign: 'center' },
        4: { cellWidth: 22, halign: 'center' },
      },
      head: [['Bil.', 'Nama Modul / CPD', 'Sumbangan', 'Tahun', 'Status']],
      body:
        iabModulesList.length > 0
          ? iabModulesList.map((m, idx) => [
              `${idx + 1}.`,
              m.moduleName,
              m.contribution,
              m.year,
              m.activeStatus,
            ])
          : [['-', 'Tiada sumbangan modul/CPD direkodkan', '-', '-', '-']],
    });
    syncCursorFromTable();

    drawSubTableTitle('5C. Kepakaran Utama Digital dan AI');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 58 },
        2: { cellWidth: 56 },
        3: { cellWidth: 56 },
      },
      head: [['Bil.', 'Kategori Kepakaran', 'Domain', 'Subkepakaran']],
      body:
        digitalExpertiseEntries.length > 0
          ? digitalExpertiseEntries.map((de, idx) => [
              `${idx + 1}.`,
              `${de.categoryCode} – ${de.categoryName}`,
              `${de.domainCode} ${de.domainName}`,
              de.subExpertise,
            ])
          : [['-', 'Tiada rekod Kepakaran Utama Digital dan AI', '-', '-']],
    });
    syncCursorFromTable();

    drawSubTableTitle('5D. Kompetensi Digital dan AI (Kemahiran)');
    autoTable(doc, {
      ...baseTableStyles,
      startY: cursorY,
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 68 },
        2: { cellWidth: 46 },
        3: { cellWidth: 30, halign: 'center' },
        4: { cellWidth: 26, halign: 'center' },
      },
      head: [['Bil.', 'Kemahiran', 'Kategori', 'Tahap', 'Pengalaman']],
      body:
        compItems.length > 0
          ? compItems.map((c, idx) => [
              `${idx + 1}.`,
              c.categoryName,
              c.skillType === 'aplikasi' ? 'Kemahiran Aplikasi' : 'Kemahiran Pengetahuan',
              c.level,
              `${c.years} tahun`,
            ])
          : [['-', 'Tiada kemahiran digital/AI direkodkan', '-', '-', '-']],
    });
    syncCursorFromTable();
    } // end section 5

    // =========================================================
    // 6. REKOD PENCAPAIAN & PENGIKTIRAFAN
    // =========================================================
    if (includedSections.has(6)) {
      const achievementRows: string[][] = [
        ...apcAwards.map((a, idx) => [`${idx + 1}.`, 'Anugerah APC', a.awardName, '-', a.year]),
        ...innovations.map((inv, idx) => [
          `${apcAwards.length + idx + 1}.`,
          `Inovasi (${inv.innovationType})`,
          inv.projectName,
          `${inv.role} · Peringkat ${inv.level}${inv.recognition ? ` · ${inv.recognition}` : ''}`,
          inv.year,
        ]),
        ...otherAch.map((o, idx) => [
          `${apcAwards.length + innovations.length + idx + 1}.`,
          o.achievementType,
          o.title,
          `${o.role}${o.organization ? ` · ${o.organization}` : ''} (Peringkat ${o.level})${
            o.impact ? ` · Impak: ${o.impact}` : ''
          }`,
          o.dateOrYear,
        ]),
      ];

      drawSectionTitle('6. Rekod Pencapaian & Pengiktirafan', 32);
      autoTable(doc, {
        ...baseTableStyles,
        startY: cursorY,
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 40 },
          2: { cellWidth: 54 },
          3: { cellWidth: 54 },
          4: { cellWidth: 22, halign: 'center' },
        },
        head: [['Bil.', 'Kategori Pencapaian', 'Nama / Tajuk', 'Peranan & Butiran', 'Tahun / Tarikh']],
        body:
          achievementRows.length > 0
            ? achievementRows
            : [['-', '-', 'Tiada rekod pencapaian didaftarkan', '-', '-']],
      });
      syncCursorFromTable();
    }

    // =========================================================
    // 7. KURSUS DIHADIRI (DITAPIS MENGIKUT TAHUN)
    // =========================================================
    if (includedSections.has(7)) {
      drawSectionTitle(`7. Kursus Dihadiri${yearSuffix}`, 32);
      autoTable(doc, {
        ...baseTableStyles,
        startY: cursorY,
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 68 },
          2: { cellWidth: 28 },
          3: { cellWidth: 36 },
          4: { cellWidth: 38 },
        },
        head: [
          ['Bil.', 'Nama Program / Latihan / Kursus / Seminar', 'Peringkat', 'Tarikh & Tempoh', 'Penganjur'],
        ],
        body:
          filteredAttendedCourses.length > 0
            ? filteredAttendedCourses.map((ac, idx) => [
                `${idx + 1}.`,
                ac.courseName,
                ac.level,
                ac.dateOrDuration || `${ac.startDate} – ${ac.endDate} (${ac.durationDays} hari)`,
                ac.organizer,
              ])
            : [['-', 'Tiada rekod Kursus Dihadiri didaftarkan', '-', '-', '-']],
      });
      syncCursorFromTable();
    }

    // =========================================================
    // 8. SUMBANGAN LUAR (DITAPIS MENGIKUT TAHUN)
    // =========================================================
    if (includedSections.has(8)) {
      drawSectionTitle(`8. Sumbangan Luar${yearSuffix}`, 32);
      autoTable(doc, {
        ...baseTableStyles,
        startY: cursorY,
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 98 },
          2: { cellWidth: 50 },
          3: { cellWidth: 22, halign: 'center' },
        },
        head: [['Bil.', 'Nama Aktiviti / Program', 'Peranan Pegawai', 'Tahun']],
        body:
          filteredExternalContributions.length > 0
            ? filteredExternalContributions.map((ec, idx) => [
                `${idx + 1}.`,
                ec.activityName,
                ec.role,
                ec.year,
              ])
            : [['-', 'Tiada rekod Sumbangan Luar didaftarkan', '-', '-']],
      });
      syncCursorFromTable();
    }

    // =========================================================
    // 9. SEJARAH PERKHIDMATAN
    // =========================================================
    if (includedSections.has(9)) {
      drawSectionTitle('9. Sejarah Perkhidmatan', 32);
      autoTable(doc, {
        ...baseTableStyles,
        startY: cursorY,
        columnStyles: {
          0: { cellWidth: 12, halign: 'center' },
          1: { cellWidth: 58 },
          2: { cellWidth: 62 },
          3: { cellWidth: 26, halign: 'center' },
          4: { cellWidth: 24, halign: 'center' },
        },
        head: [['Bil.', 'Nama Jawatan', 'Nama Organisasi', 'Tahun Mula – Akhir', 'Tempoh']],
        body:
          activeServiceHistory.length > 0
            ? activeServiceHistory.map((sh, idx) => [
                `${idx + 1}.`,
                sh.positionTitle,
                formatOrganizationWithState(sh.organizationName, sh.state),
                `${sh.startYear} – ${sh.endYear}`,
                formatApproxYearsDisplay(sh.durationDisplay, sh.durationYears, '≈ < 1 tahun'),
              ])
            : [['-', 'Tiada rekod Sejarah Perkhidmatan didaftarkan', '-', '-', '-']],
      });
      syncCursorFromTable();
    }
  }

  // =========================================================
  // PENGESAHAN & RUANGAN TANDATANGAN DI BAHAGIAN PALING BAWAH
  // =========================================================
  ensureSpace(58);
  cursorY += 4;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.line(14, cursorY, 196, cursorY);
  cursorY += 8;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(30, 41, 59);
  doc.text('Saya sahkan maklumat dinyatakan adalah betul, benar dan tepat.', 14, cursorY);
  cursorY += 18;

  // Signature line
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(14, cursorY, 92, cursorY);
  cursorY += 5;

  const signerName = !isIgnoredCvValue(profile.fullName) ? profile.fullName : '';
  const signerPosition = !isIgnoredCvValue(profile.position) ? profile.position : '';

  if (signerName) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(11, 31, 59);
    doc.text(signerName, 14, cursorY);
    cursorY += 4.8;
  }

  if (signerPosition) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(signerPosition, 14, cursorY);
    cursorY += 4.8;
  }

  if (deptFormatted) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(deptFormatted, 14, cursorY);
    cursorY += 4.8;
  }

  if (centerFormatted) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    doc.text(centerFormatted, 14, cursorY);
    cursorY += 4.8;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(todayFormatted, 14, cursorY);

  // Footer page numbering
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Dokumen Rasmi Dalaman — Sistem Pengurusan Modal Insan dan Kepakaran IAB | Halaman ${i} daripada ${pageCount}`,
      14,
      289
    );
  }

  const safeName = buildSafeDriveFilePrefix(profile.fullName, profile.officialEmail, profile.staffId);
  const fileName = `CV_${templateType === 'ringkas' ? 'Ringkas_' : ''}${safeName}.pdf`;
  const blob = doc.output('blob');
  return { blob, fileName, dataVersion };
}
