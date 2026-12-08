import React from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  Users,
} from 'lucide-react';
import { IabCrest } from '../components/IabCrest';

interface WelcomePageProps {
  onGoToLogin: () => void;
}

export const WelcomePage: React.FC<WelcomePageProps> = ({ onGoToLogin }) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 lg:px-10 h-16 flex items-center justify-between gap-8">
        <a
          href="#utama"
          className="text-base sm:text-lg font-bold tracking-tight text-[#0B1F3B] whitespace-nowrap shrink-0 flex items-center gap-2.5"
        >
          <IabCrest className="w-8 h-8 shrink-0" />
          <span>Modal Insan IAB</span>
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <a href="#pengenalan" className="hover:text-[#0B1F3B] transition-colors whitespace-nowrap shrink-0">
            Pengenalan
          </a>
          <a href="#keupayaan" className="hover:text-[#0B1F3B] transition-colors whitespace-nowrap shrink-0">
            Keupayaan
          </a>
          <a href="#keselamatan" className="hover:text-[#0B1F3B] transition-colors whitespace-nowrap shrink-0">
            Keselamatan
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onGoToLogin}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Log Masuk
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <main className="flex-1">
        <section id="pengenalan" className="bg-[#0B1F3B] text-white border-b-4 border-[#C69738]">
          <div className="max-w-4xl mx-auto px-6 lg:px-10 py-16 lg:py-24 flex flex-col items-center text-center">
            <img
              src={`${import.meta.env.BASE_URL.replace(/\/$/, '')}/assets/aistudio/LOGO-KPM_UNIT_WHITE--26-IAB_eec24b5c.png`}
              alt="Logo Kementerian Pendidikan & IAB"
              className="h-20 sm:h-28 object-contain mx-auto mb-8 filter drop-shadow-md"
            />
            <div className="space-y-6 max-w-3xl mx-auto">
              <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-extrabold leading-tight tracking-tight text-white text-balance">
                Sistem Pengurusan Modal Insan dan Kepakaran IAB
              </h1>
              <p className="text-base text-slate-300 leading-relaxed text-center max-w-2xl mx-auto">
                Platform pangkalan data berpusat rasmi untuk mengurus biodata pegawai, maklumat perkhidmatan,
                kelayakan akademik, kepakaran instruksional, kompetensi digital dan kecerdasan buatan (AI),
                penerbitan serta analisis kapasiti organisasi secara bersepadu.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
                <button
                  type="button"
                  onClick={onGoToLogin}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-bold text-[#0B1F3B] bg-[#C69738] hover:bg-[#d7a846] rounded-lg transition-colors whitespace-nowrap shadow-md"
                >
                  Log Masuk Portal Rasmi
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Core Capabilities */}
        <section id="keupayaan" className="max-w-6xl mx-auto px-6 lg:px-10 py-14 lg:py-16 text-center">
          <div className="max-w-2xl mx-auto mb-12">
            <h2 className="text-2xl font-bold text-[#0B1F3B]">Keupayaan Utama Platform</h2>
            <p className="text-sm text-slate-600 mt-2 leading-relaxed text-center">
              Dibangunkan khusus bagi menyokong pengurusan bakat, pencarian pakar rujuk, dan perancangan strategik IAB.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-left">
            {[
              {
                icon: Users,
                title: 'Profil Pegawai Berstruktur',
                desc: 'Pengurusan lengkap maklumat peribadi, perkhidmatan, organisasi, kelayakan akademik, pengalaman serta penerbitan dengan indikator kelengkapan masa nyata.',
              },
              {
                icon: Award,
                title: 'Direktori Kepakaran & AI',
                desc: 'Pencarian berbilang kriteria bagi mengenal pasti pensyarah, fasilitator, penceramah, jurulatih dan pakar kompetensi digital serta GenAI.',
              },
              {
                icon: BarChart3,
                title: 'Dashboard Pusat & Jabatan',
                desc: 'Visualisasi KPI, taburan gred, kelayakan, dan jurang kapasiti mengikut skop kuasa Ketua Pusat (L1) dan Ketua Jabatan (L2).',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 shadow-xs hover:shadow-md transition-shadow"
                >
                  <div className="w-10 h-10 rounded-lg bg-[#0B1F3B]/5 text-[#0B1F3B] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-bold text-[#0B1F3B]">{item.title}</h3>
                  <p className="text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Governance & Security Notice */}
        <section id="keselamatan" className="bg-white border-t border-slate-200">
          <div className="max-w-4xl mx-auto px-6 lg:px-10 py-12 flex flex-col items-center text-center space-y-4">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-lg font-bold text-[#0B1F3B]">Akses Terkawal Warga IAB</h2>
              <p className="text-sm text-slate-600 leading-relaxed text-center">
                Setiap akaun baharu memerlukan pendaftaran atau kelulusan Pentadbir Sistem (Admin) sebelum
                kebenaran membaca atau mengemas kini rekod organisasi diberikan.
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToLogin}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg transition-colors whitespace-nowrap shadow-sm"
            >
              Teruskan ke Log Masuk
            </button>
          </div>
        </section>
      </main>

      <footer className="bg-[#0B1F3B] text-slate-400 text-xs py-5 px-6 lg:px-10 text-center">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-2">
          <span>© {new Date().getFullYear()} Institut Aminuddin Baki (IAB), Kementerian Pendidikan</span>
          <span>Sistem Pengurusan Modal Insan dan Kepakaran</span>
        </div>
      </footer>
    </div>
  );
};
