import React, { useEffect, useMemo, useState } from 'react';
import { Check, Edit3, Plus, Save, Settings, Trash2, X } from 'lucide-react';
import type {
  DigitalExpertiseCategoryConfig,
  DigitalExpertiseDomainConfig,
} from '../types/iab';

interface AdminDigitalTaxonomyModalProps {
  open: boolean;
  taxonomy: DigitalExpertiseCategoryConfig[];
  saving?: boolean;
  onClose: () => void;
  onSave: (updated: DigitalExpertiseCategoryConfig[]) => Promise<void> | void;
}

type TaxonomyTab = 'kategori' | 'domain' | 'subkepakaran';

function cloneTaxonomy(list: DigitalExpertiseCategoryConfig[]): DigitalExpertiseCategoryConfig[] {
  return list.map((cat) => ({
    code: cat.code,
    name: cat.name,
    domains: (cat.domains || []).map((dom) => ({
      code: dom.code,
      name: dom.name,
      subExpertise: [...(dom.subExpertise || [])],
    })),
  }));
}

function getNextCategoryCode(categories: DigitalExpertiseCategoryConfig[]): string {
  let maxNum = 0;
  for (const cat of categories) {
    const match = /^K(\d+)$/i.exec(cat.code.trim());
    if (match) {
      maxNum = Math.max(maxNum, Number(match[1]));
    }
  }
  return `K${String(maxNum + 1).padStart(2, '0')}`;
}

function getNextDomainCode(category: DigitalExpertiseCategoryConfig): string {
  let maxSub = 0;
  for (const dom of category.domains) {
    const parts = dom.code.trim().split('.');
    const tail = Number(parts[parts.length - 1]);
    if (Number.isFinite(tail)) {
      maxSub = Math.max(maxSub, tail);
    }
  }
  return `${category.code}.${String(maxSub + 1).padStart(2, '0')}`;
}

