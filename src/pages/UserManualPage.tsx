import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Compass,
  FileText,
  Info,
  LayoutDashboard,
  Search,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ROLE_SHORT_LABELS } from '../lib/constants';
import type { UserAccount } from '../types/iab';

interface UserManualPageProps {
  userAccount: UserAccount;
}

type ManualRoleTabId =
  | 'ketua-pusat'
  | 'ketua-jabatan'
  | 'pensyarah'
  | 'bukan-pensyarah';

interface ManualFieldRule {
  label: string;
  detail: string;
}

interface ManualPageGuide {
  id: string;
  order: string;
  sectionLabel: 'DASHBOARD' | 'INFO PERIBADI' | 'KEMASKINI';
  pageName: string;
  summary: string;
  steps: string[];
  keyDetails: ManualFieldRule[];
  note?: string;
}

interface ManualRoleTab {
  id: ManualRoleTabId;
  label: string;
  subtitle: string;
  scopeDescription: string;
  icon: React.ComponentType<{ className?: string }>;
  guides: ManualPageGuide[];
}

function getAllowedTabsForUser(account: UserAccount): ManualRoleTabId[] {
  if (account.isAdmin || account.role === 'L0') {
    return ['ketua-pusat', 'ketua-jabatan', 'pensyarah', 'bukan-pensyarah'];
  }
  if (account.role === 'L1') {
    return ['ketua-pusat', 'ketua-jabatan', 'pensyarah', 'bukan-pensyarah'];
  }
  if (account.role === 'L2') {
    return ['ketua-jabatan', 'pensyarah', 'bukan-pensyarah'];
  }
  if (account.role === 'L3') {
    return ['pensyarah'];
  }
  return ['bukan-pensyarah'];
}

const SHARED_CV_GUIDE_PENSYARAH: ManualPageGuide = {
  id: 'cv',
  order: '01',
  sectionLabel: 'INFO PERIBADI',
  pageName: 'Curriculum Vitae (CV)',
  summary:
    'Menjana, menapis, mempratonton dan memuat turun profil profesional rasmi pegawai dalam format PDF atau DOCX secara automatik daripada semua data yang telah disimpan di bawah bahagian KEMASKINI.',
  steps: [
    'Buka menu INFO PERIBADI > Curriculum Vitae (CV) pada bar sisi.',
    'Bagi Ketua Pusat, Ketua Jabatan atau Admin yang ingin melihat CV pegawai lain, pilih nama pegawai pada ruangan Pilih Pegawai. Pensyarah dan staf biasa akan terus memaparkan profil sendiri.',
    'Pilih Mod Paparan sama ada Lengkap (semua maklumat terperinci) atau Ringkas (ringkasan eksekutif), serta pilih Penapis Tahun sekiranya ingin menapis Fungsi 1–6 dan Kursus Dihadiri bagi tahun tertentu sahaja.',
    'Klik butang Tapis Bahagian CV untuk memilih bahagian 1 hingga 9 yang hendak dimasukkan (atau guna Pilih Semua / Nyahpilih Semua).',
    'Semak paparan langsung CV di skrin, klik Preview CV untuk paparan penuh dokumen PDF, atau klik Muat Turun PDF / Muat Turun DOCX untuk menyimpan salinan rasmi.',
  ],
  keyDetails: [
    {
      label: 'Sumber Data Automatik',
      detail:
        'Semua bahagian 1–9 ditarik terus daripada rekod Profil Pegawai, Kelulusan Akademik, Pengalaman Mengajar, Fungsi 1–6, Pencapaian, Kompetensi IAB & Digital/AI, Kursus Dihadiri, Sumbangan Luar dan Sejarah Perkhidmatan.',
    },
    {
      label: 'Format Tempoh',
      detail:
        'Semua kolum Tempoh tahun pengalaman dan sejarah perkhidmatan dalam CV dipaparkan secara seragam sebagai "≈ Bilangan Tahun" (contoh: ≈ 2 tahun).',
    },
    {
      label: 'Syarat Penjanaan',
      detail:
        'Pastikan Profil Pegawai telah dilengkapkan dan disimpan terlebih dahulu sebelum menjana atau memuat turun CV.',
    },
  ],
  note: 'Sekiranya ada bahagian baharu dikemas kini pada halaman KEMASKINI, muat semula atau buka semula halaman CV untuk melihat maklumat terkini.',
};

const SHARED_CV_GUIDE_BUKAN_PENSYARAH: ManualPageGuide = {
  ...SHARED_CV_GUIDE_PENSYARAH,
  summary:
    'Menjana, menapis, mempratonton dan memuat turun Curriculum Vitae (CV) rasmi daripada rekod peribadi yang telah diisi. Bahagian Pengalaman Mengajar serta Fungsi 1–6 tidak perlu diisi oleh Bukan Pensyarah.',
  steps: [
    'Buka menu INFO PERIBADI > Curriculum Vitae (CV) pada bar sisi.',
    'Pilih Mod Paparan (Lengkap atau Ringkas) dan Penapis Tahun sekiranya ingin menapis rekod Kursus Dihadiri mengikut tahun tertentu.',
    'Klik butang Tapis Bahagian CV dan nyahpilih bahagian 3 (Pengalaman Mengajar) serta bahagian 4 (Penglibatan 6 Fungsi Teras IAB) jika tidak berkaitan dengan tugas bukan pensyarah.',
    'Semak dokumen di paparan langsung, klik Preview CV untuk pratonton PDF, atau muat turun fail rasmi dalam format PDF atau DOCX.',
  ],
  keyDetails: [
    {
      label: 'Bahagian Berkaitan',
      detail:
        'Bahagian 1 (Profil Pegawai), 2 (Kelulusan Akademik), 5 (Pencapaian), 6 (Kompetensi IAB & Digital/AI), 7 (Kursus Dihadiri), 8 (Sumbangan Luar) dan 9 (Sejarah Perkhidmatan).',
    },
    {
      label: 'Format Tempoh',
      detail:
        'Semua paparan Tempoh pada jadual CV dipaparkan dalam format anggaran "≈ Bilangan Tahun" (contoh: ≈ 2 tahun).',
    },
  ],
};

