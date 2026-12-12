import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildSafeDriveFilePrefix,
  getIabCertDisplayLabel,
  getProgramEvaluationRating,
  sortPublicationsDefault,
  sortQualificationsHighestFirst,
} from '../lib/constants';
import type {
  Certificate,
  CompetencyRecord,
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

export function isIgnoredCvValue(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  const normalized = String(val).trim().toLowerCase();
  if (!normalized) return true;
  return IGNORED_CV_VALUES.has(normalized);
}

export function generateProfessionalProfilePdf(
  bundle: ProfilePdfBundle,
  templateType: 'ringkas' | 'lengkap' = 'lengkap'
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
    publications,
    photoDataUrl,
  } = bundle;

  const sortedQualifications = sortQualificationsHighestFirst(qualifications);
  const sortedPublications = sortPublicationsDefault(publications);
  const researchPubs = sortedPublications.filter((p) => p.type === 'Penyelidikan');
  const publishingPubs = sortedPublications.filter((p) => p.type !== 'Penyelidikan');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const nowStr = new Date().toLocaleString('ms-MY', {
    dateStyle: 'long',
    timeStyle: 'short',
  });
  const dataVersion = `v-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`;

  // Official IAB Navy Header Banner
  doc.setFillColor(11, 31, 59); // #0B1F3B
  doc.rect(0, 0, 210, 34, 'F');
  doc.setFillColor(198, 151, 56); // #C69738 gold stripe
  doc.rect(0, 34, 210, 1.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('INSTITUT AMINUDDIN BAKI (IAB)', 14, 13);
  doc.setFontSize(9.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(226, 232, 240);
  doc.text('KEMENTERIAN PENDIDIKAN', 14, 19);
  doc.setTextColor(245, 208, 118);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(
    templateType === 'ringkas' ? 'CURRICULUM VITAE (CV) - RINGKAS' : 'CURRICULUM VITAE (CV)',
    14,
    27
  );

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`ID Staf: ${profile.staffId}`, 196, 13, { align: 'right' });
  doc.text(`Dijana: ${nowStr}`, 196, 19, { align: 'right' });
  doc.text(`Versi: ${dataVersion}`, 196, 25, { align: 'right' });

  let cursorY = 44;

  // Identity + Optional Photo
  if (photoDataUrl) {
    try {
      doc.addImage(photoDataUrl, 'PNG', 162, cursorY, 34, 34);
      doc.setDrawColor(198, 151, 56);
      doc.setLineWidth(0.4);
      doc.rect(162, cursorY, 34, 34);
    } catch {
      // Skip image if unreadable
    }
  }

  const gradeParts = [
    !isIgnoredCvValue(profile.grade) ? `Hakiki: ${profile.grade}` : '',
    !isIgnoredCvValue(profile.kupGrade) ? `KUP: ${profile.kupGrade}` : '',
  ].filter(Boolean);
  const gradeText = gradeParts.join(' / ');

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text(!isIgnoredCvValue(profile.fullName) ? profile.fullName : profile.staffId, 14, cursorY + 6, {
    maxWidth: 142,
  });

  let lineY = cursorY + 14;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(51, 65, 85);

  const posLine = [
    !isIgnoredCvValue(profile.position) ? profile.position : '',
    gradeText ? `(${gradeText})` : '',
  ]
    .filter(Boolean)
    .join(' ');
  if (posLine) {
    doc.text(posLine, 14, lineY, { maxWidth: 142 });
    lineY += 6;
  }

  if (!isIgnoredCvValue(profile.departmentName)) {
    doc.text(profile.departmentName, 14, lineY, { maxWidth: 142 });
    lineY += 6;
  }

  if (!isIgnoredCvValue(profile.centerName)) {
    doc.text(profile.centerName, 14, lineY, { maxWidth: 142 });
    lineY += 6;
  }

  if (!isIgnoredCvValue(profile.officialEmail)) {
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(`Emel Rasmi: ${profile.officialEmail}`, 14, lineY);
    lineY += 6;
  }

  cursorY = Math.max(cursorY + 40, lineY + 4);

  const compItems = competencies?.items || [];
  const digitalExpertiseEntries = digitalExpertise?.entries || [];
  const appSummary = compItems
    .filter((i) => i.skillType === 'aplikasi')
    .map((i) => `${i.categoryName} (${i.level}, ${i.years} thn)`);
  const knowSummary = compItems
    .filter((i) => i.skillType !== 'aplikasi')
    .map((i) => `${i.categoryName} (${i.level}, ${i.years} thn)`);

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

  const getLastY = () =>
    ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || cursorY) + 6;

  if (templateType === 'ringkas') {
    const digitalRingkas =
      compItems.length > 0
        ? [
            appSummary.length ? `Aplikasi: ${appSummary.join(', ')}` : '',
            knowSummary.length ? `Pengetahuan: ${knowSummary.join(', ')}` : '',
          ]
            .filter(Boolean)
            .join('\n')
        : profile.digitalCompetencies?.length
        ? profile.digitalCompetencies.join(', ')
        : 'Tiada rekod';

    const iabRingkas =
      iabCertsAda.length > 0 || iabModulesList.length > 0
        ? [
            iabCertsAda.length
              ? `Pensijilan: ${iabCertsAda
                  .map((c) => `${getIabCertDisplayLabel(c.key, c.label)}${c.passYear ? ` (${c.passYear})` : ''}`)
                  .join(', ')}`
              : '',
            iabModulesList.length
              ? `Modul IAB: ${iabModulesList
                  .map((m) => `${m.moduleName} (${m.contribution}, ${m.year})`)
                  .join(', ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : 'Tiada rekod';

    const teachingRingkas =
      iabTeaching.length + schoolTeaching.length + extTeaching.length > 0
        ? [
            iabTeaching.length
              ? `Di IAB: ${iabTeaching.map((t) => `${t.moduleOrField} (${t.teachingType}, ${t.years} thn)`).join('; ')}`
              : '',
            schoolTeaching.length
              ? `Di Sekolah: ${schoolTeaching.map((s) => `${s.subject} (${s.years} thn)`).join('; ')}`
              : '',
            extTeaching.length
              ? `Luar: ${extTeaching.map((e) => `${e.institution} - ${e.moduleOrField} (${e.years} thn)`).join('; ')}`
              : '',
          ]
            .filter(Boolean)
            .join('\n')
        : expertise?.professionalExp || expertise?.teachingExp || 'Tiada rekod pengalaman mengajar.';

    const achRingkas =
      apcAwards.length + innovations.length + otherAch.length > 0
        ? [
            apcAwards.length ? `APC: ${apcAwards.map((a) => `${a.awardName} (${a.year})`).join(', ')}` : '',
            innovations.length ? `Inovasi: ${innovations.length} rekod` : '',
            otherAch.length ? `Pengiktirafan Lain: ${otherAch.length} rekod` : '',
          ]
            .filter(Boolean)
            .join(' | ')
        : 'Tiada rekod pencapaian.';

    const ringkasRows: [string, string][] = [];
    const jawatanVal = [
      !isIgnoredCvValue(profile.position) ? profile.position : '',
      gradeText ? `(${gradeText})` : '',
    ]
      .filter(Boolean)
      .join(' ');
    if (jawatanVal) ringkasRows.push(['Jawatan & Gred', jawatanVal]);

    const orgVal = [profile.centerName, profile.departmentName]
      .filter((v) => !isIgnoredCvValue(v))
      .join(' / ');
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
    ringkasRows.push(['Pengalaman Mengajar', teachingRingkas]);
    ringkasRows.push(['Kompetensi Digital & AI', digitalRingkas]);
    ringkasRows.push(['Kompetensi IAB', iabRingkas]);
    ringkasRows.push(['Ringkasan Pencapaian', achRingkas]);

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.5, fontSize: 8.5 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 50, fillColor: [248, 250, 252] },
        1: { cellWidth: 132 },
      },
      head: [['Ringkasan Curriculum Vitae (CV)', 'Butiran Rekod Rasmi']],
      body: ringkasRows,
    });
  } else {
    // =========================================================
    // CURRICULUM VITAE (CV) LENGKAP
    // =========================================================

    // 1. Semua Maklumat Profil Pegawai (kecuali TIADA, tiada pengisian, TIDAK BERKENAAN)
    const yearsVal =
      pii && (Boolean(pii.appointmentDate) || (pii.yearsOfService ?? 0) > 0)
        ? `${pii.yearsOfService ?? 0} tahun`
        : '';

    const rawProfileRows: Array<[string, unknown]> = [
      ['Nama Penuh', profile.fullName],
      ['ID Staf', profile.staffId],
      ['Emel Rasmi', profile.officialEmail],
      ['Nombor Telefon', pii?.phone],
      ['Jantina', pii?.gender],
      ['No. Kad Pengenalan', pii?.icNumber],
      ['Maklumat Hubungan Lain', pii?.altContact],
      ['Jawatan', profile.position],
      ['Gred Hakiki', profile.grade],
      ['Gred KUP', profile.kupGrade],
      ['Skim Perkhidmatan', profile.scheme],
      ['Tarikh Lantikan', pii?.appointmentDate],
      ['Status Perkhidmatan', pii?.serviceStatus],
      ['Pengalaman Perkhidmatan', yearsVal],
      [
        'Pensyarah / Tenaga Pengajar IAB',
        typeof profile.isLecturer === 'boolean'
          ? profile.isLecturer
            ? 'Ya (Pensyarah / Tenaga Pengajar IAB)'
            : 'Tidak (Bukan Pensyarah)'
          : '',
      ],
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

    autoTable(doc, {
      startY: cursorY,
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.5, fontSize: 8.5 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 60, fillColor: [248, 250, 252] },
        1: { cellWidth: 122 },
      },
      head: [['1. Profil Pegawai (Maklumat Peribadi, Perkhidmatan & Organisasi)', 'Maklumat Direkodkan']],
      body:
        filteredProfileRows.length > 0
          ? filteredProfileRows
          : [['Maklumat Profil', 'Tiada maklumat direkodkan']],
    });

    // 2. Kelulusan Akademik
    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.5 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 32 },
        2: { cellWidth: 58 },
        3: { cellWidth: 60 },
        4: { cellWidth: 20, halign: 'center' },
      },
      head: [['2. Kelulusan Akademik', 'Tahap', 'Institusi', 'Bidang Pengajian', 'Tahun']],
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

    // 3. Pengalaman Mengajar (Di IAB, Di Sekolah, Luar)
    const teachingRows: string[][] = [
      ...iabTeaching.map((t, i) => [
        `${i + 1}.`,
        'Di IAB',
        t.moduleOrField,
        t.teachingType,
        `${t.years} tahun`,
      ]),
      ...schoolTeaching.map((s, i) => [
        `${i + 1}.`,
        'Di Sekolah',
        s.subject,
        'Mata Pelajaran Sekolah',
        `${s.years} tahun`,
      ]),
      ...extTeaching.map((e, i) => [
        `${i + 1}.`,
        `Luar (${e.institution})`,
        e.moduleOrField,
        e.teachingType,
        `${e.years} tahun`,
      ]),
    ];

    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.5 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 32 },
        2: { cellWidth: 70 },
        3: { cellWidth: 46 },
        4: { cellWidth: 22, halign: 'center' },
      },
      head: [['3. Pengalaman Mengajar', 'Kategori', 'Bidang / Modul / Subjek', 'Jenis Pengajaran', 'Tempoh']],
      body:
        teachingRows.length > 0
          ? teachingRows
          : [['-', '-', 'Tiada rekod pengalaman mengajar didaftarkan', '-', '-']],
    });

    // 4. Fungsi Teras IAB (Fungsi 1 - 6)
    const f1Trainings = staffFunctions?.trainings || [];
    const f1Programs = staffFunctions?.programManagements || [];
    const f2Consults = staffFunctions?.consultations || [];
    const f5Npqel = staffFunctions?.npqelSupervisions || [];
    const f5Evals = staffFunctions?.programEvaluations || [];
    const f6Think = staffFunctions?.thinkTankEntries || [];

    const functionSummaryRows: string[][] = [
      ...f1Trainings.map((t) => ['Fungsi 1: Latihan dan Pembangunan', t.moduleName, t.role, t.year]),
      ...f1Programs.map((p) => ['Fungsi 1: Latihan dan Pembangunan', p.programName, p.role, p.year]),
      ...f2Consults.map((c) => [
        'Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)',
        c.title,
        c.role,
        c.year,
      ]),
      ...researchPubs.map((r) => [
        'Fungsi 3: Penyelidikan',
        r.title,
        r.achievement || r.publisherOrVenue || 'Penyelidik',
        r.year,
      ]),
      ...publishingPubs.map((p) => [
        `Fungsi 4: ${p.type}`,
        p.title,
        p.publisherOrVenue || p.achievement || '-',
        p.year,
      ]),
      ...f5Npqel.map((n) => [
        'Fungsi 5: Pentaksiran (Penyeliaan NPQEL)',
        `${n.participantName} (${n.participantClass})`,
        'Penyelia',
        n.year,
      ]),
      ...f5Evals.map((e) => [
        'Fungsi 5: Pentaksiran (Penilaian Program)',
        e.programName,
        `${e.role} · Skor ${e.score}% (${getProgramEvaluationRating(e.score)})`,
        e.year,
      ]),
      ...f6Think.map((tk) => [
        'Fungsi 6: Pasukan Pemikir',
        `${tk.committeeName} [${tk.level}]`,
        `${tk.role} (${tk.activeStatus})`,
        tk.year,
      ]),
    ];

    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.4 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 50 },
        1: { cellWidth: 74 },
        2: { cellWidth: 38 },
        3: { cellWidth: 20, halign: 'center' },
      },
      head: [['4. Penglibatan 6 Fungsi Teras IAB', 'Program / Tajuk / Jawatankuasa', 'Peranan / Butiran', 'Tahun']],
      body:
        functionSummaryRows.length > 0
          ? functionSummaryRows
          : [['-', 'Tiada penglibatan fungsi teras IAB direkodkan', '-', '-']],
    });

    // 5. Kompetensi IAB & Kompetensi Digital dan AI
    if (iabCompetencies) {
      autoTable(doc, {
        startY: getLastY(),
        theme: 'grid',
        styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.5 },
        headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
        bodyStyles: { textColor: [30, 41, 59] },
        columnStyles: {
          0: { cellWidth: 147 },
          1: { cellWidth: 35, halign: 'center' },
        },
        head: [['5A. Kompetensi IAB — Pensijilan', 'Tahun Lulus']],
        body:
          iabCertsAda.length > 0
            ? iabCertsAda.map((c) => [getIabCertDisplayLabel(c.key, c.label), c.passYear || '-'])
            : [['Tiada rekod pensijilan IAB', '-']],
      });

      autoTable(doc, {
        startY: getLastY(),
        theme: 'grid',
        styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.5 },
        headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
        bodyStyles: { textColor: [30, 41, 59] },
        columnStyles: {
          0: { cellWidth: 92 },
          1: { cellWidth: 20, halign: 'center' },
          2: { cellWidth: 50 },
          3: { cellWidth: 20, halign: 'center' },
        },
        head: [['5B. Kompetensi IAB — Modul / CPD', 'Tahun', 'Sumbangan', 'Status']],
        body:
          iabModulesList.length > 0
            ? iabModulesList.map((m) => [m.moduleName, m.year, m.contribution, m.activeStatus])
            : [['Tiada sumbangan modul/CPD direkodkan', '-', '-', '-']],
      });
    }

    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.4 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 62 },
        1: { cellWidth: 60 },
        2: { cellWidth: 60 },
      },
      head: [['5C. Kepakaran Utama Digital & AI (Kategori Kepakaran)', 'Domain', 'Subkepakaran']],
      body:
        digitalExpertiseEntries.length > 0
          ? digitalExpertiseEntries.map((de) => [
              `${de.categoryCode} – ${de.categoryName}`,
              `${de.domainCode} ${de.domainName}`,
              de.subExpertise,
            ])
          : [['Tiada rekod Kepakaran Utama Digital dan AI', '-', '-']],
    });

    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.4 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 74 },
        1: { cellWidth: 52 },
        2: { cellWidth: 30, halign: 'center' },
        3: { cellWidth: 26, halign: 'center' },
      },
      head: [['5D. Kompetensi Digital & AI (Kemahiran)', 'Kategori', 'Tahap', 'Pengalaman']],
      body:
        compItems.length > 0
          ? compItems.map((c) => [
              c.categoryName,
              c.skillType === 'aplikasi' ? 'Kemahiran Aplikasi' : 'Kemahiran Pengetahuan',
              c.level,
              `${c.years} tahun`,
            ])
          : [['Tiada kemahiran digital/AI direkodkan', '-', '-', '-']],
    });

    // 6. Rekod Pencapaian & Pengiktirafan
    const achievementRows: string[][] = [
      ...apcAwards.map((a) => [
        'A. Anugerah APC',
        a.awardName,
        a.certificateDriveFileId ? 'Sijil Ada' : 'Tiada',
        a.year,
      ]),
      ...innovations.map((inv) => [
        `B. Inovasi (${inv.innovationType})`,
        inv.projectName,
        `${inv.role} · ${inv.level}${inv.recognition ? ` · ${inv.recognition}` : ''}`,
        inv.year,
      ]),
      ...otherAch.map((o) => [
        `C. ${o.achievementType}`,
        o.title,
        `${o.role} · ${o.organization || '-'} (${o.level})`,
        o.dateOrYear,
      ]),
    ];

    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.5 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 40 },
        1: { cellWidth: 52 },
        2: { cellWidth: 70 },
        3: { cellWidth: 20, halign: 'center' },
      },
      head: [['6. Rekod Pencapaian', 'Nama / Tajuk', 'Peranan & Pengiktirafan / Butiran', 'Tahun / Tarikh']],
      body:
        achievementRows.length > 0
          ? achievementRows
          : [['-', 'Tiada rekod pencapaian didaftarkan', '-', '-']],
    });

    // 7. Sumbangan Luar (Nama Aktiviti / Program, Peranan Pegawai, Tahun sahaja)
    autoTable(doc, {
      startY: getLastY(),
      theme: 'grid',
      styles: { overflow: 'linebreak', cellPadding: 2.4, fontSize: 8.5 },
      headStyles: { fillColor: [11, 31, 59], textColor: 255, fontSize: 9, fontStyle: 'bold' },
      bodyStyles: { textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 102 },
        1: { cellWidth: 58 },
        2: { cellWidth: 22, halign: 'center' },
      },
      head: [['7. Sumbangan Luar (Nama Aktiviti / Program)', 'Peranan Pegawai', 'Tahun']],
      body:
        externalContributions.length > 0
          ? externalContributions.map((ec) => [ec.activityName, ec.role, ec.year])
          : [['Tiada rekod Sumbangan Luar didaftarkan', '-', '-']],
    });
  }

  // Footer page numbering
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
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
