import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  ImageRun,
} from 'docx';
import {
  buildSafeDriveFilePrefix,
  formatApproxYearsDisplay,
  formatOrganizationWithState,
  getIabCertDisplayLabel,
  getProgramEvaluationRating,
  sortPublicationsDefault,
  sortQualificationsHighestFirst,
} from '../lib/constants';
import {
  ALL_CV_SECTION_IDS,
  CvSectionId,
  ProfilePdfBundle,
  formatOrgTitleCase,
  isIgnoredCvValue,
} from './pdfGenerator';

const NAVY_HEX = '0B1F3B';
const GOLD_HEX = 'C69738';
const HEAD_BG_HEX = 'F1F5F9';
const LABEL_BG_HEX = 'F8FAFC';
const BORDER_HEX = 'CBD5E1';
const TEXT_DARK_HEX = '1E293B';
const TEXT_MUTED_HEX = '475569';

function decodeDataUrlToUint8Array(
  dataUrl: string
): { bytes: Uint8Array; type: 'jpg' | 'png' } | null {
  try {
    const match = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(dataUrl.trim());
    if (!match) return null;
    const rawType = match[1].toLowerCase();
    const imgType: 'jpg' | 'png' = rawType === 'png' ? 'png' : 'jpg';
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { bytes, type: imgType };
  } catch {
    return null;
  }
}

function makeCellParagraph(
  text: string,
  options?: { bold?: boolean; color?: string; size?: number; align?: (typeof AlignmentType)[keyof typeof AlignmentType] }
): Paragraph {
  return new Paragraph({
    alignment: options?.align ?? AlignmentType.LEFT,
    spacing: { before: 40, after: 40 },
    children: [
      new TextRun({
        text: text || '-',
        bold: options?.bold ?? false,
        color: options?.color ?? TEXT_DARK_HEX,
        size: options?.size ?? 18,
        font: 'Calibri',
      }),
    ],
  });
}

function makeStyledTable(
  headers: string[],
  rows: string[][],
  colWidthsPct: number[],
  options?: { centerCols?: number[]; firstColLabelStyle?: boolean }
): Table {
  const cellBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  };

  const centerSet = new Set(options?.centerCols || []);

  const headerRow = new TableRow({
    tableHeader: true,
    children: headers.map((headerText, idx) => {
      return new TableCell({
        width: { size: colWidthsPct[idx], type: WidthType.PERCENTAGE },
        shading: { type: ShadingType.CLEAR, color: 'auto', fill: HEAD_BG_HEX },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 80, bottom: 80, left: 100, right: 100 },
        borders: cellBorders,
        children: [
          makeCellParagraph(headerText.toUpperCase(), {
            bold: true,
            color: NAVY_HEX,
            size: 17,
            align: centerSet.has(idx) ? AlignmentType.CENTER : AlignmentType.LEFT,
          }),
        ],
      });
    }),
  });

  const bodyRows = rows.map(
    (row) =>
      new TableRow({
        cantSplit: true,
        children: row.map((val, idx) => {
          const isFirstLabel = Boolean(options?.firstColLabelStyle && idx === 0);
          return new TableCell({
            width: { size: colWidthsPct[idx], type: WidthType.PERCENTAGE },
            shading: isFirstLabel
              ? { type: ShadingType.CLEAR, color: 'auto', fill: LABEL_BG_HEX }
              : undefined,
            verticalAlign: VerticalAlign.TOP,
            margins: { top: 70, bottom: 70, left: 100, right: 100 },
            borders: cellBorders,
            children: [
              makeCellParagraph(val, {
                bold: isFirstLabel,
                color: isFirstLabel ? NAVY_HEX : TEXT_DARK_HEX,
                size: 18,
                align: centerSet.has(idx) ? AlignmentType.CENTER : AlignmentType.LEFT,
              }),
            ],
          });
        }),
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [headerRow, ...bodyRows],
  });
}

function makeSectionHeading(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 240, after: 100 },
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 8, color: BORDER_HEX },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        color: NAVY_HEX,
        size: 22,
        font: 'Calibri',
      }),
    ],
  });
}

function makeSubHeading(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 140, after: 70 },
    children: [
      new TextRun({
        text: title,
        bold: true,
        color: NAVY_HEX,
        size: 19,
        font: 'Calibri',
      }),
    ],
  });
}