const COMMON_KEMASKINI_BEFORE_FUNCTIONS: ManualPageGuide[] = [
  {
    id: 'profil-pegawai',
    order: '02',
    sectionLabel: 'KEMASKINI',
    pageName: 'Profil Pegawai',
    summary:
      'Merekod maklumat asas diri, perkhidmatan dan penempatan organisasi. Peratusan kelengkapan profil akan dikira secara automatik sebagai rujukan pentadbiran dan CV.',
    steps: [
      'Buka KEMASKINI > Profil Pegawai dan klik butang Kemas Kini Profil (atau semak paparan sedia ada).',
      'Lengkapkan Bahagian A: Maklumat Peribadi termasuk gambar profil rasmi (format imej), nama penuh, nombor telefon, jantina, no. kad pengenalan dan maklumat hubungan lain.',
      'Lengkapkan Bahagian B: Maklumat Perkhidmatan iaitu Jawatan, Gred Hakiki, Gred KUP, Skim Perkhidmatan, Tarikh Lantikan Pertama dan Status Perkhidmatan. Medan Pengalaman Perkhidmatan dikira secara automatik daripada Tarikh Lantikan Pertama.',
      'Semak Bahagian C: Maklumat Organisasi (Pusat, Jabatan, Unit, Jawatan Organisasi, Ketua Pusat dan Ketua Jabatan).',
      'Klik butang Simpan untuk menyimpan perubahan. Tarikh dan masa kemas kini terkini akan direkodkan.',
    ],
    keyDetails: [
      {
        label: 'Gambar Profil',
        detail:
          'Muat naik gambar formal beresolusi jelas untuk dipaparkan di bar sisi, direktori kepakaran dan kepala dokumen CV.',
      },
      {
        label: 'Medan Auto-Kira',
        detail:
          'Pengalaman Perkhidmatan dikira automatik daripada Tarikh Lantikan Pertama dan tidak perlu ditaip secara manual.',
      },
    ],
  },
  {
    id: 'kelulusan-akademik',
    order: '03',
    sectionLabel: 'KEMASKINI',
    pageName: 'Kelulusan Akademik',
    summary:
      'Merekod semua kelayakan akademik rasmi daripada peringkat sijil/diploma sehingga ijazah kedoktoran berserta sijil atau pautan bukti.',
    steps: [
      'Klik butang Tambah Kelulusan Akademik untuk membuka borang rekod baharu.',
      'Pilih Tahap kelayakan (contoh: PhD, Sarjana, Sarjana Muda, Diploma), masukkan Nama Institusi, Bidang Pengajian dan Tahun Graduasi.',
      'Muat naik dokumen sijil/transkrip (PDF/JPG/PNG) atau sertakan pautan URL bukti jika ada.',
      'Klik Simpan. Rekod akan disusun mengikut tahap kelayakan tertinggi secara automatik.',
      'Gunakan ikon Tindakan pada baris rekod untuk Lihat Perincian (ikon mata), Kemaskini (ikon pensel) atau Padam (ikon tong sampah).',
    ],
    keyDetails: [
      {
        label: 'Paparan Rekod',
        detail:
          'Menyokong paparan penuh satu halaman pada komputer dan kad responsif pada telefon pintar. Gunakan See more / See less jika teks panjang atau melebihi 5 rekod.',
      },
      {
        label: 'Bukti & Masa Kemaskini',
        detail:
          'Klik Preview pada kolum Bukti untuk membuka dokumen/URL, atau "-" jika tiada bukti dilampirkan. Setiap rekod menyimpan masa kemas kini berasingan (AM/PM).',
      },
    ],
  },
];

const COMMON_KEMASKINI_MIDDLE: ManualPageGuide[] = [
  {
    id: 'pencapaian',
    order: '05',
    sectionLabel: 'KEMASKINI',
    pageName: 'Pencapaian',
    summary:
      'Mengumpulkan tiga kategori pengiktirafan utama pegawai iaitu Anugerah Perkhidmatan Cemerlang (APC), projek inovasi serta lain-lain pencapaian atau pengiktirafan.',
    steps: [
      'Bahagian A (APC): Klik Tambah Rekod APC, pilih Nama Anugerah APC, masukkan Tahun dan muat naik sijil bukti, kemudian klik Simpan.',
      'Bahagian B (Inovasi, Kreativiti & Penambahbaikan): Klik Tambah Inovasi, isi Nama Inovasi / Projek, pilih Peranan Pegawai, Peringkat dan Tahun, serta lampirkan bukti dokumen atau URL.',
      'Bahagian C (Lain-lain Pencapaian / Pengiktirafan): Klik Tambah Pencapaian, isi Nama Pencapaian, Keterangan, Jenis, Peranan, Peringkat, Organisasi dan Tahun (tanpa medan Impak/Catatan), lalu lampirkan bukti.',
      'Klik Preview pada kolum Bukti untuk menyemak sijil/pautan atau gunakan ikon Tindakan untuk melihat perincian, mengemas kini atau memadam rekod.',
    ],
    keyDetails: [
      {
        label: 'Perhatian Bahagian B & C',
        detail:
          'Bahagian B hanya memaparkan projek, peranan, peringkat, tahun dan bukti (medan Jenis disembunyikan). Bahagian C menggunakan medan Tahun tanpa Impak & Catatan.',
      },
      {
        label: 'Masa Kemaskini Berasingan',
        detail:
          'Mengubah satu rekod di Bahagian A, B atau C hanya akan mengemas kini cap masa bagi rekod yang diubah itu sahaja.',
      },
    ],
  },
  {
    id: 'kompetensi-iab',
    order: '06',
    sectionLabel: 'KEMASKINI',
    pageName: 'Kompetensi IAB',
    summary:
      'Merekod status pensijilan rasmi IAB (seperti NPQEL, PITO, Pentaksir, Pemikir dan pensijilan dalaman IAB lain) serta penglibatan sebagai penggubal atau pembangun modul IAB dan CPD.',
    steps: [
      'Bahagian Pensijilan IAB: Bagi setiap pensijilan tersenarai, tetapkan Status kepada Ada atau Tiada. Jika Ada, masukkan Tahun Lulus dan muat naik sijil berkaitan.',
      'Klik Simpan Pensijilan IAB setelah selesai melaraskan senarai pensijilan.',
      'Bahagian Penggubal / Pembangun Modul: Klik Tambah Modul untuk merekod nama modul IAB atau CPD yang dibangunkan, peranan, tahun dan bukti sokongan.',
      'Gunakan Preview untuk menyemak sijil dan ikon Kemaskini / Padam untuk penyelenggaraan rekod modul.',
    ],
    keyDetails: [
      {
        label: 'Status Pensijilan',
        detail:
          'Data pensijilan IAB digunakan secara langsung oleh Dashboard Pusat, Dashboard Jabatan dan Analisis Kapasiti Kepakaran untuk mengenal pasti pemegang tauliah aktif.',
      },
    ],
  },
  {
    id: 'kompetensi-digital-ai',
    order: '07',
    sectionLabel: 'KEMASKINI',
    pageName: 'Kompetensi Digital dan AI',
    summary:
      'Inventori kepakaran utama Digital dan AI serta tahap kemahiran aplikasi dan pengetahuan digital pegawai. Bahagian ini bukan penilaian skor kendiri, sebaliknya katalog kepakaran berserta bukti sahih.',
    steps: [
      'Bahagian 1 (Kepakaran Utama Digital dan AI): Klik Tambah Kepakaran.',
      'Pilih Kategori Kepakaran (susunan BM diikuti BI italic). Baca kotak penerangan berwarna hijau lembut di bawah dropdown untuk memahami skop kategori yang dipilih.',
      'Pilih Domain Kepakaran dan Subkepakaran daripada senarai berperingkat. Kod kategori/domain akan dipaparkan secara automatik.',
      'Jika subkepakaran tidak tersenarai, pilih "Lain-lain – Cadangan Subkepakaran Baharu", masukkan cadangan nama baharu (akan dihantar ke Admin untuk semakan tanpa menjejaskan katalog utama).',
      'Isi Perincian Kepakaran secara jelas dan lampirkan sekurang-kurangnya satu Bukti (pilih jenis bukti B01–B11 bersama fail muat naik atau pautan URL). Anda boleh menambah lebih daripada satu bukti bagi satu kepakaran, lalu klik Simpan.',
      'Bahagian 2 & 3 (Kemahiran Aplikasi & Kemahiran Pengetahuan Digital dan AI): Tambah aplikasi/alat AI (contoh: Gemini, Canva AI, NotebookLM) atau pengetahuan digital berserta tahap, tempoh tahun dan sijil/bukti.',
    ],
    keyDetails: [
      {
        label: 'Paparan Ringkas',
        detail:
          'Rekod yang panjang dipaparkan secara ringkas dengan kawalan See more / See less agar jadual kekal kemas walaupun pegawai mempunyai banyak kepakaran.',
      },
      {
        label: 'Cadangan Subkepakaran Baharu',
        detail:
          'Status cadangan ("Menunggu Semakan Admin", "Diluluskan Admin" atau "Ditolak Admin") dipaparkan di bawah jadual Kepakaran Utama.',
      },
    ],
  },
];

