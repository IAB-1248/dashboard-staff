import React, { useEffect, useRef, useState } from 'react';
import { Check, Edit3, Save, Settings, Trash2, X } from 'lucide-react';

export interface CatalogTabConfig {
  key: string;
  label: string;
  placeholder?: string;
  items: string[];
  minItems?: number;
}

interface AdminCatalogModalProps {
  open: boolean;
  title: string;
  description?: string;
  tabs: CatalogTabConfig[];
  saving?: boolean;
  onClose: () => void;
  onSave: (updatedByKey: Record<string, string[]>) => Promise<void> | void;
}

export const AdminCatalogModal: React.FC<AdminCatalogModalProps> = ({
  open,
  title,
  description,
  tabs,
  saving = false,
  onClose,
  onSave,
}) => {
  const [activeTabKey, setActiveTabKey] = useState<string>(tabs[0]?.key || '');
  const [draftMap, setDraftMap] = useState<Record<string, string[]>>({});
  const [newItemText, setNewItemText] = useState('');
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editingVal, setEditingVal] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const wasOpenRef = useRef(false);
  const prevTitleRef = useRef('');
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current && prevTitleRef.current === title) {
      return;
    }
    wasOpenRef.current = true;
    prevTitleRef.current = title;
    const currentTabs = tabsRef.current;
    const initial: Record<string, string[]> = {};
    for (const t of currentTabs) {
      initial[t.key] = [...t.items];
    }
    setDraftMap(initial);
    setActiveTabKey(currentTabs[0]?.key || '');
    setNewItemText('');
    setEditingIdx(null);
    setEditingVal('');
    setErrorMsg('');
  }, [open, title]);

  if (!open || tabs.length === 0) return null;

  const activeTab = tabs.find((t) => t.key === activeTabKey) || tabs[0];
  const currentList = draftMap[activeTab.key] || [];

  const getCommittedDraftMap = (): Record<string, string[]> => {
    if (editingIdx === null) return draftMap;
    const v = editingVal.trim();
    if (!v) return draftMap;
    return {
      ...draftMap,
      [activeTab.key]: (draftMap[activeTab.key] || []).map((x, i) =>
        i === editingIdx ? v : x
      ),
    };
  };

  const handleAddItem = () => {
    const val = newItemText.trim();
    if (!val) return;
    setErrorMsg('');
    if (currentList.some((x) => x.toLowerCase() === val.toLowerCase())) {
      setErrorMsg(`"${val}" sudah wujud dalam senarai.`);
      return;
    }
    setDraftMap((prev) => ({
      ...prev,
      [activeTab.key]: [...(prev[activeTab.key] || []), val],
    }));
    setNewItemText('');
  };

  const handleConfirmInlineEdit = (idx: number) => {
    const v = editingVal.trim();
    if (!v) return;
    setDraftMap((prev) => ({
      ...prev,
      [activeTab.key]: (prev[activeTab.key] || []).map((x, i) => (i === idx ? v : x)),
    }));
    setEditingIdx(null);
    setEditingVal('');
  };

  const handleDeleteItem = (idx: number) => {
    setDraftMap((prev) => ({
      ...prev,
      [activeTab.key]: (prev[activeTab.key] || []).filter((_, i) => i !== idx),
    }));
    if (editingIdx === idx) {
      setEditingIdx(null);
      setEditingVal('');
    }
  };

  const handleSubmit = async () => {
    const committedMap = getCommittedDraftMap();
    if (editingIdx !== null) {
      setDraftMap(committedMap);
      setEditingIdx(null);
      setEditingVal('');
    }
    const cleanedMap: Record<string, string[]> = {};
    for (const t of tabs) {
      const cleaned = Array.from(
        new Set((committedMap[t.key] || []).map((s) => s.trim()).filter(Boolean))
      );
      const minRequired = t.minItems ?? 1;
      if (cleaned.length < minRequired) {
        setActiveTabKey(t.key);
        setErrorMsg(`Senarai "${t.label}" mesti mengandungi sekurang-kurangnya ${minRequired} item.`);
        return;
      }
      cleanedMap[t.key] = cleaned;
    }
    setErrorMsg('');
    await onSave(cleanedMap);
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-xl border border-slate-200 max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[#0B1F3B] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B] truncate">{title}</h3>
              {description && (
                <p className="text-[11px] text-slate-500 truncate">{description}</p>
              )}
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

        {tabs.length > 1 && (
          <div className="px-5 pt-3 pb-2 border-b border-slate-100 flex flex-wrap gap-1.5 bg-slate-50">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  const committedMap = getCommittedDraftMap();
                  if (committedMap !== draftMap) {
                    setDraftMap(committedMap);
                  }
                  setActiveTabKey(t.key);
                  setEditingIdx(null);
                  setEditingVal('');
                  setNewItemText('');
                  setErrorMsg('');
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  activeTab.key === t.key
                    ? 'bg-[#0B1F3B] text-white border-[#0B1F3B]'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t.label} ({(draftMap[t.key] || []).length})
              </button>
            ))}
          </div>
        )}

        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          <div className="flex gap-2">
            <input
              type="text"
              value={newItemText}
              onChange={(e) => setNewItemText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddItem();
                }
              }}
              placeholder={activeTab.placeholder || `Tambah ${activeTab.label.toLowerCase()} baharu...`}
              className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handleAddItem}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg shrink-0"
            >
              Tambah
            </button>
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-red-600">{errorMsg}</p>
          )}

          <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
            {currentList.map((item, idx) => (
              <div
                key={`${activeTab.key}-${idx}-${item}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200"
              >
                {editingIdx === idx ? (
                  <div className="flex-1 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingVal}
                      onChange={(e) => setEditingVal(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleConfirmInlineEdit(idx);
                        }
                      }}
                      className="flex-1 px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                    />
                    <button
                      type="button"
                      onClick={() => handleConfirmInlineEdit(idx)}
                      className="text-emerald-700 hover:text-emerald-900"
                      aria-label="Simpan perubahan item"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="font-medium text-slate-800">{item}</span>
                )}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingIdx(idx);
                      setEditingVal(item);
                    }}
                    className="text-slate-400 hover:text-[#0B1F3B]"
                    aria-label={`Edit ${item}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(idx)}
                    className="text-slate-400 hover:text-red-700"
                    aria-label={`Padam ${item}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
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
            {saving ? 'Menyimpan...' : 'Simpan Senarai'}
          </button>
        </div>
      </div>
    </div>
  );
};