function makeEmptyParagraph(text: string): Paragraph {
  return new Paragraph({
    spacing: { before: 60, after: 100 },
    children: [
      new TextRun({
        text,
        italics: true,
        color: TEXT_MUTED_HEX,
        size: 18,
        font: 'Calibri',
      }),
    ],
  });
}

export async function generateProfessionalProfileDocx(
  bundle: ProfilePdfBundle,
  selectedYear: string = 'ALL',
  selectedSections: CvSectionId[] = ALL_CV_SECTION_IDS
): Promise<{ blob: Blob; fileName: string }> {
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
  const yearSuffix = selectedYear !== 'ALL' ? ` (Tahun ${selectedYear})` : '';

  const nowDate = new Date();
  const todayFormatted = nowDate.toLocaleDateString('ms-MY', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const sortedQualifications = sortQualificationsHighestFirst(qualifications);
  const sortedPublications = sortPublicationsDefault(publications);
  const researchPubs = sortedPublications
    .filter((p) => p.type === 'Penyelidikan')
    .filter((p) => yearMatches(p.year));
  const publishingPubs = sortedPublications
    .filter((p) => p.type !== 'Penyelidikan')
    .filter((p) => yearMatches(p.year));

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

  const gradeParts = [
    !isIgnoredCvValue(profile.grade) ? `Gred: ${profile.grade}` : '',
    !isIgnoredCvValue(profile.kupGrade) ? `KUP: ${profile.kupGrade}` : '',
  ].filter(Boolean);
  const gradeText = gradeParts.join(' · ');

  const posLine = [
    !isIgnoredCvValue(profile.position) ? profile.position : '',
    gradeText,
  ]
    .filter(Boolean)
    .join(' · ');

  const deptFormatted = !isIgnoredCvValue(profile.departmentName)
    ? formatOrgTitleCase(profile.departmentName)
    : '';
  const centerFormatted = !isIgnoredCvValue(profile.centerName)
    ? formatOrgTitleCase(profile.centerName)
    : '';

  const contactLine = [
    !isIgnoredCvValue(profile.officialEmail) ? `Emel Rasmi: ${profile.officialEmail}` : '',
    !isIgnoredCvValue(pii?.phone) ? `Tel: ${pii?.phone}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const children: Array<Paragraph | Table> = [];

  // Top Header Banner Table
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 70, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY_HEX },
              margins: { top: 180, bottom: 180, left: 200, right: 120 },
              verticalAlign: VerticalAlign.CENTER,
              borders: {
                top: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
                left: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
                right: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
                bottom: { style: BorderStyle.SINGLE, size: 18, color: GOLD_HEX },
              },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: 'CURRICULUM VITAE (CV)',
                      bold: true,
                      color: 'FFFFFF',
                      size: 30,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 30, type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: NAVY_HEX },
              margins: { top: 180, bottom: 180, left: 120, right: 200 },
              verticalAlign: VerticalAlign.CENTER,
              borders: {
                top: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
                left: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
                right: { style: BorderStyle.NONE, size: 0, color: NAVY_HEX },
                bottom: { style: BorderStyle.SINGLE, size: 18, color: GOLD_HEX },
              },
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: 'TARIKH',
                      color: 'CBD5E1',
                      size: 15,
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [
                    new TextRun({
                      text: todayFormatted,
                      bold: true,
                      color: 'FFFFFF',
                      size: 18,
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  // Masthead (Bio Identity + Optional Photo)
  const bioParagraphs: Paragraph[] = [
    new Paragraph({
      spacing: { before: 40, after: 50 },
      children: [
        new TextRun({
          text: !isIgnoredCvValue(profile.fullName) ? profile.fullName : 'Pegawai IAB',
          bold: true,
          color: NAVY_HEX,
          size: 30,
          font: 'Calibri',
        }),
      ],
    }),
  ];
  if (posLine) {
    bioParagraphs.push(
      new Paragraph({
        spacing: { after: 35 },
        children: [
          new TextRun({
            text: posLine,
            bold: true,
            color: TEXT_DARK_HEX,
            size: 20,
            font: 'Calibri',
          }),
        ],
      })
    );
  }
  if (deptFormatted) {
    bioParagraphs.push(makeCellParagraph(deptFormatted, { color: TEXT_DARK_HEX, size: 19 }));
  }
  if (centerFormatted) {
    bioParagraphs.push(makeCellParagraph(centerFormatted, { color: TEXT_DARK_HEX, size: 19 }));
  }
  bioParagraphs.push(makeCellParagraph('Institut Aminuddin Baki', { color: TEXT_DARK_HEX, size: 19 }));
  if (contactLine) {
    bioParagraphs.push(makeCellParagraph(contactLine, { color: TEXT_MUTED_HEX, size: 17 }));
  }

  const decodedPhoto = photoDataUrl ? decodeDataUrlToUint8Array(photoDataUrl) : null;
  const mastheadRowCells: TableCell[] = [
    new TableCell({
      width: { size: decodedPhoto ? 78 : 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
      },
      margins: { top: 120, bottom: 120, left: 40, right: 80 },
      children: bioParagraphs,
    }),
  ];

  if (decodedPhoto) {
    mastheadRowCells.push(
      new TableCell({
        width: { size: 22, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.TOP,
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
        },
        margins: { top: 120, bottom: 120, left: 80, right: 40 },
        children: [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            children: [
              new ImageRun({
                type: decodedPhoto.type,
                data: decodedPhoto.bytes,
                transformation: { width: 92, height: 92 },
              }),
            ],
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({ spacing: { before: 80, after: 40 }, children: [] }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ children: mastheadRowCells })],
    })
  );

  // 1. PROFIL PEGAWAI
  if (includedSections.has(1)) {
    children.push(makeSectionHeading('1. Profil Pegawai'));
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

    children.push(
      makeStyledTable(
        ['Perkara', 'MAKLUMAT PERIBADI'],
        filteredProfileRows.length > 0
          ? filteredProfileRows
          : [['Maklumat Profil', 'Tiada maklumat direkodkan']],
        [34, 66],
        { firstColLabelStyle: true }
      )
    );
  }

  // 2. KELULUSAN AKADEMIK
  if (includedSections.has(2)) {
    children.push(makeSectionHeading('2. Kelulusan Akademik'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Tahap', 'Institusi', 'Bidang Pengajian', 'Tahun'],
        sortedQualifications.length > 0
          ? sortedQualifications.map((q, idx) => [
              `${idx + 1}.`,
              q.level,
              q.institution,
              q.fieldOfStudy,
              q.graduationYear,
            ])
          : [['-', '-', 'Tiada kelayakan akademik direkodkan', '-', '-']],
        [8, 18, 32, 30, 12],
        { centerCols: [0, 4] }
      )
    );
  }

  // 3. PENGALAMAN MENGAJAR
  if (includedSections.has(3)) {
    children.push(makeSectionHeading('3. Pengalaman Mengajar'));
    if (iabTeaching.length === 0 && schoolTeaching.length === 0 && extTeaching.length === 0) {
      children.push(makeEmptyParagraph('Tiada rekod pengalaman mengajar didaftarkan.'));
    } else {
      if (iabTeaching.length > 0) {
        children.push(makeSubHeading('A. Pengalaman Mengajar di IAB'));
        children.push(
          makeStyledTable(
            ['Bil.', 'Bidang / Modul', 'Jenis Pengajaran', 'Tempoh'],
            iabTeaching.map((t, idx) => [
              `${idx + 1}.`,
              t.moduleOrField,
              t.teachingType,
              formatApproxYearsDisplay(undefined, t.years),
            ]),
            [8, 44, 34, 14],
            { centerCols: [0, 3] }
          )
        );
      }
      if (schoolTeaching.length > 0) {
        children.push(makeSubHeading('B. Pengalaman Mengajar di Sekolah'));
        children.push(
          makeStyledTable(
            ['Bil.', 'Mata Pelajaran', 'Tempoh'],
            schoolTeaching.map((s, idx) => [
              `${idx + 1}.`,
              s.subject,
              formatApproxYearsDisplay(undefined, s.years),
            ]),
            [8, 76, 16],
            { centerCols: [0, 2] }
          )
        );
      }
      if (extTeaching.length > 0) {
        children.push(makeSubHeading('C. Pengalaman Mengajar Selain Di IAB & Sekolah'));
        children.push(
          makeStyledTable(
            ['Bil.', 'Institusi / Organisasi', 'Bidang / Modul', 'Jenis Pengajaran', 'Tempoh'],
            extTeaching.map((e, idx) => [
              `${idx + 1}.`,
              e.institution,
              e.moduleOrField,
              e.teachingType,
              formatApproxYearsDisplay(undefined, e.years),
            ]),
            [8, 28, 28, 22, 14],
            { centerCols: [0, 4] }
          )
        );
      }
    }
  }

  // 4. PENGLIBATAN DALAM 6 FUNGSI TERAS IAB
  if (includedSections.has(4)) {
    const f1Trainings = (staffFunctions?.trainings || []).filter((t) => yearMatches(t.year));
    const f1Programs = (staffFunctions?.programManagements || []).filter((pg) =>
      yearMatches(pg.year)
    );
    const fungsi1Items = [
      ...f1Trainings.map((t) => ({ name: t.moduleName, role: t.role, year: t.year })),
      ...f1Programs.map((pg) => ({ name: pg.programName, role: pg.role, year: pg.year })),
    ];
    const f2Consults = (staffFunctions?.consultations || []).filter((c) => yearMatches(c.year));
    const f5Npqel = (staffFunctions?.npqelSupervisions || []).filter((n) => yearMatches(n.year));
    const f5Evals = (staffFunctions?.programEvaluations || []).filter((ev) => yearMatches(ev.year));
    const f5Combined = [
      ...f5Npqel.map((n) => ({
        type: 'Penyeliaan NPQEL',
        item: `${n.participantName} (Kelas ${n.participantClass})`,
        detail: 'Penyelia',
        year: n.year,
      })),
      ...f5Evals.map((ev) => ({
        type: 'Penilaian Program',
        item: ev.programName,
        detail: `${ev.role} · Skor ${ev.score}% (${getProgramEvaluationRating(ev.score)})`,
        year: ev.year,
      })),
    ];
    const f6Think = (staffFunctions?.thinkTankEntries || []).filter((tk) => yearMatches(tk.year));

    children.push(makeSectionHeading(`4. Penglibatan Dalam 6 Fungsi Teras IAB${yearSuffix}`));

    children.push(makeSubHeading('Fungsi 1: Latihan dan Pembangunan'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Nama Program', 'Peranan', 'Tahun'],
        fungsi1Items.length > 0
          ? fungsi1Items.map((item, idx) => [`${idx + 1}.`, item.name, item.role, item.year])
          : [['-', 'Tiada rekod latihan atau pengurusan program', '-', '-']],
        [8, 52, 28, 12],
        { centerCols: [0, 3] }
      )
    );

    children.push(makeSubHeading('Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Tajuk / Program Konsultasi', 'Peringkat', 'Peranan', 'Tahun'],
        f2Consults.length > 0
          ? f2Consults.map((c, idx) => [`${idx + 1}.`, c.title, c.level || '-', c.role, c.year])
          : [['-', 'Tiada rekod konsultasi', '-', '-', '-']],
        [8, 40, 16, 24, 12],
        { centerCols: [0, 4] }
      )
    );

    children.push(makeSubHeading('Fungsi 3: Penyelidikan'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Tajuk Penyelidikan', 'Peringkat', 'Peranan / Pencapaian', 'Tahun'],
        researchPubs.length > 0
          ? researchPubs.map((r, idx) => [
              `${idx + 1}.`,
              r.title,
              r.level || '-',
              r.achievement || r.publisherOrVenue || 'Penyelidik',
              r.year,
            ])
          : [['-', 'Tiada rekod penyelidikan', '-', '-', '-']],
        [8, 40, 16, 24, 12],
        { centerCols: [0, 4] }
      )
    );

    children.push(makeSubHeading('Fungsi 4: Penerbitan'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Kategori', 'Peringkat', 'Tajuk Penerbitan', 'Penerbit / Butiran', 'Tahun'],
        publishingPubs.length > 0
          ? publishingPubs.map((pub, idx) => [
              `${idx + 1}.`,
              pub.type,
              pub.level || '-',
              pub.title,
              pub.publisherOrVenue || pub.achievement || '-',
              pub.year,
            ])
          : [['-', '-', '-', 'Tiada rekod penerbitan', '-', '-']],
        [8, 16, 14, 30, 20, 12],
        { centerCols: [0, 5] }
      )
    );

    children.push(makeSubHeading('Fungsi 5: Pentaksiran'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Jenis Pentaksiran', 'Program / Calon', 'Peranan & Skor', 'Tahun'],
        f5Combined.length > 0
          ? f5Combined.map((item, idx) => [
              `${idx + 1}.`,
              item.type,
              item.item,
              item.detail,
              item.year,
            ])
          : [['-', '-', 'Tiada rekod pentaksiran', '-', '-']],
        [8, 20, 34, 26, 12],
        { centerCols: [0, 4] }
      )
    );

    children.push(makeSubHeading('Fungsi 6: Pasukan Pemikir'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Nama Jawatankuasa', 'Peringkat', 'Peranan & Bidang Fokus', 'Tahun', 'Status'],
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
        [8, 28, 16, 26, 10, 12],
        { centerCols: [0, 4, 5] }
      )
    );
  }

  // 5. KOMPETENSI IAB & KOMPETENSI DIGITAL DAN AI
  if (includedSections.has(5)) {
    children.push(makeSectionHeading('5. Kompetensi IAB & Kompetensi Digital dan AI'));

    children.push(makeSubHeading('5A. Kompetensi IAB — Pensijilan'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Pensijilan', 'Tahun Lulus'],
        iabCertsAda.length > 0
          ? iabCertsAda.map((c, idx) => [
              `${idx + 1}.`,
              getIabCertDisplayLabel(c.key, c.label),
              c.passYear || '-',
            ])
          : [['-', 'Tiada rekod pensijilan IAB', '-']],
        [8, 76, 16],
        { centerCols: [0, 2] }
      )
    );

    children.push(makeSubHeading('5B. Kompetensi IAB — Modul / CPD'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Nama Modul / CPD', 'Sumbangan', 'Tahun', 'Status'],
        iabModulesList.length > 0
          ? iabModulesList.map((m, idx) => [
              `${idx + 1}.`,
              m.moduleName,
              m.contribution,
              m.year,
              m.activeStatus,
            ])
          : [['-', 'Tiada sumbangan modul/CPD direkodkan', '-', '-', '-']],
        [8, 46, 24, 10, 12],
        { centerCols: [0, 3, 4] }
      )
    );

    children.push(makeSubHeading('5C. Kepakaran Utama Digital dan AI'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Kategori Kepakaran', 'Domain', 'Subkepakaran'],
        digitalExpertiseEntries.length > 0
          ? digitalExpertiseEntries.map((de, idx) => [
              `${idx + 1}.`,
              `${de.categoryCode} – ${de.categoryName}`,
              `${de.domainCode} ${de.domainName}`,
              de.subExpertise,
            ])
          : [['-', 'Tiada rekod Kepakaran Utama Digital dan AI', '-', '-']],
        [8, 30, 30, 32],
        { centerCols: [0] }
      )
    );

    children.push(makeSubHeading('5D. Kompetensi Digital dan AI (Kemahiran)'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Kemahiran', 'Kategori', 'Tahap', 'Pengalaman'],
        compItems.length > 0
          ? compItems.map((c, idx) => [
              `${idx + 1}.`,
              c.categoryName,
              c.skillType === 'aplikasi' ? 'Kemahiran Aplikasi' : 'Kemahiran Pengetahuan',
              c.level,
              `${c.years} tahun`,
            ])
          : [['-', 'Tiada kemahiran digital/AI direkodkan', '-', '-', '-']],
        [8, 36, 26, 16, 14],
        { centerCols: [0, 3, 4] }
      )
    );
  }

  // 6. REKOD PENCAPAIAN & PENGIKTIRAFAN
  if (includedSections.has(6)) {
    children.push(makeSectionHeading('6. Rekod Pencapaian & Pengiktirafan'));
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

    children.push(
      makeStyledTable(
        ['Bil.', 'Kategori Pencapaian', 'Nama / Tajuk', 'Peranan & Butiran', 'Tahun / Tarikh'],
        achievementRows.length > 0
          ? achievementRows
          : [['-', '-', 'Tiada rekod pencapaian didaftarkan', '-', '-']],
        [8, 22, 28, 28, 14],
        { centerCols: [0, 4] }
      )
    );
  }

  // 7. KURSUS DIHADIRI
  if (includedSections.has(7)) {
    children.push(makeSectionHeading(`7. Kursus Dihadiri${yearSuffix}`));
    children.push(
      makeStyledTable(
        ['Bil.', 'Nama Program / Latihan / Kursus / Seminar', 'Peringkat', 'Tarikh & Tempoh', 'Penganjur'],
        filteredAttendedCourses.length > 0
          ? filteredAttendedCourses.map((ac, idx) => [
              `${idx + 1}.`,
              ac.courseName,
              ac.level,
              ac.dateOrDuration || `${ac.startDate} – ${ac.endDate} (${ac.durationDays} hari)`,
              ac.organizer,
            ])
          : [['-', 'Tiada rekod Kursus Dihadiri didaftarkan', '-', '-', '-']],
        [8, 34, 16, 20, 22],
        { centerCols: [0] }
      )
    );
  }

  // 8. SUMBANGAN LUAR
  if (includedSections.has(8)) {
    children.push(makeSectionHeading(`8. Sumbangan Luar${yearSuffix}`));
    children.push(
      makeStyledTable(
        ['Bil.', 'Nama Aktiviti / Program', 'Peranan Pegawai', 'Tahun'],
        filteredExternalContributions.length > 0
          ? filteredExternalContributions.map((ec, idx) => [
              `${idx + 1}.`,
              ec.activityName,
              ec.role,
              ec.year,
            ])
          : [['-', 'Tiada rekod Sumbangan Luar didaftarkan', '-', '-']],
        [8, 52, 28, 12],
        { centerCols: [0, 3] }
      )
    );
  }

  // 9. SEJARAH PERKHIDMATAN
  if (includedSections.has(9)) {
    children.push(makeSectionHeading('9. Sejarah Perkhidmatan'));
    children.push(
      makeStyledTable(
        ['Bil.', 'Nama Jawatan', 'Nama Organisasi', 'Tahun Mula – Akhir', 'Tempoh'],
        activeServiceHistory.length > 0
          ? activeServiceHistory.map((sh, idx) => [
              `${idx + 1}.`,
              sh.positionTitle,
              formatOrganizationWithState(sh.organizationName, sh.state),
              `${sh.startYear} – ${sh.endYear}`,
              formatApproxYearsDisplay(sh.durationDisplay, sh.durationYears, '≈ < 1 tahun'),
            ])
          : [['-', 'Tiada rekod Sejarah Perkhidmatan didaftarkan', '-', '-', '-']],
        [8, 30, 34, 15, 13],
        { centerCols: [0, 3, 4] }
      )
    );
  }

  // PENGESAHAN & RUANGAN TANDATANGAN
  children.push(
    new Paragraph({
      spacing: { before: 320, after: 140 },
      border: {
        top: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
      },
      children: [
        new TextRun({
          text: 'Saya sahkan maklumat dinyatakan adalah betul, benar dan tepat.',
          color: TEXT_DARK_HEX,
          size: 19,
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { before: 420, after: 80 },
      children: [
        new TextRun({
          text: '________________________________________',
          color: TEXT_MUTED_HEX,
          size: 18,
          font: 'Calibri',
        }),
      ],
    })
  );

  if (!isIgnoredCvValue(profile.fullName)) {
    children.push(
      new Paragraph({
        spacing: { after: 30 },
        children: [
          new TextRun({
            text: profile.fullName,
            bold: true,
            color: NAVY_HEX,
            size: 19,
            font: 'Calibri',
          }),
        ],
      })
    );
  }
  if (!isIgnoredCvValue(profile.position)) {
    children.push(makeCellParagraph(profile.position, { color: TEXT_DARK_HEX, size: 18 }));
  }
  if (deptFormatted) {
    children.push(makeCellParagraph(deptFormatted, { color: TEXT_DARK_HEX, size: 18 }));
  }
  if (centerFormatted) {
    children.push(makeCellParagraph(centerFormatted, { color: TEXT_DARK_HEX, size: 18 }));
  }
  children.push(makeCellParagraph(todayFormatted, { color: TEXT_MUTED_HEX, size: 18 }));

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 720,
              right: 720,
              bottom: 720,
              left: 720,
            },
          },
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: 'Dokumen Rasmi Dalaman — Sistem Pengurusan Modal Insan dan Kepakaran IAB | Halaman ',
                    color: TEXT_MUTED_HEX,
                    size: 16,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    children: [PageNumber.CURRENT],
                    color: TEXT_MUTED_HEX,
                    size: 16,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    text: ' daripada ',
                    color: TEXT_MUTED_HEX,
                    size: 16,
                    font: 'Calibri',
                  }),
                  new TextRun({
                    children: [PageNumber.TOTAL_PAGES],
                    color: TEXT_MUTED_HEX,
                    size: 16,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = buildSafeDriveFilePrefix(
    profile.fullName,
    profile.officialEmail,
    profile.staffId
  );
  return {
    blob,
    fileName: `CV_${safeName}.docx`,
  };
}
