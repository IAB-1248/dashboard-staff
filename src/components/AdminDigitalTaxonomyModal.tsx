import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Check,
  CheckCircle2,
  Edit3,
  Layers,
  ListPlus,
  Plus,
  Save,
  Settings,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  normalizeKnownBiBmToBmBi,
  normalizeTaxonomyToBmBi,
  swapParentheticalOrder,
} from '../lib/constants';
import { BilingualText } from './BilingualText';
import { SearchableSelect } from './SearchableSelect';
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

type TaxonomyTab = 'kategori' | 'domain' | 'subkepakaran' | 'pukal-hierarki';
type InputMode = 'single' | 'bulk';
type HierarchyImportMode = 'replace' | 'merge';
type ClearConfirmScope = 'kategori' | 'domain' | 'subkepakaran' | null;

const MAX_CATEGORIES = 40;
const MAX_DOMAINS_PER_CAT = 40;
const MAX_SUBS_PER_DOMAIN = 60;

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
  let nextNum = maxNum + 1;
  while (
    categories.some(
      (c) => c.code.trim().toUpperCase() === `K${String(nextNum).padStart(2, '0')}`
    )
  ) {
    nextNum += 1;
  }
  return `K${String(nextNum).padStart(2, '0')}`;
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
  let nextSub = maxSub + 1;
  while (
    category.domains.some(
      (d) =>
        d.code.trim().toUpperCase() ===
        `${category.code.trim().toUpperCase()}.${String(nextSub).padStart(2, '0')}`
    )
  ) {
    nextSub += 1;
  }
  return `${category.code}.${String(nextSub).padStart(2, '0')}`;
}

function normalizeRawText(raw: string): string {
  return raw.replace(/^\uFEFF/, '');
}

function splitBulkLines(raw: string): string[] {
  return normalizeRawText(raw)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result.filter(Boolean);
}

function parseDelimitedFields(line: string): string[] {
  if (line.includes('\t')) {
    return line
      .split('\t')
      .map((p) => p.trim())
      .filter(Boolean);
  }
  if (line.includes('|')) {
    return line
      .split('|')
      .map((p) => p.trim())
      .filter(Boolean);
  }
  if (line.includes(';')) {
    return line
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean);
  }
  if (line.includes(',')) {
    return splitCsvLine(line);
  }
  return [line.trim()].filter(Boolean);
}

function isLikelyTaxonomyCode(token: string): boolean {
  const trimmed = token.trim();
  return trimmed.length >= 1 && trimmed.length <= 24 && /^[A-Za-z0-9._-]+$/.test(trimmed);
}

function parseCodeAndNameLine(line: string): { code: string; name: string } {
  const trimmed = line.trim();
  if (trimmed.includes('\t') || trimmed.includes('|') || trimmed.includes(';')) {
    const parts = parseDelimitedFields(trimmed);
    if (parts.length >= 2 && isLikelyTaxonomyCode(parts[0])) {
      return { code: parts[0].toUpperCase(), name: parts.slice(1).join(' ') };
    }
  } else if (trimmed.includes(',')) {
    const parts = splitCsvLine(trimmed);
    if (parts.length >= 2 && isLikelyTaxonomyCode(parts[0])) {
      return { code: parts[0].toUpperCase(), name: parts.slice(1).join(', ') };
    }
  }
  return { code: '', name: trimmed };
}

interface ParsedHierarchyRow {
  catCode?: string;
  catName: string;
  domCode?: string;
  domName: string;
  subName?: string;
}

function isHeaderRow(parts: string[]): boolean {
  if (parts.length < 2) return false;
  const c0 = parts[0].toLowerCase().replace(/[\s_]+/g, '');
  const c1 = parts[1].toLowerCase().replace(/[\s_]+/g, '');
  return (
    (c0 === 'kodkategori' || c0 === 'code' || c0 === 'catcode' || c0 === 'kategori' || c0 === 'category') &&
    (c1 === 'namakategori' || c1 === 'kategori' || c1 === 'category' || c1 === 'namadomain' || c1 === 'domain')
  );
}

function parseHierarchyText(raw: string): {
  rows: ParsedHierarchyRow[];
  invalidLines: number;
} {
  const lines = splitBulkLines(raw);
  const rows: ParsedHierarchyRow[] = [];
  let invalidLines = 0;

  for (const line of lines) {
    const parts = parseDelimitedFields(line);
    if (isHeaderRow(parts)) continue;

    if (parts.length === 2) {
      rows.push({ catName: parts[0], domName: parts[1] });
    } else if (parts.length === 3) {
      rows.push({ catName: parts[0], domName: parts[1], subName: parts[2] });
    } else if (parts.length === 4) {
      if (/^[A-Za-z]{1,6}\d{1,4}$/.test(parts[0])) {
        rows.push({
          catCode: parts[0].toUpperCase(),
          catName: parts[1],
          domName: parts[2],
          subName: parts[3],
        });
      } else {
        rows.push({
          catName: parts[0],
          domCode: parts[1].toUpperCase(),
          domName: parts[2],
          subName: parts[3],
        });
      }
    } else if (parts.length >= 5) {
      rows.push({
        catCode: parts[0].toUpperCase(),
        catName: parts[1],
        domCode: parts[2].toUpperCase(),
        domName: parts[3],
        subName: parts.slice(4).join(' '),
      });
    } else {
      invalidLines += 1;
    }
  }

  return { rows, invalidLines };
}

