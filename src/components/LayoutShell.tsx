import React, { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  BookOpenCheck,
  Briefcase,
  Building2,
  CalendarDays,
  ClipboardCheck,
  Cpu,
  FileText,
  FlaskConical,
  Globe,
  GraduationCap,
  Handshake,
  History,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  ShieldCheck,
  TrendingUp,
  Trophy,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { ROLE_SHORT_LABELS } from '../lib/constants';
import type { AppRoute, SystemSetting } from '../types/iab';
import { DriveImage } from './DriveImage';
import { IabCrest } from './IabCrest';

interface LayoutShellProps {
  activeRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  sysSettings?: SystemSetting | null;
  children: React.ReactNode;
}

interface NavItem {
  id: AppRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  visible: boolean;
}

const ROUTE_TITLES: Record<AppRoute, string> = {
  welcome: 'Laman Utama',
  login: 'Log Masuk',
  profile: 'Profil Pegawai',
  'academic-qualifications': 'Kelulusan Akademik',
  'teaching-experience': 'Pengalaman Mengajar',
  'fungsi-latihan': 'Fungsi 1: Latihan dan Pembangunan',
  'fungsi-konsultasi': 'Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)',
  'fungsi-penyelidikan': 'Fungsi 3: Penyelidikan',
  'fungsi-penerbitan': 'Fungsi 4: Penerbitan',
  'fungsi-pentaksiran': 'Fungsi 5: Pentaksiran',
  'fungsi-pemikir': 'Fungsi 6: Pasukan Pemikir',
  'kursus-dihadiri': 'Kursus Dihadiri',
  'sumbangan-luar': 'Sumbangan Luar',
  'sejarah-perkhidmatan': 'Sejarah Perkhidmatan',
  pencapaian: 'Pencapaian',
  'kompetensi-iab': 'Kompetensi IAB',
  'digital-competencies': 'Kompetensi Digital dan AI',
  'center-dashboard': 'Dashboard Pusat',
  'department-dashboard': 'Dashboard Jabatan',
  'expertise-directory': 'Direktori Kepakaran',
  'professional-pdf': 'Curriculum Vitae (CV)',
  'capacity-analysis': 'Analisis Kapasiti Kepakaran',
  'user-manual': 'Manual Pengguna',
  admin: 'Pentadbiran Sistem',
};

export const LayoutShell: React.FC<LayoutShellProps> = ({
  activeRoute,
  onNavigate,
  sysSettings,
  children,
}) => {
  const { userAccount, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [staffPosition, setStaffPosition] = useState<string>('');
  const [staffPhotoId, setStaffPhotoId] = useState<string>('');
  const [liveShowLogoutButton, setLiveShowLogoutButton] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'system_settings', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<SystemSetting>;
          setLiveShowLogoutButton(
            typeof data.showLogoutButton === 'boolean' ? data.showLogoutButton : true
          );
        }
      },
      () => {}
    );
    return () => unsub();
  }, []);

  const showLogoutButton =
    (liveShowLogoutButton !== undefined ? liveShowLogoutButton : sysSettings?.showLogoutButton) !== false;

  useEffect(() => {
    if (!userAccount?.staffId) {
      setStaffPosition('');
      setStaffPhotoId('');
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'staff_profiles', userAccount.staffId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          setStaffPosition(typeof data.position === 'string' ? data.position : '');
          setStaffPhotoId(typeof data.photoDisplayUrl === 'string' ? data.photoDisplayUrl : '');
        }
      },
      () => {}
    );
    return () => unsub();
  }, [userAccount?.staffId]);

  if (!userAccount) return null;

  const isAdmin = userAccount.isAdmin;
  const role = userAccount.role;
  const canViewDashboard = isAdmin || role === 'L1' || role === 'L2';
  const canViewFunctions = isAdmin || role === 'L1' || role === 'L2' || role === 'L3';

  interface NavGroup {
    key: string;
    heading?: string;
    items: NavItem[];
  }

  // Build clean grouped sections matching role matrix
  const rawSections: NavGroup[] = [
    {
      key: 'admin',
      items: [
        {
          id: 'admin',
          label: 'Pentadbiran Sistem',
          icon: ShieldCheck,
          visible: isAdmin,
        },
      ],
    },
    {
      key: 'dashboard',
      heading: 'DASHBOARD',
      items: [
        {
          id: 'center-dashboard',
          label: 'Pusat',
          icon: LayoutDashboard,
          visible: isAdmin || role === 'L1',
        },
        {
          id: 'department-dashboard',
          label: 'Jabatan',
          icon: Building2,
          visible: canViewDashboard,
        },
        {
          id: 'expertise-directory',
          label: 'Direktori Kepakaran',
          icon: Users,
          visible: canViewDashboard,
        },
        {
          id: 'capacity-analysis',
          label: 'Analisis Kapasiti Kepakaran',
          icon: TrendingUp,
          visible: canViewDashboard,
        },
      ],
    },
    {
      key: 'info-peribadi',
      heading: 'INFO PERIBADI',
      items: [
        {
          id: 'professional-pdf',
          label: 'Curriculum Vitae (CV)',
          icon: FileText,
          visible: true,
        },
      ],
    },
    {
      key: 'kemaskini',
      heading: 'KEMASKINI',
      items: [
        {
          id: 'profile',
          label: 'Profil Pegawai',
          icon: UserCircle2,
          visible: true,
        },
        {
          id: 'academic-qualifications',
          label: 'Kelulusan Akademik',
          icon: GraduationCap,
          visible: true,
        },
        {
          id: 'teaching-experience',
          label: 'Pengalaman Mengajar',
          icon: Briefcase,
          visible: true,
        },
        {
          id: 'pencapaian',
          label: 'Pencapaian',
          icon: Trophy,
          visible: true,
        },
        {
          id: 'kompetensi-iab',
          label: 'Kompetensi IAB',
          icon: Award,
          visible: true,
        },
        {
          id: 'digital-competencies',
          label: 'Kompetensi Digital dan AI',
          icon: Cpu,
          visible: true,
        },
        {
          id: 'fungsi-latihan',
          label: 'Fungsi 1: Latihan dan Pembangunan',
          icon: BookOpen,
          visible: canViewFunctions,
        },
        {
          id: 'fungsi-konsultasi',
          label: 'Fungsi 2: Khidmat Pembangunan Organisasi (Konsultasi)',
          icon: Handshake,
          visible: canViewFunctions,
        },
        {
          id: 'fungsi-penyelidikan',
          label: 'Fungsi 3: Penyelidikan',
          icon: FlaskConical,
          visible: canViewFunctions,
        },
        {
          id: 'fungsi-penerbitan',
          label: 'Fungsi 4: Penerbitan',
          icon: BookMarked,
          visible: canViewFunctions,
        },
        {
          id: 'fungsi-pentaksiran',
          label: 'Fungsi 5: Pentaksiran',
          icon: ClipboardCheck,
          visible: canViewFunctions,
        },
        {
          id: 'fungsi-pemikir',
          label: 'Fungsi 6: Pasukan Pemikir',
          icon: Lightbulb,
          visible: canViewFunctions,
        },
        {
          id: 'kursus-dihadiri',
          label: 'Kursus Dihadiri',
          icon: CalendarDays,
          visible: true,
        },
        {
          id: 'sumbangan-luar',
          label: 'Sumbangan Luar',
          icon: Globe,
          visible: true,
        },
        {
          id: 'sejarah-perkhidmatan',
          label: 'Sejarah Perkhidmatan',
          icon: History,
          visible: true,
        },
      ],
    },
    {
      key: 'panduan-pengguna',
      heading: 'PANDUAN PENGGUNA',
      items: [
        {
          id: 'user-manual',
          label: 'Manual Pengguna',
          icon: BookOpenCheck,
          visible: true,
        },
      ],
    },
  ];

  const groupedSections: NavGroup[] = rawSections
    .map((group) => ({
      ...group,
      items: group.items.filter((i) => i.visible),
    }))
    .filter((group) => group.items.length > 0);

  const handleNav = (id: AppRoute) => {
    onNavigate(id);
    setMobileOpen(false);
  };

  const renderNavGroups = () => (
    <div className="space-y-4">
      {groupedSections.map((group) => (
        <div key={group.key} className="space-y-1">
          {group.heading && (
            <p className="px-3.5 pt-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {group.heading}
            </p>
          )}
          {group.items.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors text-left ${
                  active
                    ? 'bg-[#14325C] text-[#F5D076] border border-[#C69738]/40'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C69738]' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-[264px] lg:fixed lg:inset-y-0 bg-[#0B1F3B] text-white border-r border-[#14325C] z-30">
        <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
          <DriveImage
            driveFileId={staffPhotoId}
            fullName={userAccount.displayName || 'Pegawai IAB'}
            className="w-9 h-9 rounded-lg shrink-0"
          />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-white truncate">
              Portal Modal Insan
            </p>
            <p className="text-xs text-[#F5D076] truncate">
              Institut Aminuddin Baki
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 overflow-y-auto" aria-label="Navigasi utama">
          {renderNavGroups()}
        </nav>

        <div className="p-4 border-t border-white/10 bg-[#08172D]">
          <div className={showLogoutButton ? 'mb-3' : ''}>
            <p className="text-xs font-semibold text-white truncate">{userAccount.displayName}</p>
            <p className="text-xs text-slate-400 truncate">
              {ROLE_SHORT_LABELS[userAccount.role]}
              {userAccount.isAdmin ? ' · Admin' : ''}
            </p>
          </div>
          {showLogoutButton && (
            <button
              type="button"
              onClick={() => logout()}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-white/5 hover:bg-red-900/50 hover:text-white rounded-lg border border-white/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              Log Keluar
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/60"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-[#0B1F3B] text-white flex flex-col h-full z-10">
            <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <IabCrest className="w-8 h-8" />
                <span className="text-sm font-bold text-white">Modal Insan IAB</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white"
                aria-label="Tutup menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 overflow-y-auto">
              {renderNavGroups()}
            </nav>
            {showLogoutButton && (
              <div className="p-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => logout()}
                  className="w-full flex items-center justify-center gap-2 px-3 py-2.5 text-xs font-medium text-white bg-white/10 hover:bg-red-900/50 rounded-lg transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Log Keluar
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[264px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0B1F3B] rounded-lg"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="hidden sm:inline text-slate-500 whitespace-nowrap">
                  Sistem Pengurusan Modal Insan IAB
                </span>
                <span className="hidden sm:inline text-slate-300">/</span>
                <h1 className="font-bold text-[#0B1F3B] truncate text-xs sm:text-sm">
                  {ROUTE_TITLES[activeRoute]}
                </h1>
              </div>
              <p className="text-[11px] text-slate-600 truncate mt-0.5">
                Pengguna: <span className="font-bold text-slate-900">{userAccount.displayName}</span>, <span className="font-bold text-red-600">{staffPosition || ROLE_SHORT_LABELS[userAccount.role] || userAccount.role}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden md:flex items-center gap-2 text-xs text-slate-600">
              <BarChart3 className="w-3.5 h-3.5 text-[#C69738]" />
              <span className="font-mono-tabular">{userAccount.staffId || 'IAB'}</span>
              <span aria-hidden="true">·</span>
              <span>{ROLE_SHORT_LABELS[userAccount.role]}</span>
            </div>
            <button
              type="button"
              onClick={() => handleNav('profile')}
              className="px-3.5 py-2 text-xs font-semibold text-[#0B1F3B] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Profil Saya
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