const COMMON_KEMASKINI_TAIL: ManualPageGuide[] = [
  {
    id: 'kursus-dihadiri',
    order: '14',
    sectionLabel: 'KEMASKINI',
    pageName: 'Kursus Dihadiri',
    summary:
      'Merekod semua program latihan, kursus, bengkel atau seminar yang telah dihadiri oleh pegawai bagi tujuan pemantauan pembangunan profesional dan pelaporan CV.',
    steps: [
      'Klik Tambah Kursus Dihadiri pada halaman Kursus Dihadiri.',
      'Masukkan Nama Program / Latihan / Kursus / Seminar, pilih Peringkat (contoh: Antarabangsa, Kebangsaan, IAB, Jabatan) dan masukkan Nama Penganjur.',
      'Pilih Tarikh Mula dan Tarikh Akhir. Sistem akan mengira bilangan hari kursus secara automatik.',
      'Muat naik dokumen sijil kehadiran (PDF/JPG/PNG) dan/atau masukkan pautan URL bukti, kemudian klik Simpan.',
      'Gunakan kotak carian serta penapis Tahun/Peringkat, klik Preview pada kolum Bukti untuk menyemak sijil, atau klik See more / See less bagi tajuk kursus yang panjang.',
    ],
    keyDetails: [
      {
        label: 'Auto-Kira Tempoh Hari',
        detail:
          'Tarikh Mula hingga Tarikh Akhir dipaparkan bersama jumlah hari secara automatik dalam jadual dan CV.',
      },
      {
        label: 'Bukti Kosong',
        detail:
          'Rekod yang belum mempunyai sijil atau URL akan memaparkan tanda "-" pada kolum Bukti.',
      },
    ],
  },
  {
    id: 'sumbangan-luar',
    order: '15',
    sectionLabel: 'KEMASKINI',
    pageName: 'Sumbangan Luar',
    summary:
      'Merekod penglibatan khidmat masyarakat, panel penasihat luar, penceramah jemputan, hakim pertandingan atau kerjasama agensi luar selain tugas hakiki dalam IAB.',
    steps: [
      'Klik Tambah Sumbangan Luar untuk membuka borang pengisian.',
      'Isi Nama Aktiviti / Program, pilih Kategori Sumbangan, Peranan, Peringkat dan Bentuk Sumbangan (boleh tanda lebih daripada satu bentuk sumbangan seperti Kepakaran, Kepimpinan atau Khidmat Sukarela).',
      'Masukkan Tarikh Mula dan Tarikh Akhir (atau tahun/tempoh) serta Catatan ringkas jika perlu.',
      'Muat naik bukti surat jemputan/sijil penghargaan atau masukkan pautan URL, kemudian klik Simpan.',
    ],
    keyDetails: [
      {
        label: 'Pelbagai Bentuk Sumbangan',
        detail:
          'Setiap aktiviti boleh ditandakan dengan beberapa bentuk sumbangan serentak bagi memudahkan analisis khidmat luar staf.',
      },
    ],
  },
  {
    id: 'sejarah-perkhidmatan',
    order: '16',
    sectionLabel: 'KEMASKINI',
    pageName: 'Sejarah Perkhidmatan',
    summary:
      'Merekod jawatan-jawatan terdahulu yang pernah disandang sebelum atau sepanjang perkhidmatan bagi melengkapkan rekod kerjaya pegawai dan Seksyen 9 dalam CV.',
    steps: [
      'Klik butang Tambah Sejarah Perkhidmatan.',
      'Masukkan Nama Jawatan dan Nama Organisasi, diikuti dengan memilih Negeri daripada senarai dropdown.',
      'Pilih Tahun Mula dan Tahun Akhir. Sistem akan mengira Tempoh Perkhidmatan secara automatik dalam format "≈ Bilangan Tahun".',
      'Lampirkan Bukti (surat lantikan/sijil — tidak wajib) melalui muat naik fail atau pautan URL, lalu klik Simpan.',
      'Gunakan penapis di bahagian atas untuk menukar had paparan antara "Papar: 10 Rekod (Default)" atau "Papar: Semua Rekod", atau tukar paparan antara Senarai dan Garis Masa Tahun.',
    ],
    keyDetails: [
      {
        label: 'Paparan Organisasi & Tempoh',
        detail:
          'Nama organisasi dipaparkan sebagai "Nama Organisasi, Negeri" dan semua tempoh menggunakan format "≈ Bilangan Tahun" (contoh: ≈ 2 tahun atau ≈ < 1 tahun).',
      },
      {
        label: 'Had Paparan Lalai 10 Rekod',
        detail:
          'Secara lalai hanya 10 rekod terkini dipaparkan; pilih "Papar: Semua Rekod" atau klik See more di bahagian bawah untuk melihat kesemuanya.',
      },
    ],
  },
];