function mergeHierarchyRowsIntoDraft(
  baseDraft: DigitalExpertiseCategoryConfig[],
  rows: ParsedHierarchyRow[],
  mode: HierarchyImportMode
): {
  nextDraft: DigitalExpertiseCategoryConfig[];
  addedCats: number;
  updatedCats: number;
  addedDoms: number;
  updatedDoms: number;
  addedSubs: number;
  skippedDuplicates: number;
  limitWarning: string;
} {
  const nextDraft = mode === 'replace' ? [] : cloneTaxonomy(baseDraft);
  let addedCats = 0;
  let updatedCats = 0;
  let addedDoms = 0;
  let updatedDoms = 0;
  let addedSubs = 0;
  let skippedDuplicates = 0;
  let limitWarning = '';

  const updatedCatCodes = new Set<string>();
  const updatedDomCodes = new Set<string>();

  for (const row of rows) {
    const catNameClean = normalizeKnownBiBmToBmBi(row.catName.trim());
    const domNameClean = normalizeKnownBiBmToBmBi(row.domName.trim());
    const subNameClean = normalizeKnownBiBmToBmBi(row.subName?.trim() || '');
    if (!catNameClean || !domNameClean) continue;

    let catObj = nextDraft.find(
      (c) =>
        (row.catCode && c.code.toUpperCase() === row.catCode.toUpperCase()) ||
        c.name.toLowerCase() === catNameClean.toLowerCase() ||
        `${c.code} - ${c.name}`.toLowerCase() === catNameClean.toLowerCase() ||
        `${c.code} – ${c.name}`.toLowerCase() === catNameClean.toLowerCase()
    );

    if (!catObj) {
      if (nextDraft.length >= MAX_CATEGORIES) {
        limitWarning = `Had maksimum ${MAX_CATEGORIES} Kategori Kepakaran dicapai.`;
        continue;
      }
      const code = row.catCode
        ? row.catCode.slice(0, 24).toUpperCase()
        : getNextCategoryCode(nextDraft);
      const existingByCode = nextDraft.find((c) => c.code.toUpperCase() === code);
      if (existingByCode) {
        catObj = existingByCode;
      } else {
        catObj = { code, name: catNameClean, domains: [] };
        nextDraft.push(catObj);
        addedCats += 1;
      }
    } else if (
      row.catCode &&
      catObj.code.toUpperCase() === row.catCode.toUpperCase() &&
      catObj.name !== catNameClean &&
      !updatedCatCodes.has(catObj.code)
    ) {
      catObj.name = catNameClean;
      updatedCatCodes.add(catObj.code);
      updatedCats += 1;
    }

    let domObj = catObj.domains.find(
      (d) =>
        (row.domCode && d.code.toUpperCase() === row.domCode.toUpperCase()) ||
        d.name.toLowerCase() === domNameClean.toLowerCase() ||
        `${d.code} - ${d.name}`.toLowerCase() === domNameClean.toLowerCase() ||
        `${d.code} – ${d.name}`.toLowerCase() === domNameClean.toLowerCase()
    );

    if (!domObj) {
      if (catObj.domains.length >= MAX_DOMAINS_PER_CAT) {
        limitWarning = `Had maksimum ${MAX_DOMAINS_PER_CAT} Domain bagi kategori ${catObj.code} dicapai.`;
        continue;
      }
      const domCode = row.domCode
        ? row.domCode.slice(0, 32).toUpperCase()
        : getNextDomainCode(catObj);
      const existingDomByCode = catObj.domains.find((d) => d.code.toUpperCase() === domCode);
      if (existingDomByCode) {
        domObj = existingDomByCode;
      } else {
        domObj = { code: domCode, name: domNameClean, subExpertise: [] };
        catObj.domains.push(domObj);
        addedDoms += 1;
      }
    } else if (
      row.domCode &&
      domObj.code.toUpperCase() === row.domCode.toUpperCase() &&
      domObj.name !== domNameClean &&
      !updatedDomCodes.has(domObj.code)
    ) {
      domObj.name = domNameClean;
      updatedDomCodes.add(domObj.code);
      updatedDoms += 1;
    }

    if (subNameClean) {
      if (domObj.subExpertise.some((s) => s.toLowerCase() === subNameClean.toLowerCase())) {
        skippedDuplicates += 1;
      } else if (domObj.subExpertise.length >= MAX_SUBS_PER_DOMAIN) {
        limitWarning = `Had maksimum ${MAX_SUBS_PER_DOMAIN} Subkepakaran bagi domain ${domObj.code} dicapai.`;
      } else {
        domObj.subExpertise.push(subNameClean);
        addedSubs += 1;
      }
    }
  }

  return {
    nextDraft,
    addedCats,
    updatedCats,
    addedDoms,
    updatedDoms,
    addedSubs,
    skippedDuplicates,
    limitWarning,
  };
}

