import React from 'react';
import { ChevronDown, ChevronUp, Edit3, Eye, Trash2, X } from 'lucide-react';

export const KEMASKINI_INITIAL_ROWS = 5;
export const KEMASKINI_TEXT_THRESHOLD = 75;

export function toggleRowExpansion(
  prev: Record<string, boolean>,
  key: string
): Record<string, boolean> {
  return { ...prev, [key]: !prev[key] };
}

interface KemaskiniIconActionsProps {
  onView?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  canEdit?: boolean;
  viewTitle?: string;
  editTitle?: string;
  deleteTitle?: string;
  disabled?: boolean;
}

export const KemaskiniIconActions: React.FC<KemaskiniIconActionsProps> = ({
  onView,
  onEdit,
  onDelete,
  canEdit = false,
  viewTitle = 'Lihat butiran',
  editTitle = 'Kemas kini',
  deleteTitle = 'Padam rekod',
  disabled = false,
}) => {
  return (
    <div className="inline-flex items-center justify-end gap-1">
      {onView && (
        <button
          type="button"
          onClick={onView}
          disabled={disabled}
          title={viewTitle}
          aria-label={viewTitle}
          className="p-1.5 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 hover:bg-sky-100 hover:text-sky-900 transition-colors disabled:opacity-50"
        >
          <Eye className="w-3.5 h-3.5" />
        </button>
      )}
      {canEdit && onEdit && (
        <button
          type="button"
          onClick={onEdit}
          disabled={disabled}
          title={editTitle}
          aria-label={editTitle}
          className="p-1.5 rounded-lg border border-slate-200 bg-slate-100 text-[#0B1F3B] hover:bg-slate-200 transition-colors disabled:opacity-50"
        >
          <Edit3 className="w-3.5 h-3.5" />
        </button>
      )}
      {canEdit && onDelete && (
        <button
          type="button"
          onClick={onDelete}
          disabled={disabled}
          title={deleteTitle}
          aria-label={deleteTitle}
          className="p-1.5 rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-900 transition-colors disabled:opacity-50"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

interface KemaskiniExpandableTextProps {
  text?: string | null;
  expanded: boolean;
  onToggle: () => void;
  maxChars?: number;
  className?: string;
  placeholder?: string;
}

export const KemaskiniExpandableText: React.FC<KemaskiniExpandableTextProps> = ({
  text,
  expanded,
  onToggle,
  maxChars = KEMASKINI_TEXT_THRESHOLD,
  className = '',
  placeholder = '-',
}) => {
  const clean = (text || '').trim();
  if (!clean) {
    return <span className="text-slate-400">{placeholder}</span>;
  }
  const isLong = clean.length > maxChars || clean.includes('\n');
  const display =
    !isLong || expanded ? clean : `${clean.slice(0, maxChars).trimEnd()}...`;

  return (
    <div className="min-w-0">
      <div className={`break-words whitespace-pre-line ${className}`}>{display}</div>
      {isLong && (
        <button
          type="button"
          onClick={onToggle}
          className="mt-0.5 text-[11px] font-semibold text-[#0B1F3B] hover:text-[#9D741E] underline focus:outline-none"
        >
          {expanded ? 'See less' : 'See more'}
        </button>
      )}
    </div>
  );
};

interface KemaskiniPaginationFooterProps {
  totalCount: number;
  showAll: boolean;
  onToggleShowAll: () => void;
  initialLimit?: number;
  noun?: string;
}

export const KemaskiniPaginationFooter: React.FC<KemaskiniPaginationFooterProps> = ({
  totalCount,
  showAll,
  onToggleShowAll,
  initialLimit = KEMASKINI_INITIAL_ROWS,
  noun = 'rekod',
}) => {
  if (totalCount === 0) return null;
  const visibleCount = showAll ? totalCount : Math.min(initialLimit, totalCount);
  const remaining = Math.max(0, totalCount - initialLimit);

  return (
    <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
      <span className="text-slate-600">
        Memaparkan <strong className="text-[#0B1F3B]">{visibleCount}</strong> daripada{' '}
        <strong className="text-[#0B1F3B]">{totalCount}</strong> {noun}
      </span>
      {totalCount > initialLimit && (
        <button
          type="button"
          onClick={onToggleShowAll}
          className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors"
        >
          {showAll ? (
            <>
              See less <ChevronUp className="w-3.5 h-3.5" />
            </>
          ) : (
            <>
              See more (+{remaining} lagi) <ChevronDown className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      )}
    </div>
  );
};

export interface DetailFieldItem {
  label: string;
  value: React.ReactNode;
  fullWidth?: boolean;
}

interface KemaskiniRecordDetailModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  fields: DetailFieldItem[];
  onClose: () => void;
  onEdit?: () => void;
}

export const KemaskiniRecordDetailModal: React.FC<KemaskiniRecordDetailModalProps> = ({
  open,
  title,
  subtitle,
  fields,
  onClose,
  onEdit,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-200"
      >
        <div className="px-5 py-4 bg-[#0B1F3B] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h4 className="text-sm font-bold break-words">{title}</h4>
            {subtitle && <p className="text-[11px] text-slate-300 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-300 hover:text-white rounded-lg shrink-0"
            aria-label="Tutup paparan butiran"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          {fields.map((field, idx) => (
            <div
              key={`${field.label}-${idx}`}
              className={`bg-slate-50 border border-slate-200/80 rounded-lg p-3 ${
                field.fullWidth ? 'sm:col-span-2' : ''
              }`}
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                {field.label}
              </div>
              <div className="text-slate-800 font-medium break-words whitespace-pre-line">
                {field.value ?? '-'}
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
          {onEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEdit();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3B] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
            >
              <Edit3 className="w-3.5 h-3.5" />
              Kemas Kini
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