const LECTURER_ONLY_PAGES: ManualPageGuide[] = [
  {
    id: 'pengalaman-mengajar',
    order: '04',
    sectionLabel: 'KEMASKINI',
    pageName: 'Pengalaman Mengajar',
    summary:
      'Merekod latar belakang pengalaman pengajaran dan fasilitasi pensyarah merentas tiga kategori iaitu di IAB, di sekolah dan di institusi/organisasi luar.',
    steps: [
      'Bahagian A (Pengalaman Mengajar di IAB): Klik Tambah Rekod, isi Bidang / Modul, pilih Jenis Pengajaran dan masukkan bilangan Tahun, lalu Simpan.',
      'Bahagian B (Pengalaman Mengajar di Sekolah): Rekodkan Mata Pelajaran yang pernah diajar berserta bilangan Tahun.',
      'Bahagian C (Pengalaman Mengajar Selain Di IAB & Sekolah): Rekodkan Nama Institusi / Organisasi, Bidang / Modul, Jenis Pengajaran dan Tahun.',
      'Gunakan ikon Tindakan (Lihat, Kemaskini, Padam) pada setiap jadual untuk mengemas kini rekod atau See more / See less untuk mengembangkan senarai.',
    ],
    keyDetails: [
      {
        label: 'Khusus Pensyarah',
        detail:
          'Halaman ini disyorkan kepada pensyarah untuk memaparkan rekod pengalaman pengajaran rasmi pada Seksyen 3 Curriculum Vitae (CV).',
      },
    ],
  },
  {
    id: 'fungsi-1',
    order: '08',
    sectionLabel: 'KEMASKINI',
    pageName: 'Fungsi 1: Latihan dan Pembangunan',
    summary:
      'Merekod penglibatan pensyarah dalam pelaksanaan latihan dan pengurusan program latihan rasmi IAB (Fungsi Teras 1).',
    steps: [
      'Halaman ini terbahagi kepada dua bahagian iaitu BAHAGIAN LATIHAN (pengendalian/fasilitasi modul) dan BAHAGIAN PENGURUSAN PROGRAM (penyelarasan program).',
      'Klik butang Tambah pada bahagian yang berkenaan, pilih atau isi Nama Modul / Nama Program, Peranan, Tahun, dan butiran pelaksanaan seperti bilangan sesi/peserta.',
      'Lampirkan dokumen bukti atau pautan URL sekiranya ada dan klik Simpan.',
    ],
    keyDetails: [
      {
        label: 'Penapisan Tahun di CV',
        detail:
          'Setiap rekod Fungsi 1 mempunyai medan Tahun yang boleh ditapis terus semasa menjana Curriculum Vitae (CV).',
      },
    ],
  },
  {
    id: 'fungsi-2',
    order: '09',
    sectionLabel: 'KEMASKINI',
    pageName: 'Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)',
    summary:
      'Merekod khidmat konsultasi, bimbingan kepimpinan dan pembangunan organisasi pendidikan yang dilaksanakan oleh pensyarah kepada klien dalam atau luar IAB.',
    steps: [
      'Klik Tambah Rekod Konsultasi.',
      'Masukkan Tajuk / Projek Konsultasi, Nama Organisasi / Sekolah / Klien, Peranan Pegawai, Peringkat dan Tahun.',
      'Sertakan dokumen bukti surat lantikan/laporan konsultasi atau pautan URL dan klik Simpan.',
    ],
    keyDetails: [
      {
        label: 'Medan Ringkas',
        detail:
          'Paparan jadual Fungsi 2 menumpukan maklumat projek, klien, peranan, peringkat, tahun dan bukti sokongan (tanpa paparan Impak / Hasil).',
      },
    ],
  },
  {
    id: 'fungsi-3',
    order: '10',
    sectionLabel: 'KEMASKINI',
    pageName: 'Fungsi 3: Penyelidikan',
    summary:
      'Merekod projek penyelidikan pendidikan, geran kajian dan penyertaan kolokium atau kajian tindakan yang dijalankan oleh pensyarah.',
    steps: [
      'Klik Tambah Rekod Penyelidikan.',
      'Pilih Kategori penyelidikan, Peringkat, masukkan Tajuk Penyelidikan, Penganjur / Sumber Geran dan Tahun.',
      'Pilih Pencapaian daripada senarai (gunakan pilihan "Penyertaan" jika terlibat sebagai peserta/pembentang tanpa anugerah khas).',
      'Pada ruangan Bukti Sokongan (wajib), muat naik dokumen bukti (PDF/JPG/PNG) atau masukkan pautan URL — salah satu wajib diisi, kedua-duanya lebih baik.',
      'Klik Simpan untuk merekodkan penyelidikan ke jadual dan CV.',
    ],
    keyDetails: [
      {
        label: 'Bukti Sokongan Wajib',
        detail:
          'Rekod Fungsi 3 memerlukan sekurang-kurangnya satu bukti (fail muat naik atau pautan URL) sebelum boleh disimpan.',
      },
    ],
  },
  {
    id: 'fungsi-4',
    order: '11',
    sectionLabel: 'KEMASKINI',
    pageName: 'Fungsi 4: Penerbitan',
    summary:
      'Merekod hasil penulisan ilmiah seperti artikel jurnal, buku, bab dalam buku, modul bercetak atau prosiding persidangan.',
    steps: [
      'Klik Tambah Rekod Penerbitan.',
      'Pilih Kategori penerbitan dan Peringkat, masukkan Tajuk Penerbitan, Nama Penerbit / Persidangan serta Tahun terbit.',
      'Pilih Pencapaian (termasuk pilihan "Penyertaan" bagi penerbitan atau pembentangan biasa).',
      'Isi Bukti Sokongan (wajib) dengan memuat naik salinan dokumen PDF/imej atau memasukkan pautan URL penerbitan, kemudian klik Simpan.',
    ],
    keyDetails: [
      {
        label: 'Bukti Sokongan Wajib',
        detail:
          'Sama seperti Fungsi 3, pengisian Fungsi 4 mewajibkan dokumen muat naik atau pautan URL sebagai bukti penerbitan dan pautan Preview.',
      },
    ],
  },
  {
    id: 'fungsi-5',
    order: '12',
    sectionLabel: 'KEMASKINI',
    pageName: 'Fungsi 5: Pentaksiran',
    summary:
      'Merekod tugas pentaksiran pensyarah dalam dua komponen iaitu penyeliaan peserta NPQEL dan penilaian keberkesanan program latihan.',
    steps: [
      'Bahagian A (Penyeliaan Peserta NPQEL): Klik Tambah Rekod untuk mendaftarkan kohort, peranan penyeliaan, bilangan peserta dan tahun.',
      'Bahagian B (Penilaian Program): Rekodkan nama program yang dinilai, tahap penilaian, peranan dan tahun pelaksanaan.',
      'Lampirkan bukti surat lantikan/laporan berkaitan dan klik Simpan.',
    ],
    keyDetails: [
      {
        label: 'Dua Sub-Bahagian Terpisah',
        detail:
          'Rekod penyeliaan NPQEL dan penilaian program diuruskan secara berasingan dalam halaman yang sama untuk memudahkan pelaporan.',
      },
    ],
  },
  {
    id: 'fungsi-6',
    order: '13',
    sectionLabel: 'KEMASKINI',
    pageName: 'Fungsi 6: Pasukan Pemikir',
    summary:
      'Merekod pelantikan dan penglibatan pensyarah dalam jawatankuasa pemikir, pasukan petugas khas, penggubalan dasar atau panel pakar rujuk.',
    steps: [
      'Klik Tambah Rekod Pasukan Pemikir.',
      'Masukkan Nama Pasukan Pemikir / Jawatankuasa, Agensi / Organisasi Penganjur, Peranan, Peringkat dan Tahun.',
      'Muat naik surat pelantikan atau masukkan pautan URL bukti, kemudian klik Simpan.',
    ],
    keyDetails: [
      {
        label: 'Paparan Ringkas',
        detail:
          'Paparan Fungsi 6 menumpukan maklumat pasukan, peranan, peringkat, tahun dan bukti sokongan tanpa medan Bidang Fokus.',
      },
    ],
  },
];