function applyBulkCategoriesToDraft(
  baseDraft: DigitalExpertiseCategoryConfig[],
  rawText: string
): {
  nextDraft: DigitalExpertiseCategoryConfig[];
  added: number;
  skipped: number;
  firstAddedCode: string;
  hitLimit: boolean;
} {
  const lines = splitBulkLines(rawText);
  const nextDraft = cloneTaxonomy(baseDraft);
  let added = 0;
  let skipped = 0;
  let firstAddedCode = '';
  let hitLimit = false;

  for (const line of lines) {
    const parsed = parseCodeAndNameLine(line);
    const name = normalizeKnownBiBmToBmBi(parsed.name.trim());
    if (!name) continue;
    const code = (parsed.code || getNextCategoryCode(nextDraft)).slice(0, 24).toUpperCase();

    if (
      nextDraft.some(
        (c) => c.code.toUpperCase() === code || c.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      skipped += 1;
      continue;
    }

    if (nextDraft.length >= MAX_CATEGORIES) {
      hitLimit = true;
      break;
    }

    nextDraft.push({ code, name, domains: [] });
    if (!firstAddedCode) firstAddedCode = code;
    added += 1;
  }

  return { nextDraft, added, skipped, firstAddedCode, hitLimit };
}

function applyBulkDomainsToDraft(
  baseDraft: DigitalExpertiseCategoryConfig[],
  targetCatCode: string,
  rawText: string
): {
  nextDraft: DigitalExpertiseCategoryConfig[];
  added: number;
  skipped: number;
  firstAddedDomCode: string;
  hitLimit: boolean;
} {
  const lines = splitBulkLines(rawText);
  const targetCat = baseDraft.find((c) => c.code === targetCatCode);
  if (!targetCat) {
    return {
      nextDraft: baseDraft,
      added: 0,
      skipped: 0,
      firstAddedDomCode: '',
      hitLimit: false,
    };
  }

  const updatedCategory: DigitalExpertiseCategoryConfig = {
    ...targetCat,
    domains: targetCat.domains.map((d) => ({
      ...d,
      subExpertise: [...d.subExpertise],
    })),
  };

  let added = 0;
  let skipped = 0;
  let firstAddedDomCode = '';
  let hitLimit = false;

  for (const line of lines) {
    const parsed = parseCodeAndNameLine(line);
    const name = normalizeKnownBiBmToBmBi(parsed.name.trim());
    if (!name) continue;
    const code = (parsed.code || getNextDomainCode(updatedCategory))
      .slice(0, 32)
      .toUpperCase();

    if (
      updatedCategory.domains.some(
        (d) => d.code.toUpperCase() === code || d.name.toLowerCase() === name.toLowerCase()
      )
    ) {
      skipped += 1;
      continue;
    }

    if (updatedCategory.domains.length >= MAX_DOMAINS_PER_CAT) {
      hitLimit = true;
      break;
    }

    updatedCategory.domains.push({ code, name, subExpertise: [] });
    if (!firstAddedDomCode) firstAddedDomCode = code;
    added += 1;
  }

  const nextDraft = baseDraft.map((c) => (c.code === targetCatCode ? updatedCategory : c));
  return { nextDraft, added, skipped, firstAddedDomCode, hitLimit };
}

function applyBulkSubExpertiseToDraft(
  baseDraft: DigitalExpertiseCategoryConfig[],
  targetCatCode: string,
  targetDomCode: string,
  rawText: string
): {
  nextDraft: DigitalExpertiseCategoryConfig[];
  added: number;
  skipped: number;
  hitLimit: boolean;
} {
  const lines = splitBulkLines(rawText);
  const targetCat = baseDraft.find((c) => c.code === targetCatCode);
  const targetDom = targetCat?.domains.find((d) => d.code === targetDomCode);
  if (!targetCat || !targetDom) {
    return { nextDraft: baseDraft, added: 0, skipped: 0, hitLimit: false };
  }

  const updatedList = [...targetDom.subExpertise];
  let added = 0;
  let skipped = 0;
  let hitLimit = false;

  for (const rawVal of lines) {
    const val = normalizeKnownBiBmToBmBi(rawVal);
    if (updatedList.some((s) => s.toLowerCase() === val.toLowerCase())) {
      skipped += 1;
      continue;
    }
    if (updatedList.length >= MAX_SUBS_PER_DOMAIN) {
      hitLimit = true;
      break;
    }
    updatedList.push(val);
    added += 1;
  }

  const nextDraft = baseDraft.map((c) =>
    c.code === targetCatCode
      ? {
          ...c,
          domains: c.domains.map((d) =>
            d.code === targetDomCode ? { ...d, subExpertise: updatedList } : d
          ),
        }
      : c
  );

  return { nextDraft, added, skipped, hitLimit };
}

export const AdminDigitalTaxonomyModal: React.FC<AdminDigitalTaxonomyModalProps> = ({
  open,
  taxonomy,
  saving = false,
  onClose,
  onSave,
}) => {
  const wasOpenRef = useRef(false);
  const catFileInputRef = useRef<HTMLInputElement | null>(null);
  const domFileInputRef = useRef<HTMLInputElement | null>(null);
  const subFileInputRef = useRef<HTMLInputElement | null>(null);
  const hierarchyFileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<TaxonomyTab>('kategori');
  const [draft, setDraft] = useState<DigitalExpertiseCategoryConfig[]>([]);
  const [selectedCatCode, setSelectedCatCode] = useState<string>('');
  const [selectedDomCode, setSelectedDomCode] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [confirmClearScope, setConfirmClearScope] = useState<ClearConfirmScope>(null);

  // Tab 1: Kategori Kepakaran states
  const [catInputMode, setCatInputMode] = useState<InputMode>('single');
  const [newCatCode, setNewCatCode] = useState('');
  const [newCatName, setNewCatName] = useState('');
  const [bulkCatText, setBulkCatText] = useState('');
  const [editingCatIdx, setEditingCatIdx] = useState<number | null>(null);
  const [editingCatName, setEditingCatName] = useState('');

  // Tab 2: Domain Kepakaran states
  const [domInputMode, setDomInputMode] = useState<InputMode>('single');
  const [newDomCode, setNewDomCode] = useState('');
  const [newDomName, setNewDomName] = useState('');
  const [bulkDomText, setBulkDomText] = useState('');
  const [editingDomIdx, setEditingDomIdx] = useState<number | null>(null);
  const [editingDomName, setEditingDomName] = useState('');

  // Tab 3: Subkepakaran states
  const [subInputMode, setSubInputMode] = useState<InputMode>('single');
  const [newSubName, setNewSubName] = useState('');
  const [bulkSubText, setBulkSubText] = useState('');
  const [editingSubIdx, setEditingSubIdx] = useState<number | null>(null);
  const [editingSubName, setEditingSubName] = useState('');

  // Tab 4: Hierarchy Bulk Import state
  const [bulkHierarchyText, setBulkHierarchyText] = useState('');
  const [hierarchyImportMode, setHierarchyImportMode] = useState<HierarchyImportMode>('replace');

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;

    const cloned = normalizeTaxonomyToBmBi(cloneTaxonomy(taxonomy));
    setDraft(cloned);
    const firstCat = cloned[0];
    setSelectedCatCode(firstCat?.code || '');
    setSelectedDomCode(firstCat?.domains[0]?.code || '');
    setActiveTab('kategori');
    setErrorMsg('');
    setStatusMsg('');
    setConfirmClearScope(null);
    setCatInputMode('single');
    setNewCatCode('');
    setNewCatName('');
    setBulkCatText('');
    setEditingCatIdx(null);
    setEditingCatName('');
    setDomInputMode('single');
    setNewDomCode('');
    setNewDomName('');
    setBulkDomText('');
    setEditingDomIdx(null);
    setEditingDomName('');
    setSubInputMode('single');
    setNewSubName('');
    setBulkSubText('');
    setEditingSubIdx(null);
    setEditingSubName('');
    setBulkHierarchyText('');
    setHierarchyImportMode('replace');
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

  const hierarchyPreview = useMemo(() => {
    if (!bulkHierarchyText.trim()) return null;
    const parsed = parseHierarchyText(bulkHierarchyText);
    const merged = mergeHierarchyRowsIntoDraft(draft, parsed.rows, hierarchyImportMode);
    return {
      totalParsedRows: parsed.rows.length,
      invalidLines: parsed.invalidLines,
      addedCats: merged.addedCats,
      updatedCats: merged.updatedCats,
      addedDoms: merged.addedDoms,
      updatedDoms: merged.updatedDoms,
      addedSubs: merged.addedSubs,
      skippedDuplicates: merged.skippedDuplicates,
      limitWarning: merged.limitWarning,
    };
  }, [bulkHierarchyText, draft, hierarchyImportMode]);

  if (!open) return null;

  const clearInlineEdits = () => {
    setErrorMsg('');
    setStatusMsg('');
    setConfirmClearScope(null);
    setEditingCatIdx(null);
    setEditingCatName('');
    setEditingDomIdx(null);
    setEditingDomName('');
    setEditingSubIdx(null);
    setEditingSubName('');
  };

  const handleImportFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: TaxonomyTab
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawContent = normalizeRawText(await file.text());
      const lineCount = splitBulkLines(rawContent).length;
      if (lineCount === 0) {
        setErrorMsg(`Fail "${file.name}" kosong atau tiada baris data yang sah.`);
        setStatusMsg('');
        return;
      }

      setErrorMsg('');
      setConfirmClearScope(null);

      if (target === 'kategori') {
        setCatInputMode('bulk');
        setBulkCatText(rawContent);
        setStatusMsg(
          `Fail "${file.name}" dimuatkan (${lineCount} baris). Semak dan klik "Tambah Pukal" atau terus klik "Simpan Taksonomi".`
        );
      } else if (target === 'domain') {
        setDomInputMode('bulk');
        setBulkDomText(rawContent);
        setStatusMsg(
          `Fail "${file.name}" dimuatkan (${lineCount} baris). Semak dan klik "Tambah Pukal" atau terus klik "Simpan Taksonomi".`
        );
      } else if (target === 'subkepakaran') {
        setSubInputMode('bulk');
        setBulkSubText(rawContent);
        setStatusMsg(
          `Fail "${file.name}" dimuatkan (${lineCount} baris). Semak dan klik "Tambah Pukal" atau terus klik "Simpan Taksonomi".`
        );
      } else {
        setBulkHierarchyText(rawContent);
        const parsed = parseHierarchyText(rawContent);
        if (parsed.rows.length === 0) {
          setErrorMsg(
            `Fail "${file.name}" dimuatkan tetapi tiada baris hierarki yang sah dikesan. Pastikan pemisah menggunakan "|" atau Tab.`
          );
          setStatusMsg('');
        } else {
          setStatusMsg(
            `Fail "${file.name}" berjaya dimuatkan (${parsed.rows.length} baris sah). Klik butang "Muat ke Draf" atau terus klik "Simpan Taksonomi".`
          );
        }
      }
    } catch {
      setErrorMsg(`Gagal membaca fail "${file.name}". Pastikan fail dalam format teks UTF-8 (.txt / .csv).`);
      setStatusMsg('');
    }
  };

  // Clear All handlers (inline confirmation)
  const handleConfirmClearAll = () => {
    if (confirmClearScope === 'kategori') {
      const removedCount = draft.length;
      setDraft([]);
      setSelectedCatCode('');
      setSelectedDomCode('');
      setEditingCatIdx(null);
      setConfirmClearScope(null);
      setErrorMsg('');
      setStatusMsg(
        `Semua ${removedCount} Kategori Kepakaran dalam draf telah dihapuskan. Sila tambah atau import kategori baharu sebelum menekan "Simpan Taksonomi".`
      );
      return;
    }

    if (confirmClearScope === 'domain' && selectedCategory) {
      const removedCount = selectedCategory.domains.length;
      setDraft((prev) =>
        prev.map((c) => (c.code === selectedCategory.code ? { ...c, domains: [] } : c))
      );
      setSelectedDomCode('');
      setEditingDomIdx(null);
      setConfirmClearScope(null);
      setErrorMsg('');
      setStatusMsg(
        `Semua ${removedCount} Domain Kepakaran di bawah ${selectedCategory.code} telah dihapuskan daripada draf.`
      );
      return;
    }

    if (confirmClearScope === 'subkepakaran' && selectedCategory && selectedDomain) {
      const removedCount = selectedDomain.subExpertise.length;
      setDraft((prev) =>
        prev.map((c) =>
          c.code === selectedCategory.code
            ? {
                ...c,
                domains: c.domains.map((d) =>
                  d.code === selectedDomain.code ? { ...d, subExpertise: [] } : d
                ),
              }
            : c
        )
      );
      setEditingSubIdx(null);
      setConfirmClearScope(null);
      setErrorMsg('');
      setStatusMsg(
        `Semua ${removedCount} Subkepakaran di bawah ${selectedDomain.code} telah dihapuskan daripada draf.`
      );
    }
  };

  // Category handlers
  const handleAddCategory = () => {
    const name = newCatName.trim();
    const code = (newCatCode.trim() || getNextCategoryCode(draft)).toUpperCase();
    if (!name) {
      setErrorMsg('Sila masukkan nama Kategori Kepakaran baharu.');
      return;
    }
    if (draft.length >= MAX_CATEGORIES) {
      setErrorMsg(`Had maksimum ${MAX_CATEGORIES} Kategori Kepakaran telah dicapai.`);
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
    setConfirmClearScope(null);
    setStatusMsg(`Kategori "${code} — ${name}" ditambah ke draf.`);
    setDraft((prev) => [...prev, { code, name, domains: [] }]);
    setSelectedCatCode(code);
    setSelectedDomCode('');
    setNewCatCode('');
    setNewCatName('');
  };

  const handleBulkAddCategories = () => {
    const lines = splitBulkLines(bulkCatText);
    if (lines.length === 0) {
      setErrorMsg('Sila masukkan sekurang-kurangnya satu baris Kategori Kepakaran atau import fail.');
      return;
    }

    const res = applyBulkCategoriesToDraft(draft, bulkCatText);
    if (res.added === 0 && !res.hitLimit) {
      setErrorMsg('Tiada kategori baharu ditambah kerana semua item sudah wujud.');
      setStatusMsg('');
      return;
    }

    setDraft(res.nextDraft);
    if (res.firstAddedCode) {
      setSelectedCatCode(res.firstAddedCode);
      setSelectedDomCode('');
    }
    setBulkCatText('');
    setConfirmClearScope(null);
    setErrorMsg(
      res.hitLimit ? `Sebahagian item diabaikan kerana mencapai had maksimum ${MAX_CATEGORIES} kategori.` : ''
    );
    setStatusMsg(
      `${res.added} kategori baharu ditambah ke draf${
        res.skipped > 0 ? ` (${res.skipped} pendua diabaikan)` : ''
      }.`
    );
  };

  const handleSaveCategoryEdit = (idx: number) => {
    const name = editingCatName.trim();
    if (!name) return;
    setDraft((prev) => prev.map((c, i) => (i === idx ? { ...c, name } : c)));
    setEditingCatIdx(null);
    setEditingCatName('');
  };

  const handleDeleteCategory = (idx: number) => {
    setErrorMsg('');
    setStatusMsg('');
    setConfirmClearScope(null);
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
    if (selectedCategory.domains.length >= MAX_DOMAINS_PER_CAT) {
      setErrorMsg(`Had maksimum ${MAX_DOMAINS_PER_CAT} Domain bagi kategori ini telah dicapai.`);
      return;
    }
    if (selectedCategory.domains.some((d) => d.code.toUpperCase() === code)) {
      setErrorMsg(`Kod domain "${code}" sudah wujud di bawah ${selectedCategory.code}.`);
      return;
    }
    if (selectedCategory.domains.some((d) => d.name.toLowerCase() === name.toLowerCase())) {
      setErrorMsg(`Domain "${name}" sudah wujud di bawah ${selectedCategory.code}.`);
      return;
    }
    setErrorMsg('');
    setConfirmClearScope(null);
    setStatusMsg(`Domain "${code} — ${name}" ditambah ke draf.`);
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

  const handleBulkAddDomains = () => {
    if (!selectedCategory) return;
    const lines = splitBulkLines(bulkDomText);
    if (lines.length === 0) {
      setErrorMsg('Sila masukkan sekurang-kurangnya satu baris Domain Kepakaran atau import fail.');
      return;
    }

    const res = applyBulkDomainsToDraft(draft, selectedCategory.code, bulkDomText);
    if (res.added === 0 && !res.hitLimit) {
      setErrorMsg('Tiada domain baharu ditambah kerana semua item sudah wujud.');
      setStatusMsg('');
      return;
    }

    setDraft(res.nextDraft);
    if (res.firstAddedDomCode) setSelectedDomCode(res.firstAddedDomCode);
    setBulkDomText('');
    setConfirmClearScope(null);
    setErrorMsg(
      res.hitLimit
        ? `Sebahagian item diabaikan kerana mencapai had maksimum ${MAX_DOMAINS_PER_CAT} domain.`
        : ''
    );
    setStatusMsg(
      `${res.added} domain baharu ditambah di bawah ${selectedCategory.code}${
        res.skipped > 0 ? ` (${res.skipped} pendua diabaikan)` : ''
      }.`
    );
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
    setConfirmClearScope(null);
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
    if (selectedDomain.subExpertise.length >= MAX_SUBS_PER_DOMAIN) {
      setErrorMsg(`Had maksimum ${MAX_SUBS_PER_DOMAIN} Subkepakaran bagi domain ini telah dicapai.`);
      return;
    }
    if (selectedDomain.subExpertise.some((s) => s.toLowerCase() === val.toLowerCase())) {
      setErrorMsg(`"${val}" sudah wujud dalam domain ini.`);
      return;
    }
    setErrorMsg('');
    setConfirmClearScope(null);
    setStatusMsg(`Subkepakaran "${val}" ditambah ke draf.`);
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

  const handleBulkAddSubExpertise = () => {
    if (!selectedCategory || !selectedDomain) return;
    const lines = splitBulkLines(bulkSubText);
    if (lines.length === 0) {
      setErrorMsg('Sila masukkan sekurang-kurangnya satu baris Subkepakaran atau import fail.');
      return;
    }

    const res = applyBulkSubExpertiseToDraft(
      draft,
      selectedCategory.code,
      selectedDomain.code,
      bulkSubText
    );
    if (res.added === 0 && !res.hitLimit) {
      setErrorMsg('Tiada subkepakaran baharu ditambah kerana semua item sudah wujud.');
      setStatusMsg('');
      return;
    }

    setDraft(res.nextDraft);
    setBulkSubText('');
    setConfirmClearScope(null);
    setErrorMsg(
      res.hitLimit
        ? `Sebahagian item diabaikan kerana mencapai had maksimum ${MAX_SUBS_PER_DOMAIN} subkepakaran.`
        : ''
    );
    setStatusMsg(
      `${res.added} subkepakaran baharu ditambah di bawah ${selectedDomain.code}${
        res.skipped > 0 ? ` (${res.skipped} pendua diabaikan)` : ''
      }.`
    );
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
    setConfirmClearScope(null);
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

  // Hierarchy bulk handler
  const handleApplyBulkHierarchy = (overrideMode?: HierarchyImportMode) => {
    if (!bulkHierarchyText.trim()) {
      setErrorMsg('Sila tampal teks atau import fail taksonomi terlebih dahulu.');
      return;
    }
    const modeToUse = overrideMode || hierarchyImportMode;
    const parsed = parseHierarchyText(bulkHierarchyText);
    if (parsed.rows.length === 0) {
      setErrorMsg(
        'Format baris tidak sah. Gunakan pemisah "|" atau Tab (daripada Excel), contoh: K01 | Nama Kategori | K01.01 | Nama Domain | Nama Subkepakaran'
      );
      return;
    }

    const merged = mergeHierarchyRowsIntoDraft(draft, parsed.rows, modeToUse);
    if (
      modeToUse === 'merge' &&
      merged.addedCats === 0 &&
      merged.updatedCats === 0 &&
      merged.addedDoms === 0 &&
      merged.updatedDoms === 0 &&
      merged.addedSubs === 0
    ) {
      setErrorMsg(
        merged.limitWarning || 'Tiada perubahan dikesan kerana semua rekod dan nama sudah sepadan dalam draf.'
      );
      setStatusMsg('');
      return;
    }

    setDraft(merged.nextDraft);
    const firstCat = merged.nextDraft[0];
    if (firstCat && (modeToUse === 'replace' || !merged.nextDraft.some((c) => c.code === selectedCatCode))) {
      setSelectedCatCode(firstCat.code);
      setSelectedDomCode(firstCat.domains[0]?.code || '');
    }
    setBulkHierarchyText('');
    setConfirmClearScope(null);
    setErrorMsg(merged.limitWarning);

    const changeParts: string[] = [];
    if (merged.addedCats > 0) changeParts.push(`${merged.addedCats} kategori baharu`);
    if (merged.updatedCats > 0) changeParts.push(`${merged.updatedCats} kategori dikemaskini`);
    if (merged.addedDoms > 0) changeParts.push(`${merged.addedDoms} domain baharu`);
    if (merged.updatedDoms > 0) changeParts.push(`${merged.updatedDoms} domain dikemaskini`);
    if (merged.addedSubs > 0) changeParts.push(`${merged.addedSubs} subkepakaran baharu`);

    setStatusMsg(
      `${modeToUse === 'replace' ? 'Draf diganti dan dimuatkan' : 'Draf dikemaskini'}: ${
        changeParts.join(', ') || 'selesai'
      }${merged.skippedDuplicates > 0 ? ` (${merged.skippedDuplicates} pendua diabaikan)` : ''}. Klik "Simpan Taksonomi" untuk menyimpan ke pangkalan data.`
    );
  };

  const handleSubmit = async () => {
    let workingDraft = cloneTaxonomy(draft);

    // Auto-apply any unapplied bulk input if the Admin pasted/imported a file and clicked Save directly
    if (bulkCatText.trim()) {
      const catRes = applyBulkCategoriesToDraft(workingDraft, bulkCatText);
      workingDraft = catRes.nextDraft;
      setBulkCatText('');
    }
    if (bulkDomText.trim() && (selectedCategory || workingDraft[0])) {
      const targetCatCode = selectedCategory?.code || workingDraft[0].code;
      const domRes = applyBulkDomainsToDraft(workingDraft, targetCatCode, bulkDomText);
      workingDraft = domRes.nextDraft;
      setBulkDomText('');
    }
    if (bulkSubText.trim() && (selectedCategory || workingDraft[0]) && selectedDomain) {
      const targetCatCode = selectedCategory?.code || workingDraft[0].code;
      const subRes = applyBulkSubExpertiseToDraft(
        workingDraft,
        targetCatCode,
        selectedDomain.code,
        bulkSubText
      );
      workingDraft = subRes.nextDraft;
      setBulkSubText('');
    }
    if (bulkHierarchyText.trim()) {
      const parsed = parseHierarchyText(bulkHierarchyText);
      if (parsed.rows.length === 0) {
        setErrorMsg(
          'Format baris import pukal hierarki tidak sah. Semak pemisah "|" atau Tab sebelum menyimpan.'
        );
        return;
      }
      const modeToUse: HierarchyImportMode =
        workingDraft.length === 0 ? 'replace' : hierarchyImportMode;
      const merged = mergeHierarchyRowsIntoDraft(workingDraft, parsed.rows, modeToUse);
      workingDraft = merged.nextDraft;
      setBulkHierarchyText('');
    }

    if (workingDraft.length === 0) {
      setErrorMsg(
        'Taksonomi mesti mengandungi sekurang-kurangnya 1 Kategori Kepakaran sebelum boleh disimpan.'
      );
      return;
    }

    const cleaned: DigitalExpertiseCategoryConfig[] = workingDraft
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

    setDraft(cleaned);
    setErrorMsg('');
    await onSave(cleaned);
  };

  const bulkCatCount = splitBulkLines(bulkCatText).length;
  const bulkDomCount = splitBulkLines(bulkDomText).length;
  const bulkSubCount = splitBulkLines(bulkSubText).length;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 p-4"
      role="dialog"
      aria-modal="true"
    >
      {/* Hidden File Inputs */}
      <input
        ref={catFileInputRef}
        type="file"
        accept=".txt,.csv,.tsv,text/plain,text/csv"
        onChange={(e) => handleImportFile(e, 'kategori')}
        className="hidden"
      />
      <input
        ref={domFileInputRef}
        type="file"
        accept=".txt,.csv,.tsv,text/plain,text/csv"
        onChange={(e) => handleImportFile(e, 'domain')}
        className="hidden"
      />
      <input
        ref={subFileInputRef}
        type="file"
        accept=".txt,.csv,.tsv,text/plain,text/csv"
        onChange={(e) => handleImportFile(e, 'subkepakaran')}
        className="hidden"
      />
      <input
        ref={hierarchyFileInputRef}
        type="file"
        accept=".txt,.csv,.tsv,text/plain,text/csv"
        onChange={(e) => handleImportFile(e, 'pukal-hierarki')}
        className="hidden"
      />

      <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="w-4 h-4 text-[#0B1F3B] shrink-0" />
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#0B1F3B] truncate">
                Kemaskini Taksonomi Kepakaran Digital & AI (Admin)
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Urus senarai Kategori Kepakaran, Domain Kepakaran, dan Subkepakaran secara satu-persatu, pukal atau import fail.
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
          <button
            type="button"
            onClick={() => {
              setActiveTab('pukal-hierarki');
              clearInlineEdits();
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
              activeTab === 'pukal-hierarki'
                ? 'bg-[#C69738] text-[#0B1F3B] border-[#C69738]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Import Pukal (Hierarki)
          </button>
          {draft.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setDraft((prev) =>
                  prev.map((cat) => ({
                    ...cat,
                    name: swapParentheticalOrder(cat.name),
                    domains: cat.domains.map((dom) => ({
                      ...dom,
                      name: swapParentheticalOrder(dom.name),
                      subExpertise: dom.subExpertise.map((s) => swapParentheticalOrder(s)),
                    })),
                  }))
                );
                setErrorMsg('');
                setStatusMsg('Susunan teks BM dan BI dalam draf telah diterbalikkan. Klik "Simpan Taksonomi" untuk menyimpan.');
              }}
              title="Terbalikkan susunan teks Bahasa Inggeris / Bahasa Melayu dalam kurungan"
              className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg border border-slate-200 bg-white text-[#0B1F3B] hover:bg-slate-100 transition-colors"
            >
              <ArrowLeftRight className="w-3 h-3" />
              Terbalikkan BM (BI)
            </button>
          )}
        </div>

        <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
          {errorMsg && (
            <p className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </p>
          )}
          {statusMsg && (
            <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>{statusMsg}</span>
            </p>
          )}

          {activeTab === 'kategori' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Mod Tambah Kategori Kepakaran
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => catFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-amber-50 hover:bg-amber-100 border border-[#C69738]/60 rounded-lg transition-colors"
                  >
                    <Upload className="w-3 h-3" />
                    Import Fail
                  </button>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setCatInputMode('single');
                        setErrorMsg('');
                      }}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        catInputMode === 'single'
                          ? 'bg-[#0B1F3B] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tambah Satu
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCatInputMode('bulk');
                        setErrorMsg('');
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        catInputMode === 'bulk'
                          ? 'bg-[#0B1F3B] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <ListPlus className="w-3 h-3" />
                      Tambah Pukal
                    </button>
                  </div>
                </div>
              </div>

              {catInputMode === 'single' ? (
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
              ) : (
                <div className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] text-slate-600 flex-1 min-w-[200px]">
                      Masukkan <strong>1 kategori setiap baris</strong> (nama sahaja atau{' '}
                      <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">
                        KOD | Nama Kategori
                      </code>
                      ).
                    </p>
                    <button
                      type="button"
                      onClick={() => catFileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                    >
                      <Upload className="w-3 h-3" />
                      Import Fail (.txt / .csv)
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    value={bulkCatText}
                    onChange={(e) => setBulkCatText(e.target.value)}
                    placeholder={'Contoh:\nKepimpinan Digital Hijau\nK10 | Kecerdasan Buatan dalam Pentaksiran'}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {bulkCatCount} baris dikesan (Maksimum {MAX_CATEGORIES} kategori keseluruhan)
                    </span>
                    <button
                      type="button"
                      onClick={handleBulkAddCategories}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      Tambah Pukal ({bulkCatCount})
                    </button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <span className="text-[11px] font-semibold text-slate-600">
                  Senarai Kategori Kepakaran ({draft.length})
                </span>
                {draft.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmClearScope((prev) => (prev === 'kategori' ? null : 'kategori'))
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-3 h-3" />
                    Hapus Semua Data Kategori
                  </button>
                )}
              </div>

              {confirmClearScope === 'kategori' && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] font-medium text-red-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                    <span>
                      Pasti mahu menghapuskan semua {draft.length} Kategori Kepakaran (termasuk semua domain dan subkepakaran) daripada draf?
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmClearScope(null)}
                      className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmClearAll}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                    >
                      Ya, Hapus Semua
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                {draft.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-6 text-center bg-slate-50 rounded-lg border border-dashed border-slate-200">
                    Tiada Kategori Kepakaran dalam draf. Sila tambah kategori baharu atau gunakan tab Import Pukal (Hierarki).
                  </p>
                ) : (
                  draft.map((cat, idx) => (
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
                          <span className="font-mono font-bold text-[#0B1F3B] mr-2">
                            {cat.code}
                          </span>
                          <span className="font-medium text-slate-800">
                            <BilingualText text={cat.name} italicClassName="italic font-normal text-slate-600" />
                          </span>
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
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'domain' && (
            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pilih Kategori Kepakaran
                </label>
                <SearchableSelect
                  value={selectedCategory?.code || ''}
                  options={draft.map((cat) => ({
                    value: cat.code,
                    label: `${cat.code} – ${cat.name}`,
                  }))}
                  onChange={(nextCode) => {
                    setSelectedCatCode(nextCode);
                    const nextCat = draft.find((c) => c.code === nextCode);
                    setSelectedDomCode(nextCat?.domains[0]?.code || '');
                    setEditingDomIdx(null);
                    setConfirmClearScope(null);
                  }}
                  disabled={draft.length === 0}
                  placeholder="-- Tiada kategori dalam draf --"
                  searchPlaceholder="Cari kategori..."
                  renderBilingual
                />
              </div>

              {selectedCategory ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Mod Tambah Domain di bawah {selectedCategory.code}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => domFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-amber-50 hover:bg-amber-100 border border-[#C69738]/60 rounded-lg transition-colors"
                      >
                        <Upload className="w-3 h-3" />
                        Import Fail
                      </button>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDomInputMode('single');
                            setErrorMsg('');
                          }}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            domInputMode === 'single'
                              ? 'bg-[#0B1F3B] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Tambah Satu
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDomInputMode('bulk');
                            setErrorMsg('');
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            domInputMode === 'bulk'
                              ? 'bg-[#0B1F3B] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <ListPlus className="w-3 h-3" />
                          Tambah Pukal
                        </button>
                      </div>
                    </div>
                  </div>

                  {domInputMode === 'single' ? (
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
                  ) : (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-600 flex-1 min-w-[200px]">
                          Masukkan <strong>1 domain setiap baris</strong> di bawah{' '}
                          <strong>{selectedCategory.code}</strong> (nama sahaja atau{' '}
                          <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">
                            KOD | Nama Domain
                          </code>
                          ).
                        </p>
                        <button
                          type="button"
                          onClick={() => domFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                        >
                          <Upload className="w-3 h-3" />
                          Import Fail (.txt / .csv)
                        </button>
                      </div>
                      <textarea
                        rows={4}
                        value={bulkDomText}
                        onChange={(e) => setBulkDomText(e.target.value)}
                        placeholder={'Contoh:\nAnalitik Pembelajaran Pintar\nK01.08 | Tadbir Urus Keselamatan Awan'}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {bulkDomCount} baris dikesan (Maksimum {MAX_DOMAINS_PER_CAT} domain / kategori)
                        </span>
                        <button
                          type="button"
                          onClick={handleBulkAddDomains}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                          Tambah Pukal ({bulkDomCount})
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Senarai Domain di bawah {selectedCategory.code} ({selectedCategory.domains.length})
                    </span>
                    {selectedCategory.domains.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmClearScope((prev) => (prev === 'domain' ? null : 'domain'))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus Semua Data Domain
                      </button>
                    )}
                  </div>

                  {confirmClearScope === 'domain' && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-medium text-red-800">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                        <span>
                          Pasti mahu menghapuskan semua {selectedCategory.domains.length} Domain Kepakaran (termasuk subkepakaran) di bawah{' '}
                          {selectedCategory.code}?
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmClearScope(null)}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmClearAll}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                        >
                          Ya, Hapus Semua
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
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
                              <span className="font-medium text-slate-800">
                                <BilingualText text={dom.name} italicClassName="italic font-normal text-slate-600" />
                              </span>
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
              ) : (
                <p className="text-xs text-slate-500 py-4 text-center">
                  Sila tambah sekurang-kurangnya satu Kategori Kepakaran terlebih dahulu.
                </p>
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
                  <SearchableSelect
                    value={selectedCategory?.code || ''}
                    options={draft.map((cat) => ({
                      value: cat.code,
                      label: `${cat.code} – ${cat.name}`,
                    }))}
                    onChange={(nextCode) => {
                      setSelectedCatCode(nextCode);
                      const nextCat = draft.find((c) => c.code === nextCode);
                      setSelectedDomCode(nextCat?.domains[0]?.code || '');
                      setEditingSubIdx(null);
                      setConfirmClearScope(null);
                    }}
                    disabled={draft.length === 0}
                    placeholder="-- Tiada kategori dalam draf --"
                    searchPlaceholder="Cari kategori..."
                    renderBilingual
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Domain Kepakaran
                  </label>
                  <SearchableSelect
                    value={selectedDomain?.code || ''}
                    options={(selectedCategory?.domains || []).map((dom) => ({
                      value: dom.code,
                      label: `${dom.code} – ${dom.name}`,
                    }))}
                    onChange={(nextDomCode) => {
                      setSelectedDomCode(nextDomCode);
                      setEditingSubIdx(null);
                      setConfirmClearScope(null);
                    }}
                    disabled={!selectedCategory || selectedCategory.domains.length === 0}
                    placeholder="-- Tiada domain di bawah kategori ini --"
                    searchPlaceholder="Cari domain..."
                    renderBilingual
                  />
                </div>
              </div>

              {selectedDomain ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Mod Tambah Subkepakaran di bawah {selectedDomain.code}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => subFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-amber-50 hover:bg-amber-100 border border-[#C69738]/60 rounded-lg transition-colors"
                      >
                        <Upload className="w-3 h-3" />
                        Import Fail
                      </button>
                      <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSubInputMode('single');
                            setErrorMsg('');
                          }}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            subInputMode === 'single'
                              ? 'bg-[#0B1F3B] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Tambah Satu
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSubInputMode('bulk');
                            setErrorMsg('');
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                            subInputMode === 'bulk'
                              ? 'bg-[#0B1F3B] text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          <ListPlus className="w-3 h-3" />
                          Tambah Pukal
                        </button>
                      </div>
                    </div>
                  </div>

                  {subInputMode === 'single' ? (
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
                  ) : (
                    <div className="space-y-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[11px] text-slate-600 flex-1 min-w-[200px]">
                          Tampal atau masukkan <strong>1 subkepakaran setiap baris</strong> di bawah{' '}
                          <strong>
                            {selectedDomain.code} — {selectedDomain.name}
                          </strong>
                          .
                        </p>
                        <button
                          type="button"
                          onClick={() => subFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B1F3B] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg"
                        >
                          <Upload className="w-3 h-3" />
                          Import Fail (.txt / .csv)
                        </button>
                      </div>
                      <textarea
                        rows={5}
                        value={bulkSubText}
                        onChange={(e) => setBulkSubText(e.target.value)}
                        placeholder={
                          'Contoh:\nReka Bentuk Prom AI Pendidikan\nAutomasi Aliran Kerja Guru\nPenilaian Berbantukan AI'
                        }
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] text-slate-500">
                          {bulkSubCount} baris dikesan (Maksimum {MAX_SUBS_PER_DOMAIN} subkepakaran / domain)
                        </span>
                        <button
                          type="button"
                          onClick={handleBulkAddSubExpertise}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                        >
                          <ListPlus className="w-3.5 h-3.5" />
                          Tambah Pukal ({bulkSubCount})
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Senarai Subkepakaran di bawah {selectedDomain.code} ({selectedDomain.subExpertise.length})
                    </span>
                    {selectedDomain.subExpertise.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmClearScope((prev) =>
                            prev === 'subkepakaran' ? null : 'subkepakaran'
                          )
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus Semua Data Subkepakaran
                      </button>
                    )}
                  </div>

                  {confirmClearScope === 'subkepakaran' && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] font-medium text-red-800">
                        <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                        <span>
                          Pasti mahu menghapuskan semua {selectedDomain.subExpertise.length} Subkepakaran di bawah{' '}
                          {selectedDomain.code}?
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setConfirmClearScope(null)}
                          className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmClearAll}
                          className="px-2.5 py-1 text-[11px] font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md"
                        >
                          Ya, Hapus Semua
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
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
                            <span className="font-medium text-slate-800">
                              <BilingualText text={sub} italicClassName="italic font-normal text-slate-600" />
                            </span>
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

          {activeTab === 'pukal-hierarki' && (
            <div className="space-y-3">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#0B1F3B]">
                    Import Pukal Kategori, Domain &amp; Subkepakaran Sekaligus
                  </p>
                  <button
                    type="button"
                    onClick={() => hierarchyFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B1F3B] bg-[#C69738]/20 hover:bg-[#C69738]/30 border border-[#C69738] rounded-lg transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Import Fail (.txt / .csv)
                  </button>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Import fail <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">.txt</code> /{' '}
                  <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">.csv</code>, tampal jadual daripada Excel (Tab), atau masukkan baris menggunakan pemisah{' '}
                  <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">|</code>:
                </p>
                <ul className="text-[11px] text-slate-600 list-disc pl-4 space-y-0.5">
                  <li>
                    <strong>3 Lajur (Auto Kod):</strong>{' '}
                    <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">
                      Nama Kategori | Nama Domain | Nama Subkepakaran
                    </code>
                  </li>
                  <li>
                    <strong>5 Lajur (Kod Ditetapkan):</strong>{' '}
                    <code className="px-1 py-0.5 bg-white border border-slate-200 rounded">
                      K01 | Nama Kategori | K01.01 | Nama Domain | Nama Subkepakaran
                    </code>
                  </li>
                </ul>

                <div className="pt-1 flex flex-wrap items-center gap-2 border-t border-slate-200/70">
                  <span className="text-[11px] font-semibold text-slate-700">Mod Import:</span>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setHierarchyImportMode('replace')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        hierarchyImportMode === 'replace'
                          ? 'bg-[#0B1F3B] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Ganti Semua Data Taksonomi
                    </button>
                    <button
                      type="button"
                      onClick={() => setHierarchyImportMode('merge')}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                        hierarchyImportMode === 'merge'
                          ? 'bg-[#0B1F3B] text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Gabung &amp; Kemaskini Draf Sedia Ada
                    </button>
                  </div>
                </div>
              </div>

              <textarea
                rows={7}
                value={bulkHierarchyText}
                onChange={(e) => {
                  setBulkHierarchyText(e.target.value);
                  setErrorMsg('');
                }}
                placeholder={
                  'Klik butang "Import Fail (.txt / .csv)" di atas atau tampal senarai di sini.\nContoh:\nK01 | AI Literacy and Generative AI | K01.01 | AI Fundamentals | AI Fundamentals (Asas Kecerdasan Buatan)'
                }
                className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg font-mono"
              />

              {hierarchyPreview && (
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-700 space-y-0.5">
                    <p className="font-semibold text-[#0B1F3B]">
                      Pratonton ({hierarchyPreview.totalParsedRows} baris sah · Mod:{' '}
                      {hierarchyImportMode === 'replace' ? 'Ganti Semua' : 'Gabung & Kemaskini'}):
                    </p>
                    <p className="font-mono">
                      +{hierarchyPreview.addedCats} Kategori
                      {hierarchyPreview.updatedCats > 0
                        ? ` (${hierarchyPreview.updatedCats} kemaskini)`
                        : ''}{' '}
                      · +{hierarchyPreview.addedDoms} Domain
                      {hierarchyPreview.updatedDoms > 0
                        ? ` (${hierarchyPreview.updatedDoms} kemaskini)`
                        : ''}{' '}
                      · +{hierarchyPreview.addedSubs} Subkepakaran
                      {hierarchyPreview.skippedDuplicates > 0
                        ? ` · ${hierarchyPreview.skippedDuplicates} pendua`
                        : ''}
                      {hierarchyPreview.invalidLines > 0
                        ? ` · ${hierarchyPreview.invalidLines} baris tidak sah`
                        : ''}
                    </p>
                    {hierarchyPreview.limitWarning && (
                      <p className="text-amber-700 font-medium">{hierarchyPreview.limitWarning}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApplyBulkHierarchy()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3B] hover:bg-[#14325C] rounded-lg"
                  >
                    <ListPlus className="w-3.5 h-3.5" />
                    {hierarchyImportMode === 'replace'
                      ? 'Ganti Semua & Muat ke Draf'
                      : 'Gabung ke Draf Taksonomi'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
          <span className="text-[11px] text-slate-500">
            Jumlah dalam draf: <strong>{draft.length}</strong> kategori ·{' '}
            <strong>{draft.reduce((sum, c) => sum + c.domains.length, 0)}</strong> domain ·{' '}
            <strong>
              {draft.reduce(
                (sum, c) => sum + c.domains.reduce((ds, d) => ds + d.subExpertise.length, 0),
                0
              )}
            </strong>{' '}
            subkepakaran
          </span>
          <div className="flex items-center gap-2">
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
    </div>
  );
};