export const AdminDigitalTaxonomyModal: React.FC<AdminDigitalTaxonomyModalProps> = ({
  open,
  taxonomy,
  saving = false,
  onClose,
  onSave,
}) => {
  const [activeTab, setActiveTab] = useState<TaxonomyTab>('kategori');
  const [draft, setDraft] = useState<DigitalExpertiseCategoryConfig[]>([]);
  const [selectedCatCode, setSelectedCatCode] = useState<string>('');
  const [selectedDomCode, setSelectedDomCode] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');

  // Tab 1: Kategori Kepakaran states
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [editingCatIdx, setEditingCatIdx] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Tab 2: Domain Kepakaran states
  const [newDomCode, setNewDomCode] = useState('');
  const [newDomName, setNewDomName] = useState('');
  const [editingDomIdx, setEditingDomIdx] = useState<number | null>(null);
  const [editingDomName, setEditingDomName] = useState('');

  // Tab 3: Subkepakaran states
  const [newSubName, setNewSubName] = useState('');
  const [editingSubIdx, setEditingSubIdx] = useState<number | null>(null);
  const [editingSubName, setEditingSubName] = useState('');

  useEffect(() => {
    if (!open) return;
    const cloned = cloneTaxonomy(taxonomy);
    setDraft(cloned);
    const firstCat = cloned[0];
    setSelectedCatCode(firstCat?.code || '');
    setSelectedDomCode(firstCat?.domains[0]?.code || '');
    setActiveTab('kategori');
    setErrorMsg('');
    setNewCatCode('');
    setNewCatName('');
    setEditingCatIdx(null);
    setEditingCatName('');
    setNewDomCode('');
    setNewDomName('');
    setEditingDomIdx(null);
    setEditingDomName('');
    setNewSubName('');
    setEditingSubIdx(null);
    setEditingSubName('');
  }, [open, taxonomy]);

  const selectedCategory = useMemo(
    () => draft.find((c) => c.code === selectedCatCode) || draft[0] || null,
    [draft, selectedCatCode]
  );

  const selectedDomain = useMemo(() => {
    if (!selectedCategory) return null;
    return (
      selectedCategory.domains.find((d) => d.code === selectedDomCode) ||
      selectedCategory.domains[0] ||
      null
    );
  }, [selectedCategory, selectedDomCode]);

  if (!open) return null;

  const clearInlineEdits = () => {
    setErrorMsg('');
    setEditingCatIdx(null);
    setEditingCatName('');
    setEditingDomIdx(null);
    setEditingDomName('');
    setEditingSubIdx(null);
    setEditingSubName('');
  };

  // Category handlers
  const handleAddCategory = () => {
    const name = newCatName.trim();
    const code = (newCatCode.trim() || getNextCategoryCode(draft)).toUpperCase();
    if (!name) {
      setErrorMsg('Sila masukkan nama Kategori Kepakaran baharu.');
      return;
    }
    if (draft.some((c) => c.code.toUpperCase() === code)) {
      setErrorMsg(`Kod kategori "${code}" sudah wujud.`);
      return;
    }
    if (draft.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      setErrorMsg(`Kategori "${name}" sudah wujud.`);
      return;
    }
    setErrorMsg('');
    setDraft((prev) => [...prev, { code, name, domains: [] }]);
    setSelectedCatCode(code);
    setSelectedDomCode('');
    setNewCatCode('');
    setNewCatName('');
  };

  const handleSaveCategoryEdit = (idx: number) => {
    const name = editingCatName.trim();
    if (!name) return;
    setDraft((prev) => prev.map((c, i) => (i === idx ? { ...c, name } : c)));
    setEditingCatIdx(null);
    setEditingCatName('');
  };

  const handleDeleteCategory = (idx: number) => {
    if (draft.length <= 1) {
      setErrorMsg('Sekurang-kurangnya 1 Kategori Kepakaran mesti dikekalkan.');
      return;
    }
    setErrorMsg('');
    const removed = draft[idx];
    const next = draft.filter((_, i) => i !== idx);
    setDraft(next);
    if (removed && removed.code === selectedCatCode) {
      setSelectedCatCode(next[0]?.code || '');
      setSelectedDomCode(next[0]?.domains[0]?.code || '');
    }
    setEditingCatIdx(null);
  };

  // Domain handlers
  const handleAddDomain = () => {
    if (!selectedCategory) return;
    const name = newDomName.trim();
    const code = (newDomCode.trim() || getNextDomainCode(selectedCategory)).toUpperCase();
    if (!name) {
      setErrorMsg('Sila masukkan nama Domain Kepakaran baharu.');
      return;
    }
    if (selectedCategory.domains.some((d) => d.code.toUpperCase() === code)) {
      setErrorMsg(`Kod domain "${code}" sudah wujud di bawah ${selectedCategory.code}.`);
      return;
    }
    setErrorMsg('');
    const newDom: DigitalExpertiseDomainConfig = { code, name, subExpertise: [] };
    setDraft((prev) =>
      prev.map((c) =>
        c.code === selectedCategory.code ? { ...c, domains: [...c.domains, newDom] } : c
      )
    );
    setSelectedDomCode(code);
    setNewDomCode('');
    setNewDomName('');
  };

  const handleSaveDomainEdit = (idx: number) => {
    if (!selectedCategory) return;
    const name = editingDomName.trim();
    if (!name) return;
    setDraft((prev) =>
      prev.map((c) =>
        c.code === selectedCategory.code
          ? {
              ...c,
              domains: c.domains.map((d, i) => (i === idx ? { ...d, name } : d)),
            }
          : c
      )
    );
    setEditingDomIdx(null);
    setEditingDomName('');
  };

  const handleDeleteDomain = (idx: number) => {
    if (!selectedCategory) return;
    const removed = selectedCategory.domains[idx];
    const remaining = selectedCategory.domains.filter((_, i) => i !== idx);
    setDraft((prev) =>
      prev.map((c) =>
        c.code === selectedCategory.code ? { ...c, domains: remaining } : c
      )
    );
    if (removed && removed.code === selectedDomCode) {
      setSelectedDomCode(remaining[0]?.code || '');
    }
    setEditingDomIdx(null);
  };

  // Subkepakaran handlers
  const handleAddSubExpertise = () => {
    if (!selectedCategory || !selectedDomain) return;
    const val = newSubName.trim();
    if (!val) {
      setErrorMsg('Sila masukkan nama Subkepakaran baharu.');
      return;
    }
    if (selectedDomain.subExpertise.some((s) => s.toLowerCase() === val.toLowerCase())) {
      setErrorMsg(`"${val}" sudah wujud dalam domain ini.`);
      return;
    }
    setErrorMsg('');
    setDraft((prev) =>
      prev.map((c) =>
        c.code === selectedCategory.code
          ? {
              ...c,
              domains: c.domains.map((d) =>
                d.code === selectedDomain.code
                  ? { ...d, subExpertise: [...d.subExpertise, val] }
                  : d
              ),
            }
          : c
      )
    );
    setNewSubName('');
  };

  const handleSaveSubEdit = (idx: number) => {
    if (!selectedCategory || !selectedDomain) return;
    const val = editingSubName.trim();
    if (!val) return;
    setDraft((prev) =>
      prev.map((c) =>
        c.code === selectedCategory.code
          ? {
              ...c,
              domains: c.domains.map((d) =>
                d.code === selectedDomain.code
                  ? {
                      ...d,
                      subExpertise: d.subExpertise.map((s, i) => (i === idx ? val : s)),
                    }
                  : d
              ),
            }
          : c
      )
    );
    setEditingSubIdx(null);
    setEditingSubName('');
  };

  const handleDeleteSub = (idx: number) => {
    if (!selectedCategory || !selectedDomain) return;
    setDraft((prev) =>
      prev.map((c) =>
        c.code === selectedCategory.code
          ? {
              ...c,
              domains: c.domains.map((d) =>
                d.code === selectedDomain.code
                  ? {
                      ...d,
                      subExpertise: d.subExpertise.filter((_, i) => i !== idx),
                    }
                  : d
              ),
            }
          : c
      )
    );
    setEditingSubIdx(null);
  };

  const handleSubmit = async () => {
    if (draft.length === 0) {
      setErrorMsg('Taksonomi mesti mengandungi sekurang-kurangnya 1 Kategori Kepakaran.');
      return;
    }
    const cleaned: DigitalExpertiseCategoryConfig[] = draft
      .map((cat) => ({
        code: cat.code.trim(),
        name: cat.name.trim(),
        domains: (cat.domains || [])
          .filter((dom) => dom.code.trim() && dom.name.trim())
          .map((dom) => ({
            code: dom.code.trim(),
            name: dom.name.trim(),
            subExpertise: Array.from(
              new Set((dom.subExpertise || []).map((s) => s.trim()).filter(Boolean))
            ),
          })),
      }))
      .filter((cat) => cat.code && cat.name);

    if (cleaned.length === 0) {
      setErrorMsg('Sekurang-kurangnya 1 Kategori Kepakaran yang sah diperlukan.');
      return;
    }
    setErrorMsg('');
    await onSave(cleaned);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[88vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[#0B1F3B] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B] truncate">
                Kemaskini Taksonomi Kepakaran Digital & AI (Admin)
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Urus senarai Kategori Kepakaran, Domain Kepakaran, dan Subkepakaran.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700"
            aria-label="Tutup"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-3 pb-2 border-b border-slate-100 flex flex-wrap gap-1.5 bg-slate-50">
          <button
            type="button"
            onClick={() => {
              setActiveTab('kategori');
              clearInlineEdits();
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              activeTab === 'kategori'
                ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Kategori Kepakaran ({draft.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('domain');
              clearInlineEdits();
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              activeTab === 'domain'
                ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Domain Kepakaran ({selectedCategory?.domains.length || 0})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('subkepakaran');
              clearInlineEdits();
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              activeTab === 'subkepakaran'
                ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            Subkepakaran ({selectedDomain?.subExpertise.length || 0})
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {errorMsg && (
            <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}

          {activeTab === 'kategori' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-[110px_1fr_auto] gap-2">
                <input
                  type="text"
                  value={newCatCode}
                  onChange={(e) => setNewCatCode(e.target.value)}
                  placeholder={getNextCategoryCode(draft)}
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  type="text"
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCategory();
                    }
                  }}
                  placeholder="Nama Kategori Kepakaran baharu..."
                  className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
                <button
                  type="button"
                  onClick={handleAddCategory}
                  className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </button>
              </div>

              <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                {draft.map((cat, idx) => (
                  <div
                    key={cat.code}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    {editingCatIdx === idx ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <span className="font-mono font-bold text-[#0B1F3B] shrink-0">
                          {cat.code}
                        </span>
                        <input
                          type="text"
                          value={editingCatName}
                          onChange={(e) => setEditingCatName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveCategoryEdit(idx);
                            }
                          }}
                          className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveCategoryEdit(idx)}
                          className="text-emerald-700 hover:text-emerald-900"
                          aria-label="Simpan kategori"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCatCode(cat.code);
                          setSelectedDomCode(cat.domains[0]?.code || '');
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <span className="font-mono font-bold text-[#0B1F3B] mr-2">{cat.code}</span>
                        <span className="font-medium text-slate-800">{cat.name}</span>
                        <span className="ml-2 text-[11px] text-slate-500">
                          ({cat.domains.length} domain)
                        </span>
                      </button>
                    )}

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatIdx(idx);
                          setEditingCatName(cat.name);
                        }}
                        className="text-slate-400 hover:text-[#0B1F3B]"
                        aria-label={`Edit ${cat.name}`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(idx)}
                        className="text-slate-400 hover:text-red-700"
                        aria-label={`Padam ${cat.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'domain' && (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pilih Kategori Kepakaran
                </label>
                <select
                  value={selectedCategory?.code || ''}
                  onChange={(e) => {
                    const nextCode = e.target.value;
                    setSelectedCatCode(nextCode);
                    const nextCat = draft.find((c) => c.code === nextCode);
                    setSelectedDomCode(nextCat?.domains[0]?.code || '');
                    setEditingDomIdx(null);
                  }}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {draft.map((cat) => (
                    <option key={cat.code} value={cat.code}>
                      {cat.code} — {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              {selectedCategory && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-[120px_1fr_auto] gap-2">
                    <input
                      type="text"
                      value={newDomCode}
                      onChange={(e) => setNewDomCode(e.target.value)}
                      placeholder={getNextDomainCode(selectedCategory)}
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      value={newDomName}
                      onChange={(e) => setNewDomName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddDomain();
                        }
                      }}
                      placeholder="Nama Domain Kepakaran baharu..."
                      className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleAddDomain}
                      className="inline-flex items-center justify-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {selectedCategory.domains.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-4 text-center">
                        Tiada domain kepakaran untuk kategori ini. Sila tambah domain baharu di atas.
                      </p>
                    ) : (
                      selectedCategory.domains.map((dom, idx) => (
                        <div
                          key={dom.code}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200"
                        >
                          {editingDomIdx === idx ? (
                            <div className="flex-1 flex items-center gap-1.5">
                              <span className="font-mono font-bold text-[#0B1F3B] shrink-0">
                                {dom.code}
                              </span>
                              <input
                                type="text"
                                value={editingDomName}
                                onChange={(e) => setEditingDomName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveDomainEdit(idx);
                                  }
                                }}
                                className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveDomainEdit(idx)}
                                className="text-emerald-700 hover:text-emerald-900"
                                aria-label="Simpan domain"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setSelectedDomCode(dom.code)}
                              className="text-left flex-1 min-w-0"
                            >
                              <span className="font-mono font-bold text-[#0B1F3B] mr-2">
                                {dom.code}
                              </span>
                              <span className="font-medium text-slate-800">{dom.name}</span>
                              <span className="ml-2 text-[11px] text-slate-500">
                                ({dom.subExpertise.length} subkepakaran)
                              </span>
                            </button>
                          )}

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingDomIdx(idx);
                                setEditingDomName(dom.name);
                              }}
                              className="text-slate-400 hover:text-[#0B1F3B]"
                              aria-label={`Edit ${dom.name}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDomain(idx)}
                              className="text-slate-400 hover:text-red-700"
                              aria-label={`Padam ${dom.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'subkepakaran' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Kategori Kepakaran
                  </label>
                  <select
                    value={selectedCategory?.code || ''}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setSelectedCatCode(nextCode);
                      const nextCat = draft.find((c) => c.code === nextCode);
                      setSelectedDomCode(nextCat?.domains[0]?.code || '');
                      setEditingSubIdx(null);
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    {draft.map((cat) => (
                      <option key={cat.code} value={cat.code}>
                        {cat.code} — {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Domain Kepakaran
                  </label>
                  <select
                    value={selectedDomain?.code || ''}
                    onChange={(e) => {
                      setSelectedDomCode(e.target.value);
                      setEditingSubIdx(null);
                    }}
                    disabled={!selectedCategory || selectedCategory.domains.length === 0}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100"
                  >
                    {(selectedCategory?.domains || []).length === 0 ? (
                      <option value="">Tiada domain di bawah kategori ini</option>
                    ) : (
                      (selectedCategory?.domains || []).map((dom) => (
                        <option key={dom.code} value={dom.code}>
                          {dom.code} — {dom.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              {selectedDomain ? (
                <>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newSubName}
                      onChange={(e) => setNewSubName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSubExpertise();
                        }
                      }}
                      placeholder="Tambah subkepakaran baharu..."
                      className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={handleAddSubExpertise}
                      className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah
                    </button>
                  </div>

                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                    {selectedDomain.subExpertise.length === 0 ? (
                      <p className="text-xs text-slate-400 italic py-4 text-center">
                        Tiada subkepakaran berdaftar di bawah domain ini.
                      </p>
                    ) : (
                      selectedDomain.subExpertise.map((sub, idx) => (
                        <div
                          key={`${selectedDomain.code}-${idx}-${sub}`}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200"
                        >
                          {editingSubIdx === idx ? (
                            <div className="flex-1 flex items-center gap-1.5">
                              <input
                                type="text"
                                value={editingSubName}
                                onChange={(e) => setEditingSubName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveSubEdit(idx);
                                  }
                                }}
                                className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveSubEdit(idx)}
                                className="text-emerald-700 hover:text-emerald-900"
                                aria-label="Simpan subkepakaran"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="font-medium text-slate-800">{sub}</span>
                          )}

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSubIdx(idx);
                                setEditingSubName(sub);
                              }}
                              className="text-slate-400 hover:text-[#0B1F3B]"
                              aria-label={`Edit ${sub}`}
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSub(idx)}
                              className="text-slate-400 hover:text-red-700"
                              aria-label={`Padam ${sub}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Sila tambah sekurang-kurangnya satu Domain Kepakaran dalam tab Domain Kepakaran terlebih dahulu.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 flex justify-end gap-2 bg-slate-50">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 text-xs text-slate-600 hover:text-slate-900"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan...' : 'Simpan Taksonomi'}
          </button>
        </div>
      </div>
    </div>
  );
};