const NON_LECTURER_TAIL_REORDERED: ManualPageGuide[] = [
  SHARED_CV_GUIDE_BUKAN_PENSYARAH,
  ...COMMON_KEMASKINI_BEFORE_FUNCTIONS,
  ...COMMON_KEMASKINI_MIDDLE.map((g, idx) => ({
    ...g,
    order: String(idx + 4).padStart(2, '0'),
  })),
  ...COMMON_KEMASKINI_TAIL.map((g, idx) => ({
    ...g,
    order: String(idx + 7).padStart(2, '0'),
  })),
];

const LECTURER_ALL_GUIDES: ManualPageGuide[] = [
  SHARED_CV_GUIDE_PENSYARAH,
  ...COMMON_KEMASKINI_BEFORE_FUNCTIONS,
  LECTURER_ONLY_PAGES[0], // 04 Pengalaman Mengajar
  ...COMMON_KEMASKINI_MIDDLE, // 05 Pencapaian, 06 Kompetensi IAB, 07 Kompetensi Digital & AI
  ...LECTURER_ONLY_PAGES.slice(1), // 08-13 Fungsi 1 - Fungsi 6
  ...COMMON_KEMASKINI_TAIL, // 14-16 Kursus Dihadiri, Sumbangan Luar, Sejarah Perkhidmatan
];

