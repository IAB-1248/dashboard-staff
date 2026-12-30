import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { BilingualText } from './BilingualText';

export interface SearchableSelectOption {
  value: string;
  label: string;
  hint?: string;
  pinnedBottom?: boolean;
}

interface SearchableSelectProps {
  id?: string;
  value: string;
  options: SearchableSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  emptyText?: string;
  renderBilingual?: boolean;
}

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  id,
  value,
  options,
  onChange,
  placeholder = '-- Pilih --',
  searchPlaceholder = 'Cari pilihan...',
  disabled = false,
  emptyText = 'Tiada padanan ditemui.',
  renderBilingual = false,
}) => {
  const [open, setOpen] = useState(false);
  const [queryText, setQueryText] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const { regularFiltered, pinnedOptions } = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const regular: SearchableSelectOption[] = [];
    const pinned: SearchableSelectOption[] = [];
    for (const opt of options) {
      if (opt.pinnedBottom) {
        pinned.push(opt);
        continue;
      }
      if (!q) {
        regular.push(opt);
      } else {
        const hay = `${opt.label} ${opt.hint || ''}`.toLowerCase();
        if (hay.includes(q)) regular.push(opt);
      }
    }
    return { regularFiltered: regular, pinnedOptions: pinned };
  }, [options, queryText]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      setQueryText('');
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
    }
  }, [disabled, open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`w-full px-3 py-2 text-sm text-left border rounded-lg flex items-center justify-between gap-2 transition-colors ${
          disabled
            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
            : open
            ? 'bg-white border-[#0B1F3B] ring-1 ring-[#0B1F3B] text-slate-900'
            : 'bg-white border-slate-300 text-slate-900 hover:border-slate-400'
        }`}
      >
        <span className={`truncate ${selectedOption ? 'text-slate-900' : 'text-slate-400'}`}>
          {selectedOption ? (
            renderBilingual ? (
              <BilingualText text={selectedOption.label} />
            ) : (
              selectedOption.label
            )
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown
          className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
            open ? 'rotate-180 text-[#0B1F3B]' : ''
          }`}
        />
      </button>

      {open && !disabled && (
        <div
          role="listbox"
          className="absolute z-30 mt-1.5 w-full bg-white border border-slate-300 rounded-lg shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-slate-200 bg-slate-50 flex items-center gap-2">
            <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full text-xs bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="p-0.5 text-slate-400 hover:text-slate-700"
                aria-label="Kosongkan carian"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {regularFiltered.length === 0 ? (
              <div className="px-3 py-3 text-xs text-slate-500 text-center">{emptyText}</div>
            ) : (
              regularFiltered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors ${
                      isSelected ? 'bg-slate-100/90 font-semibold text-[#0B1F3B]' : 'text-slate-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="block break-words leading-snug">
                        {renderBilingual ? <BilingualText text={opt.label} /> : opt.label}
                      </span>
                      {opt.hint && (
                        <span className="block text-[11px] font-mono-tabular text-slate-500">
                          {opt.hint}
                        </span>
                      )}
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#0B1F3B] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {pinnedOptions.length > 0 && (
            <div className="border-t border-slate-200 bg-amber-50/60">
              {pinnedOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 text-left text-xs flex items-center justify-between gap-2 hover:bg-amber-100/70 transition-colors ${
                      isSelected ? 'bg-amber-100 font-bold text-[#0B1F3B]' : 'font-semibold text-amber-950'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#0B1F3B] shrink-0" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

