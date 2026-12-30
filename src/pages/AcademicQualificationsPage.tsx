import React, { useEffect, useMemo, useState } from 'react';
import { Edit3, Eye, GraduationCap, Loader2, Plus, Save, Settings, X } from 'lucide-react';
import { AdminCatalogModal, type CatalogTabConfig } from '../components/AdminCatalogModal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import {
  KEMASKINI_INITIAL_ROWS,
  KemaskiniExpandableText,
  KemaskiniIconActions,
  KemaskiniPaginationFooter,
  KemaskiniRecordDetailModal,
  toggleRowExpansion,
} from '../components/KemaskiniTableControls';
import { AnalyticsTabBar } from '../components/ModuleAnalyticsPrimitives';
import { AcademicQualificationsAnalyticsView } from '../components/analytics/ProfileAndCareerAnalytics';
import { StaffScopeSelector } from '../components/StaffScopeSelector';
import { useToast } from '../components/Toast';
import {
  DEFAULT_INSTITUTION_CATEGORIES,
  QUALIFICATION_LEVELS,
  formatKemaskiniTimestamp,
  sortQualificationsHighestFirst,
} from '../lib/constants';
import {
  addOrUpdateQualification,
  deleteQualification,
  getStaffProfileBundle,
  getSystemSettings,
  makeRecordId,
  saveSystemSettings,
} from '../services/firestoreService';
import type {
  Department,
  OrganizationCenter,
  Qualification,
  QualificationLevel,
  StaffProfile,
  SystemSetting,
  UserAccount,
} from '../types/iab';

interface AcademicQualificationsPageProps {
  userAccount: UserAccount;
  profiles: StaffProfile[];
  organizations?: OrganizationCenter[];
  departments?: Department[];
  sysSettings: SystemSetting | null;
  onSystemSettingsUpdated?: () => Promise<void> | void;
}