const MANUAL_ROLE_TABS: ManualRoleTab[] = [
  {
    id: 'ketua-pusat',
    label: 'Ketua Pusat',
    subtitle: 'Panduan Pengurusan Eksekutif & Analitik Peringkat Pusat',
    scopeDescription:
      'Merangkumi penggunaan halaman Dashboard Pusat, Direktori Kepakaran dan Analisis Kapasiti Kepakaran bagi memantau profil, kecekapan IAB, kepakaran digital/AI serta kapasiti semua jabatan di bawah pusat.',
    icon: LayoutDashboard,
    guides: [
      {
        id: 'dashboard-pusat',
        order: '01',
        sectionLabel: 'DASHBOARD',
        pageName: 'Dashboard Pusat',
        summary:
          'Pusat kawalan utama Ketua Pusat untuk memantau kelengkapan profil, statistik staf, pecahan prestasi setiap jabatan serta menjana atau melihat CV pegawai di seluruh pusat.',
        steps: [
          'Buka menu DASHBOARD > Pusat pada bar sisi.',
          'Semak BAHAGIAN A: INFO PEGAWAI DAN STAF DI PUSAT (dibuka secara lalai) bagi melihat ringkasan bilangan staf, peratus kelengkapan profil dan senarai pegawai.',
          'Gunakan penapis jabatan, carian nama/kepakaran, status kompetensi atau penapis senarai untuk mencari pegawai tertentu, lalu klik Lihat Curriculum Vitae (CV) pada baris pegawai untuk terus ke paparan CV.',
          'Klik tajuk BAHAGIAN B: INFO SETIAP JABATAN (disembunyikan secara lalai) untuk membandingkan statistik mengikut setiap jabatan di bawah pusat anda.',
          'Klik tajuk BAHAGIAN C: ANALITIK & CARTA STATISTIK PUSAT (disembunyikan secara lalai) untuk melihat graf taburan jawatan, gred, kelayakan akademik, kompetensi digital dan sejarah perkhidmatan.',
        ],
        keyDetails: [
          {
            label: 'Bahagian Auto-Hide',
            detail:
              'Bahagian B dan Bahagian C ditutup secara lalai supaya halaman ringkas dan pantas dimuatkan; klik bar tajuk bahagian untuk membuka atau menutup paparan.',
          },
          {
            label: 'Skop Data',
            detail:
              'Ketua Pusat melihat semua staf aktif dalam pusat seliaan sahaja, manakala Admin boleh menukar pilihan pusat.',
          },
        ],
      },
      {
        id: 'direktori-kepakaran-kp',
        order: '02',
        sectionLabel: 'DASHBOARD',
        pageName: 'Direktori Kepakaran',
        summary:
          'Enjin carian pakar rujuk seluruh pusat untuk mengenal pasti pegawai yang memiliki pensijilan IAB, kepakaran Digital & AI, penglibatan Fungsi 1–6, kursus atau sejarah perkhidmatan tertentu.',
        steps: [
          'Buka menu DASHBOARD > Direktori Kepakaran.',
          'Taip kata kunci pada kotak carian atas (contoh: nama pegawai, modul IAB, Generative AI, NPQEL atau nama jawatan terdahulu) atau tapis mengikut Jabatan.',
          'Klik bar tajuk mana-mana bahagian yang disembunyikan secara lalai (Auto-Hide): BAHAGIAN 1: KOMPETENSI IAB, BAHAGIAN 2: KOMPETENSI DIGITAL & AI, BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI, KURSUS DIHADIRI atau SEJARAH PERKHIDMATAN untuk meneliti senarai pegawai yang sepadan.',
          'Klik ikon atau butang Profil / Lihat Curriculum Vitae (CV) pada rekod pegawai untuk menyemak latar belakang lengkap sebelum melantik pakar rujuk atau penceramah.',
        ],
        keyDetails: [
          {
            label: 'Carian Merentas Modul',
            detail:
              'Satu carian akan menapis kesemua bahagian secara serentak dan memaparkan bilangan padanan pada tajuk setiap bahagian.',
          },
          {
            label: 'Paparan Auto-Hide',
            detail:
              'Kesemua bahagian direktori ditutup secara lalai; klik tajuk bahagian yang diperlukan sahaja untuk mengelakkan skrol yang panjang.',
          },
        ],
      },
      {
        id: 'analisis-kapasiti-kp',
        order: '03',
        sectionLabel: 'DASHBOARD',
        pageName: 'Analisis Kapasiti Kepakaran',
        summary:
          'Halaman analitik strategik untuk menilai kekuatan kapasiti sumber manusia pusat merentas 5 dimensi kepakaran serta mengenal pasti jurang latihan dan kepakaran.',
        steps: [
          'Buka menu DASHBOARD > Analisis Kapasiti Kepakaran.',
          'Gunakan penapis di bahagian atas untuk menapis mengikut Jabatan atau Pegawai tertentu (nama pegawai dipaparkan bersama label KP/KJ dan singkatan jabatan).',
          'Klik mana-mana daripada 5 bahagian Auto-Hide untuk melihat flashcards KPI dan graf taburan terperinci: Bahagian 1 (Kompetensi IAB), Bahagian 2 (Kompetensi Digital & AI), Bahagian 3 (Kepakaran Mengikut Fungsi), Bahagian 4 (Kursus Dihadiri) dan Bahagian 5 (Sejarah Perkhidmatan).',
          'Gunakan maklumat graf dan jadual pecahan untuk merancang penempatan tugas, pelantikan pasukan pemikir dan keperluan latihan jabatan di bawah pusat.',
        ],
        keyDetails: [
          {
            label: '5 Dimensi Auto-Hide',
            detail:
              'Setiap bahagian Bahagian 1 hingga Bahagian 5 ditutup secara lalai bagi memastikan paparan kemas; buka bahagian tertentu mengikut keperluan semakan.',
          },
          {
            label: 'Metrik & Taburan',
            detail:
              'Menampilkan bilangan pegawai berkelayakan, kategori kepakaran utama Digital & AI paling dominan, serta taburan tempoh sejarah perkhidmatan.',
          },
        ],
      },
    ],
  },
  {
    id: 'ketua-jabatan',
    label: 'Ketua Jabatan',
    subtitle: 'Panduan Pemantauan & Pengurusan Kepakaran Peringkat Jabatan',
    scopeDescription:
      'Merangkumi penggunaan halaman Dashboard Jabatan, Direktori Kepakaran dan Analisis Kapasiti Kepakaran khusus bagi pegawai dan pensyarah di bawah jabatan seliaan anda.',
    icon: Building2,
    guides: [
      {
        id: 'dashboard-jabatan',
        order: '01',
        sectionLabel: 'DASHBOARD',
        pageName: 'Dashboard Jabatan',
        summary:
          'Memantau status pengisian profil, kekuatan kelayakan akademik, pengalaman mengajar, kompetensi digital dan sejarah perkhidmatan staf dalam jabatan anda.',
        steps: [
          'Buka menu DASHBOARD > Jabatan pada bar sisi.',
          'Semak BAHAGIAN A: INFO PEGAWAI DAN STAF DI JABATAN (dibuka secara lalai) untuk melihat kad metrik jabatan dan tahap kelengkapan data setiap pegawai.',
          'Klik tajuk BAHAGIAN B: ANALITIK & CARTA STATISTIK JABATAN (disembunyikan secara lalai) untuk melihat graf Statistik Jawatan & Gred, Kelayakan Akademik Jabatan, Taburan Tempoh Sejarah Perkhidmatan serta Senarai Pakar Mengikut Bidang.',
          'Klik tajuk BAHAGIAN C: DIREKTORI PEGAWAI JABATAN (disembunyikan secara lalai) untuk melihat jadual senarai penuh staf jabatan dengan penapis carian, status pensijilan IAB, Digital/AI dan sejarah perkhidmatan.',
          'Klik Lihat Curriculum Vitae (CV) pada mana-mana pegawai untuk mempratonton atau memuat turun CV rasmi staf tersebut.',
        ],
        keyDetails: [
          {
            label: 'Skop Jabatan',
            detail:
              'Semua angka, carta dan jadual ditapis secara automatik kepada staf dalam jabatan anda sahaja (Ketua Pusat dan Admin boleh menukar pilihan jabatan).',
          },
          {
            label: 'Pemantauan Kelengkapan',
            detail:
              'Gunakan senarai pegawai dalam Bahagian A/C untuk mengenal pasti staf yang masih mempunyai bahagian belum lengkap.',
          },
        ],
      },
      {
        id: 'direktori-kepakaran-kj',
        order: '02',
        sectionLabel: 'DASHBOARD',
        pageName: 'Direktori Kepakaran',
        summary:
          'Membantu Ketua Jabatan mencari pegawai dalam jabatan yang mempunyai tauliah IAB, subkepakaran Digital/AI, pengalaman fungsi atau kursus tertentu dengan pantas.',
        steps: [
          'Buka menu DASHBOARD > Direktori Kepakaran.',
          'Masukkan kata kunci carian (contoh: nama pegawai, nama modul, "Prompt Engineering", "NPQEL" atau organisasi terdahulu).',
          'Klik mana-mana bahagian Auto-Hide — BAHAGIAN 1: KOMPETENSI IAB, BAHAGIAN 2: KOMPETENSI DIGITAL & AI, BAHAGIAN 3: KEPAKARAN MENGIKUT FUNGSI, KURSUS DIHADIRI atau SEJARAH PERKHIDMATAN — untuk memaparkan hasil carian.',
          'Gunakan pautan Lihat Profil atau Lihat CV bagi menyemak bukti dan perincian pengalaman pegawai.',
        ],
        keyDetails: [
          {
            label: 'Bahagian Auto-Hide',
            detail:
              'Semua bahagian ditutup secara lalai dan menunjukkan jumlah padanan pada bar tajuk supaya mudah dibuka mengikut keperluan.',
          },
        ],
      },
      {
        id: 'analisis-kapasiti-kj',
        order: '03',
        sectionLabel: 'DASHBOARD',
        pageName: 'Analisis Kapasiti Kepakaran',
        summary:
          'Menyediakan analisis kuantitatif kekuatan dan jurang kepakaran pegawai di jabatan merentas 5 bahagian utama untuk perancangan pembangunan bakat.',
        steps: [
          'Buka menu DASHBOARD > Analisis Kapasiti Kepakaran.',
          'Tapis mengikut nama pegawai pada dropdown jika ingin menumpukan kepada individu tertentu dalam jabatan.',
          'Buka mana-mana daripada 5 bahagian Auto-Hide (Bahagian 1: Kompetensi IAB, Bahagian 2: Kompetensi Digital & AI, Bahagian 3: Kepakaran Mengikut Fungsi, Bahagian 4: Kursus Dihadiri dan Bahagian 5: Sejarah Perkhidmatan).',
          'Teliti graf dan jadual taburan bagi mengenal pasti bidang kepakaran yang kukuh atau bidang yang memerlukan latihan susulan.',
        ],
        keyDetails: [
          {
            label: '5 Bahagian Analitik',
            detail:
              'Memudahkan Ketua Jabatan menyediakan laporan kapasiti jabatan berasaskan data sebenar yang dikemas kini oleh staf.',
          },
        ],
      },
    ],
  },
  {
    id: 'pensyarah',
    label: 'Pensyarah',
    subtitle: 'Panduan Lengkap Pengisian INFO PERIBADI (CV) & Semua Halaman KEMASKINI',
    scopeDescription:
      'Panduan langkah demi langkah bagi Pensyarah (termasuk pentadbir/ketua yang mengisi rekod peribadi) merangkumi halaman Curriculum Vitae (CV) serta kesemua 15 halaman di bawah bahagian KEMASKINI.',
    icon: UserCheck,
    guides: LECTURER_ALL_GUIDES,
  },
  {
    id: 'bukan-pensyarah',
    label: 'Bukan Pensyarah',
    subtitle: 'Panduan Pengisian INFO PERIBADI (CV) & KEMASKINI untuk Pegawai / Staf Sokongan',
    scopeDescription:
      'Panduan pengisian khusus untuk Pegawai Bukan Pensyarah dan Staf Sokongan. Merangkumi Curriculum Vitae (CV) serta semua halaman di bawah bahagian KEMASKINI kecuali halaman Pengalaman Mengajar dan halaman Fungsi 1 hingga Fungsi 6.',
    icon: Users,
    guides: NON_LECTURER_TAIL_REORDERED,
  },
];

const TAB_MAP = new Map<ManualRoleTabId, ManualRoleTab>(
  MANUAL_ROLE_TABS.map((t) => [t.id, t])
);

export const UserManualPage: React.FC<UserManualPageProps> = ({ userAccount }) => {
  const allowedTabIds = useMemo(() => getAllowedTabsForUser(userAccount), [userAccount]);
  const [selectedTab, setSelectedTab] = useState<ManualRoleTabId>(allowedTabIds[0]);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  // Ensure selectedTab always remains strictly within user's permitted tabs
  const activeTabId: ManualRoleTabId = allowedTabIds.includes(selectedTab)
    ? selectedTab
    : allowedTabIds[0];

  const activeTab = TAB_MAP.get(activeTabId) || MANUAL_ROLE_TABS[0];

  // Reset default expanded state whenever switching tabs (expand first 2 guides by default)
  useEffect(() => {
    const initial: Record<string, boolean> = {};
    activeTab.guides.slice(0, 2).forEach((g) => {
      initial[g.id] = true;
    });
    setExpandedIds(initial);
    setSearchQuery('');
  }, [activeTab.id]);

  const filteredGuides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return activeTab.guides;
    return activeTab.guides.filter((g) => {
      const hay = [
        g.order,
        g.sectionLabel,
        g.pageName,
        g.summary,
        ...g.steps,
        ...g.keyDetails.map((k) => `${k.label} ${k.detail}`),
        g.note || '',
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activeTab.guides, searchQuery]);

  const isAllExpanded = useMemo(() => {
    if (filteredGuides.length === 0) return false;
    return filteredGuides.every((g) => Boolean(expandedIds[g.id]));
  }, [filteredGuides, expandedIds]);

  const handleToggleAll = () => {
    if (isAllExpanded) {
      setExpandedIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredGuides.forEach((g) => {
        next[g.id] = true;
      });
      setExpandedIds(next);
    }
  };

  const toggleGuide = (id: string) => {
    setExpandedIds((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const jumpToGuide = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: true }));
    const el = document.getElementById(`manual-guide-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const roleAccessNote = useMemo(() => {
    if (userAccount.isAdmin || userAccount.role === 'L0') {
      return 'Akses Super Admin · Semua 4 tab panduan dibuka';
    }
    if (userAccount.role === 'L1') {
      return 'Akses Ketua Pusat · Semua 4 tab panduan dibuka';
    }
    if (userAccount.role === 'L2') {
      return 'Akses Ketua Jabatan · Tab Ketua Jabatan, Pensyarah & Bukan Pensyarah';
    }
    if (userAccount.role === 'L3') {
      return 'Akses Pensyarah · Tab Pensyarah sahaja';
    }
    return 'Akses Bukan Pensyarah · Tab Bukan Pensyarah sahaja';
  }, [userAccount]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="bg-[#0B1F3B] text-white rounded-xl border border-[#14325C] border-b-2 border-b-[#C69738] p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#14325C] border border-[#C69738]/40 text-[#F5D076] flex items-center justify-center shrink-0">
                <BookOpenCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-xl font-bold tracking-tight text-white">
                  Manual Pengguna Sistem
                </h2>
                <p className="text-xs text-[#F5D076]">
                  Panduan langkah demi langkah pengisian dan penggunaan mengikut peranan pengguna
                </p>
              </div>
            </div>
            <p className="text-sm text-slate-200 leading-relaxed pt-1">
              Rujukan ringkas dan terstruktur bagi membantu setiap warga IAB mengisi maklumat
              kepakaran dengan tepat, memuat naik bukti sokongan serta memanfaatkan paparan analitik
              dan Curriculum Vitae (CV) rasmi.
            </p>
          </div>

          <div className="bg-[#08172D] border border-white/10 rounded-lg px-4 py-3 text-xs space-y-1 shrink-0">
            <div className="flex items-center gap-2 text-[#F5D076] font-semibold">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{ROLE_SHORT_LABELS[userAccount.role]}</span>
            </div>
            <p className="text-slate-300">{roleAccessNote}</p>
          </div>
        </div>
      </section>

      {/* Role Tabs & Filter Toolbar */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Role Tab Selector (strictly renders only allowed tabs for this user's role) */}
          <div
            role="tablist"
            aria-label="Pilih Peranan Manual Pengguna"
            className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg border border-slate-200 w-fit"
          >
            {allowedTabIds.map((tabId) => {
              const tab = TAB_MAP.get(tabId);
              if (!tab) return null;
              const Icon = tab.icon;
              const isActive = activeTab.id === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setSelectedTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-[#0B1F3B] text-[#F5D076] shadow-sm'
                      : 'text-slate-600 hover:text-[#0B1F3B] hover:bg-white/70'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#C69738]' : 'text-slate-500'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search & Expand/Collapse Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative min-w-[240px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari halaman, medan atau langkah..."
                className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B1F3B]/20 focus:border-[#0B1F3B]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Kosongkan carian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleToggleAll}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3B] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isAllExpanded ? (
                <>
                  <ChevronUp className="w-4 h-4" />
                  <span>Tutup Semua</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-4 h-4" />
                  <span>Buka Semua</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Active Role Summary + Quick Index */}
        <div className="pt-4 border-t border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-[#0B1F3B]">Tab Peranan: {activeTab.label}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{activeTab.guides.length} halaman panduan</span>
              </div>
              <h3 className="text-base font-bold text-[#0B1F3B]">{activeTab.subtitle}</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed max-w-4xl">
                {activeTab.scopeDescription}
              </p>
            </div>
          </div>

          {/* Quick Jump Index */}
          <div className="pt-2">
            <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
              <Compass className="w-3.5 h-3.5 text-[#C69738]" />
              <span>Indeks Pantas Halaman ({activeTab.label})</span>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {activeTab.guides.map((guide) => (
                <button
                  key={guide.id}
                  type="button"
                  onClick={() => jumpToGuide(guide.id)}
                  className="text-left px-3 py-2 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-100 hover:border-[#0B1F3B]/30 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-500 font-mono-tabular truncate">
                      {guide.order} · {guide.sectionLabel}
                    </p>
                    <p className="text-xs font-semibold text-[#0B1F3B] truncate">
                      {guide.pageName}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* General Tip Strip */}
      <section className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs text-emerald-950 leading-relaxed">
          <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Panduan Seragam Kawalan Rekod:</span> Pada semua halaman
            pengisian, gunakan ikon mata (<span className="font-semibold">Lihat Perincian</span>),
            ikon pensel (<span className="font-semibold">Kemaskini</span>) dan ikon tong sampah (
            <span className="font-semibold">Padam</span>) pada kolum Tindakan. Klik{' '}
            <span className="font-semibold">Preview</span> untuk membuka dokumen/URL bukti, dan
            gunakan <span className="font-semibold">See more / See less</span> untuk teks atau
            senarai yang panjang.
          </div>
        </div>
      </section>

      {/* Page-by-Page Guide List */}
      {filteredGuides.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <FileText className="w-8 h-8 text-slate-400 mx-auto" />
          <h4 className="text-sm font-bold text-[#0B1F3B]">
            Tiada halaman panduan sepadan dengan carian anda
          </h4>
          <p className="text-xs text-slate-500">
            Cuba kata kunci lain atau kosongkan carian untuk melihat semua panduan bagi peranan{' '}
            {activeTab.label}.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredGuides.map((guide) => {
            const isOpen = Boolean(searchQuery.trim()) || Boolean(expandedIds[guide.id]);
            return (
              <article
                key={guide.id}
                id={`manual-guide-${guide.id}`}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden scroll-mt-20"
              >
                <button
                  type="button"
                  onClick={() => toggleGuide(guide.id)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50/80 transition-colors"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono-tabular font-bold text-[#C69738]">
                        {guide.order}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold tracking-wide text-slate-600">
                        Bahagian {guide.sectionLabel}
                      </span>
                    </div>
                    <h4 className="text-base font-bold text-[#0B1F3B]">{guide.pageName}</h4>
                    {!isOpen && (
                      <p className="text-xs text-slate-600 line-clamp-1">{guide.summary}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#0B1F3B] shrink-0">
                    <span className="hidden sm:inline">{isOpen ? 'Ringkaskan' : 'Lihat Panduan'}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500" />
                    )}
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-3 border-t border-slate-100 space-y-5">
                    {/* Summary */}
                    <p className="text-sm text-slate-700 leading-relaxed">{guide.summary}</p>

                    {/* Steps & Key Details 2-column grid on desktop */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                      {/* Steps */}
                      <div className="lg:col-span-7 space-y-2.5">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3B]">
                          Langkah Pengisian &amp; Penggunaan
                        </h5>
                        <ol className="space-y-2.5">
                          {guide.steps.map((step, idx) => (
                            <li key={idx} className="flex items-start gap-3 text-xs sm:text-sm text-slate-700 leading-relaxed">
                              <span className="w-6 h-6 rounded-md bg-[#0B1F3B] text-[#F5D076] font-mono-tabular text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <span>{step}</span>
                            </li>
                          ))}
                        </ol>
                      </div>

                      {/* Key Rules / Fields */}
                      <div className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-3">
                        <h5 className="text-xs font-bold uppercase tracking-wider text-[#0B1F3B] flex items-center gap-1.5">
                          <TrendingUp className="w-3.5 h-3.5 text-[#C69738]" />
                          <span>Perkara &amp; Medan Penting</span>
                        </h5>
                        <dl className="divide-y divide-slate-200">
                          {guide.keyDetails.map((item) => (
                            <div key={item.label} className="py-2.5 first:pt-0 last:pb-0 space-y-1">
                              <dt className="text-xs font-bold text-[#0B1F3B]">{item.label}</dt>
                              <dd className="text-xs text-slate-600 leading-relaxed">
                                {item.detail}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </div>
                    </div>

                    {guide.note && (
                      <div className="pt-3 border-t border-slate-100 flex items-start gap-2 text-xs text-slate-600">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <strong className="text-[#0B1F3B]">Catatan:</strong> {guide.note}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