export const AcademicQualificationsPage: React.FC<AcademicQualificationsPageProps> = ({
  userAccount,
  profiles,
  organizations = [],
  departments = [],
  sysSettings: initialSettings,
  onSystemSettingsUpdated,
}) => {
  const { showToast } = useToast();
  const canSwitchStaff =
    userAccount.isAdmin || userAccount.role === 'L1' || userAccount.role === 'L2';
  const isSupervisor = canSwitchStaff;
  const [activeTab, setActiveTab] = useState<'records' | 'analytics'>('records');
  const [selectedStaffId, setSelectedStaffId] = useState(userAccount.staffId);
  const [loading, setLoading] = useState(true);
  const [sysSettings, setSysSettings] = useState<SystemSetting | null>(initialSettings);

  const [targetProfile, setTargetProfile] = useState<StaffProfile | null>(null);
  const [qualifications, setQualifications] = useState<Qualification[]>([]);

  // Modal Add/Edit Qualification
  const [showQualForm, setShowQualForm] = useState(false);
  const [editingQualId, setEditingQualId] = useState<string | null>(null);
  const [qLevel, setQLevel] = useState<QualificationLevel>('');
  const [qInst, setQInst] = useState('');
  const [qField, setQField] = useState('');
  const [qYear, setQYear] = useState('');
  const [qNotes, setQNotes] = useState('');
  const [savingQual, setSavingQual] = useState(false);
  const [deletingQual, setDeletingQual] = useState<Qualification | null>(null);
  const [viewingQual, setViewingQual] = useState<Qualification | null>(null);
  const [showAllQual, setShowAllQual] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState<Record<string, boolean>>({});

  // Admin Catalog Modal (Tahap & Institusi)
  const [catalogModalKind, setCatalogModalKind] = useState<null | 'level' | 'institution'>(null);
  const [savingCatalog, setSavingCatalog] = useState(false);

  useEffect(() => {
    setSysSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    if (!selectedStaffId && userAccount.staffId) {
      setSelectedStaffId(userAccount.staffId);
    }
  }, [userAccount.staffId, selectedStaffId]);

  const [adminEditMode, setAdminEditMode] = useState(false);

  useEffect(() => {
    setAdminEditMode(false);
  }, [selectedStaffId]);

  const activeProfile =
    profiles.find((p) => p.staffId === selectedStaffId) || targetProfile;
  const isOwnRecord = selectedStaffId === userAccount.staffId;
  const canEdit = isOwnRecord || (userAccount.isAdmin && adminEditMode);

  const qualificationLevelOptions = useMemo(
    () =>
      sysSettings?.qualificationLevelCategories?.length
        ? sysSettings.qualificationLevelCategories
        : QUALIFICATION_LEVELS,
    [sysSettings?.qualificationLevelCategories]
  );

  const institutionOptions = useMemo(
    () =>
      sysSettings?.institutionCategories?.length
        ? sysSettings.institutionCategories
        : DEFAULT_INSTITUTION_CATEGORIES,
    [sysSettings?.institutionCategories]
  );

  const sortedQualifications = useMemo(
    () => sortQualificationsHighestFirst(qualifications),
    [qualifications]
  );

  const loadRecords = async (staffIdToLoad: string) => {
    if (!staffIdToLoad) return;
    setLoading(true);
    try {
      const bundle = await getStaffProfileBundle(staffIdToLoad, userAccount);
      setTargetProfile(bundle.profile);
      setQualifications(bundle.qualifications);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal memuatkan kelayakan akademik.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedStaffId) {
      loadRecords(selectedStaffId);
    }
  }, [selectedStaffId]);

  const handleSaveQualification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !selectedStaffId) return;
    if (!qLevel.trim() || !qInst.trim() || !qField.trim() || !qYear.trim()) {
      showToast('error', 'Sila lengkapkan Tahap, Institusi, Bidang Pengajian dan Tahun Tamat.');
      return;
    }

    setSavingQual(true);
    try {
      const targetUid =
        activeProfile?.uid || (isOwnRecord ? userAccount.uid : '') || '';
      const existingQual = editingQualId
        ? qualifications.find((q) => q.id === editingQualId)
        : null;
      await addOrUpdateQualification(
        {
          id: editingQualId || makeRecordId('QUAL'),
          staffId: selectedStaffId,
          uid: targetUid,
          centerId: activeProfile?.centerId || userAccount.centerId || '',
          departmentId: activeProfile?.departmentId || userAccount.departmentId || '',
          level: qLevel,
          institution: qInst.trim(),
          fieldOfStudy: qField.trim(),
          graduationYear: qYear.trim(),
          notes: qNotes.trim(),
          status: 'active',
        },
        !editingQualId,
        Boolean(existingQual && existingQual.uid === '' && targetUid)
      );
      showToast('success', 'Kelayakan akademik berjaya disimpan.');
      setShowQualForm(false);
      setEditingQualId(null);
      setQInst('');
      setQField('');
      setQYear('');
      setQNotes('');
      await loadRecords(selectedStaffId);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal menyimpan kelayakan akademik.');
    } finally {
      setSavingQual(false);
    }
  };

  const catalogModalConfig = useMemo((): {
    title: string;
    description: string;
    tabs: CatalogTabConfig[];
  } => {
    if (catalogModalKind === 'level') {
      return {
        title: 'Urus Pilihan Tahap Kelayakan Akademik (Admin)',
        description: 'Tambah, sunting atau padam pilihan Tahap kelayakan akademik.',
        tabs: [
          {
            key: 'level',
            label: 'Tahap Kelayakan',
            placeholder: 'Contoh: Sijil Profesional / Pasca Doktoral',
            items: qualificationLevelOptions,
          },
        ],
      };
    }
    return {
      title: 'Urus Senarai Pilihan Institusi (Admin)',
      description: 'Tambah, sunting atau padam pilihan institusi pengajian tinggi.',
      tabs: [
        {
          key: 'institution',
          label: 'Senarai Institusi',
          placeholder: 'Contoh: UMP / Universiti Luar Negara',
          items: institutionOptions,
        },
      ],
    };
  }, [catalogModalKind, qualificationLevelOptions, institutionOptions]);

  const handleSaveCatalogModal = async (updatedByKey: Record<string, string[]>) => {
    if (!userAccount.isAdmin || !catalogModalKind) return;
    setSavingCatalog(true);
    try {
      if (catalogModalKind === 'level') {
        await saveSystemSettings({
          qualificationLevelCategories: updatedByKey.level || [],
        });
      } else {
        await saveSystemSettings({
          institutionCategories: updatedByKey.institution || [],
        });
      }
      const updated = await getSystemSettings().catch(() => null);
      if (updated) setSysSettings(updated);
      await onSystemSettingsUpdated?.();
      showToast(
        'success',
        catalogModalKind === 'level'
          ? 'Senarai Tahap berjaya dikemas kini.'
          : 'Senarai Institusi berjaya dikemas kini.'
      );
      setCatalogModalKind(null);
    } catch (err: any) {
      showToast('error', err?.message || 'Gagal menyimpan senarai pilihan.');
    } finally {
      setSavingCatalog(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0B1F3B] text-[#F5D076] flex items-center justify-center shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-extrabold text-[#0B1F3B]">Kelulusan Akademik</h1>
              <p className="text-xs text-slate-500 mt-1">
                Disusun bermula daripada kelayakan akademik tertinggi (PhD ke Diploma / Kelayakan Lain).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canSwitchStaff && (profiles.length > 0 || Boolean(userAccount.staffId)) && (
              <StaffScopeSelector
                userAccount={userAccount}
                profiles={profiles}
                organizations={organizations}
                departments={departments}
                selectedStaffId={selectedStaffId}
                onSelectStaffId={(sid) => {
                  setSelectedStaffId(sid);
                  setActiveTab('records');
                }}
              />
            )}
            {userAccount.isAdmin && !isOwnRecord && (
              <button
                type="button"
                onClick={() => setAdminEditMode((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  adminEditMode
                    ? 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                    : 'bg-[#0B1F3B] text-white border-[#0B1F3B] hover:bg-[#14325C]'
                }`}
              >
                {adminEditMode ? (
                  <>
                    <Eye className="w-3.5 h-3.5" /> Mod Lihat Sahaja
                  </>
                ) : (
                  <>
                    <Edit3 className="w-3.5 h-3.5" /> Kemas Kini
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        <AnalyticsTabBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          recordsLabel="Rekod Kelulusan Akademik"
          isSupervisor={isSupervisor}
        />
      </div>

      {isSupervisor && activeTab === 'analytics' ? (
        <AcademicQualificationsAnalyticsView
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
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3B]">
              Senarai Kelayakan Akademik{' '}
              {activeProfile?.fullName ? `— ${activeProfile.fullName}` : ''}
            </h2>
            <p className="text-xs text-slate-500">
              Rekod kelayakan akademik rasmi pegawai mengikut susunan kelayakan tertinggi di atas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userAccount.isAdmin && canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setCatalogModalKind('level')}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  <Settings className="w-3.5 h-3.5" /> Edit Tahap (Admin)
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogModalKind('institution')}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                >
                  <Settings className="w-3.5 h-3.5" /> Edit Senarai Institusi (Admin)
                </button>
              </>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingQualId(null);
                  setQLevel('');
                  setQInst('');
                  setQField('');
                  setQYear('');
                  setQNotes('');
                  setShowQualForm(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Kelayakan
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center gap-2">
            <Loader2 className="w-6 h-6 text-[#0B1F3B] animate-spin" />
            <p className="text-xs text-slate-500">Memuatkan rekod kelayakan akademik...</p>
          </div>
        ) : sortedQualifications.length === 0 ? (
          <div className="p-8 text-center bg-slate-50 border border-dashed border-slate-300 rounded-xl">
            <GraduationCap className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700">Tiada kelayakan akademik direkodkan</p>
          </div>
        ) : (() => {
          const visibleQualifications = showAllQual
            ? sortedQualifications
            : sortedQualifications.slice(0, KEMASKINI_INITIAL_ROWS);
          const openEditModal = (q: Qualification) => {
            setEditingQualId(q.id);
            setQLevel(q.level);
            setQInst(q.institution);
            setQField(q.fieldOfStudy);
            setQYear(q.graduationYear);
            setQNotes(q.notes || '');
            setShowQualForm(true);
          };

          return (
            <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
              {/* Mobile & Tablet Card View */}
              <div className="lg:hidden divide-y divide-slate-200">
                {visibleQualifications.map((q, idx) => {
                  const isExpanded = Boolean(expandedRowIds[q.id]);
                  const kemaskiniLabel = formatKemaskiniTimestamp(q.updatedAt || q.createdAt) || '-';
                  return (
                    <div key={q.id} className="p-4 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[11px] font-mono-tabular font-semibold text-slate-400 mr-1.5">
                            {idx + 1}.
                          </span>
                          <span className="text-xs font-bold text-[#0B1F3B]">{q.level}</span>
                          <span className="ml-2 text-xs font-mono-tabular text-slate-600">
                            ({q.graduationYear})
                          </span>
                        </div>
                        <KemaskiniIconActions
                          canEdit={canEdit}
                          onView={() => setViewingQual(q)}
                          onEdit={() => openEditModal(q)}
                          onDelete={() => setDeletingQual(q)}
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 text-xs">
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Institusi
                          </span>
                          <KemaskiniExpandableText
                            text={q.institution}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, q.id))
                            }
                            maxChars={70}
                            className="font-medium text-slate-800"
                          />
                        </div>
                        <div>
                          <span className="text-[10px] font-bold uppercase text-slate-400 block">
                            Bidang Pengajian
                          </span>
                          <KemaskiniExpandableText
                            text={[q.fieldOfStudy, q.notes].filter(Boolean).join('\n')}
                            expanded={isExpanded}
                            onToggle={() =>
                              setExpandedRowIds((prev) => toggleRowExpansion(prev, q.id))
                            }
                            maxChars={75}
                            className="text-slate-700"
                          />
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-500 font-mono-tabular pt-1 border-t border-slate-100">
                        Kemaskini: {kemaskiniLabel}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop 1-Page Table View */}
              <div className="hidden lg:block">
                <table className="w-full table-fixed text-left border-collapse">
                  <colgroup>
                    <col className="w-[5%]" />
                    <col className="w-[14%]" />
                    <col className="w-[22%]" />
                    <col className="w-[29%]" />
                    <col className="w-[8%]" />
                    <col className="w-[12%]" />
                    <col className="w-[10%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                      <th className="py-2.5 px-2.5">Bil.</th>
                      <th className="py-2.5 px-2.5">TAHAP</th>
                      <th className="py-2.5 px-2.5">INSTITUSI</th>
                      <th className="py-2.5 px-2.5">BIDANG PENGAJIAN</th>
                      <th className="py-2.5 px-2.5">TAHUN</th>
                      <th className="py-2.5 px-2.5">KEMASKINI</th>
                      <th className="py-2.5 px-2.5 text-right">Tindakan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {visibleQualifications.map((q, idx) => {
                      const isExpanded = Boolean(expandedRowIds[q.id]);
                      return (
                        <tr key={q.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-2.5 px-2.5 font-mono-tabular font-semibold text-slate-500 align-top">
                            {idx + 1}.
                          </td>
                          <td className="py-2.5 px-2.5 font-bold text-[#0B1F3B] align-top break-words">
                            {q.level}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-800 font-medium align-top">
                            <KemaskiniExpandableText
                              text={q.institution}
                              expanded={isExpanded}
                              onToggle={() =>
                                setExpandedRowIds((prev) => toggleRowExpansion(prev, q.id))
                              }
                              maxChars={60}
                            />
                          </td>
                          <td className="py-2.5 px-2.5 align-top">
                            <KemaskiniExpandableText
                              text={[q.fieldOfStudy, q.notes].filter(Boolean).join('\n')}
                              expanded={isExpanded}
                              onToggle={() =>
                                setExpandedRowIds((prev) => toggleRowExpansion(prev, q.id))
                              }
                              maxChars={75}
                              className="text-slate-800 font-medium"
                            />
                          </td>
                          <td className="py-2.5 px-2.5 font-mono-tabular text-slate-700 align-top">
                            {q.graduationYear}
                          </td>
                          <td className="py-2.5 px-2.5 text-[11px] text-slate-500 font-mono-tabular align-top break-words">
                            {formatKemaskiniTimestamp(q.updatedAt || q.createdAt) || '-'}
                          </td>
                          <td className="py-2.5 px-2.5 text-right align-top">
                            <KemaskiniIconActions
                              canEdit={canEdit}
                              onView={() => setViewingQual(q)}
                              onEdit={() => openEditModal(q)}
                              onDelete={() => setDeletingQual(q)}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <KemaskiniPaginationFooter
                totalCount={sortedQualifications.length}
                showAll={showAllQual}
                onToggleShowAll={() => setShowAllQual((prev) => !prev)}
                noun="kelayakan akademik"
              />
            </div>
          );
        })()}
        </div>
      )}

      <KemaskiniRecordDetailModal
        open={Boolean(viewingQual)}
        title={viewingQual ? `${viewingQual.level} — ${viewingQual.fieldOfStudy}` : ''}
        subtitle={activeProfile?.fullName || undefined}
        onClose={() => setViewingQual(null)}
        onEdit={
          canEdit && viewingQual
            ? () => {
                setEditingQualId(viewingQual.id);
                setQLevel(viewingQual.level);
                setQInst(viewingQual.institution);
                setQField(viewingQual.fieldOfStudy);
                setQYear(viewingQual.graduationYear);
                setQNotes(viewingQual.notes || '');
                setShowQualForm(true);
              }
            : undefined
        }
        fields={
          viewingQual
            ? [
                { label: 'Tahap Kelayakan', value: viewingQual.level },
                { label: 'Tahun Tamat', value: viewingQual.graduationYear },
                { label: 'Institusi', value: viewingQual.institution, fullWidth: true },
                { label: 'Bidang Pengajian', value: viewingQual.fieldOfStudy, fullWidth: true },
                { label: 'Maklumat Berkaitan', value: viewingQual.notes || '-', fullWidth: true },
                {
                  label: 'Kemaskini Terakhir',
                  value: formatKemaskiniTimestamp(viewingQual.updatedAt || viewingQual.createdAt) || '-',
                  fullWidth: true,
                },
              ]
            : []
        }
      />

      <ConfirmDialog
        open={Boolean(deletingQual)}
        title="Padam Kelayakan Akademik"
        description={`Sahkan pemadaman rekod "${deletingQual?.level || ''} — ${deletingQual?.fieldOfStudy || ''}"?`}
        confirmLabel="Padam"
        onConfirm={async () => {
          if (!deletingQual) return;
          await deleteQualification(deletingQual.id, selectedStaffId);
          showToast('success', 'Kelayakan akademik dipadam.');
          setDeletingQual(null);
          await loadRecords(selectedStaffId);
        }}
        onCancel={() => setDeletingQual(null)}
      />

      {showQualForm && canEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!savingQual) setShowQualForm(false);
          }}
        >
          <form
            onSubmit={handleSaveQualification}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl max-w-xl w-full overflow-hidden shadow-2xl border border-slate-200"
          >
            <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
              <h4 className="text-sm font-bold text-[#0B1F3B]">
                {editingQualId ? 'Kemas Kini Kelayakan Akademik' : 'Tambah Kelayakan Akademik'}
              </h4>
              <button
                type="button"
                disabled={savingQual}
                onClick={() => setShowQualForm(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg"
                aria-label="Tutup borang kelayakan"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahap *</label>
                  <select
                    required
                    value={qLevel}
                    onChange={(e) => setQLevel(e.target.value as QualificationLevel)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">--Pilih Tahap--</option>
                    {qLevel && !qualificationLevelOptions.includes(qLevel) && (
                      <option value={qLevel}>{qLevel}</option>
                    )}
                    {qualificationLevelOptions.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tahun Tamat *</label>
                  <input
                    type="text"
                    required
                    value={qYear}
                    onChange={(e) => setQYear(e.target.value)}
                    placeholder="2020"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg font-mono-tabular"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Institusi *</label>
                  <select
                    required
                    value={qInst}
                    onChange={(e) => setQInst(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">-- Pilih Institusi --</option>
                    {qInst && !institutionOptions.includes(qInst) && (
                      <option value={qInst}>{qInst}</option>
                    )}
                    {institutionOptions.map((inst) => (
                      <option key={inst} value={inst}>
                        {inst}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Bidang Pengajian *</label>
                  <input
                    type="text"
                    required
                    value={qField}
                    onChange={(e) => setQField(e.target.value)}
                    placeholder="SAINS KOMPUTER / KEPIMPINAN PENDIDIKAN"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Maklumat Berkaitan</label>
                  <input
                    type="text"
                    value={qNotes}
                    onChange={(e) => setQNotes(e.target.value)}
                    placeholder="Tajuk tesis atau pengkhususan (pilihan)"
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                disabled={savingQual}
                onClick={() => setShowQualForm(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingQual}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingQual ? 'Menyimpan...' : 'Simpan Kelayakan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {userAccount.isAdmin && (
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
