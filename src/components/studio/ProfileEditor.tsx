import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FolderGit2,
  GraduationCap,
  Heart,
  Languages,
  Lock,
  Mic,
  Plus,
  ScrollText,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  User,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type {
  AdvisingItem,
  AwardItem,
  CareerProfile,
  CertificateItem,
  EducationItem,
  GrantItem,
  InterestItem,
  LanguageItem,
  LocaleCode,
  PatentItem,
  ProjectItem,
  PublicationItem,
  ReferenceItem,
  SectionKey,
  ServiceItem,
  SkillGroup,
  SocialLink,
  TalkItem,
  TeachingItem,
  VolunteerItem,
  WorkItem,
} from '../../types/career';
import {
  exportJsonResume,
  exportPublicationsToBibtex,
  importJsonResume,
  parseBibtex,
} from '../../lib/importers';
import { getSectionHeading } from '../../lib/locales';
import { generateId } from '../../lib/versioning';

export interface ProfileEditorProps {
  profile: CareerProfile;
  locale: LocaleCode;
  onChangeProfile: (next: CareerProfile) => void;
  onImportProfile: (next: CareerProfile, commitMsg: string) => void;
  /** Controlled by Editor Top Bar `⋯` menu to open the unified JSON Resume / BibTeX / VibeFolio JSON modal */
  importExportModalOpen?: boolean;
  onCloseImportExportModal?: () => void;
}

type SectionGroup = 'core' | 'academic' | 'additional';
type ModalFormatTab = 'json-resume' | 'bibtex' | 'vibefolio-json';

interface SectionMeta {
  key: SectionKey;
  label: string;
  group: SectionGroup;
  icon: React.ComponentType<{ className?: string }>;
}

const SECTION_META: SectionMeta[] = [
  { key: 'basics', label: 'Basics', group: 'core', icon: User },
  { key: 'work', label: 'Experience', group: 'core', icon: Briefcase },
  { key: 'education', label: 'Education', group: 'core', icon: GraduationCap },
  { key: 'projects', label: 'Projects', group: 'core', icon: FolderGit2 },
  { key: 'skills', label: 'Skills', group: 'core', icon: Wrench },
  { key: 'publications', label: 'Publications', group: 'academic', icon: BookOpen },
  { key: 'grants', label: 'Grants', group: 'academic', icon: ScrollText },
  { key: 'teaching', label: 'Teaching', group: 'academic', icon: GraduationCap },
  { key: 'talks', label: 'Talks', group: 'academic', icon: Mic },
  { key: 'patents', label: 'Patents', group: 'academic', icon: Shield },
  { key: 'advising', label: 'Advising', group: 'academic', icon: Users },
  { key: 'service', label: 'Service', group: 'academic', icon: Users },
  { key: 'awards', label: 'Awards', group: 'additional', icon: Award },
  { key: 'certificates', label: 'Certificates', group: 'additional', icon: Shield },
  { key: 'volunteer', label: 'Volunteer', group: 'additional', icon: Heart },
  { key: 'languages', label: 'Languages', group: 'additional', icon: Languages },
  { key: 'interests', label: 'Interests', group: 'additional', icon: Sparkles },
  { key: 'references', label: 'References', group: 'additional', icon: Users },
];

const ACADEMIC_KEYS: SectionKey[] = [
  'publications',
  'grants',
  'teaching',
  'talks',
  'patents',
  'advising',
  'service',
];

const INPUT_CLS =
  'w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#3730A3] focus:outline-none focus:ring-2 focus:ring-[#3730A3]/15 transition';

const LABEL_CLS =
  'block text-[11px] font-semibold uppercase tracking-wider text-stone-600 mb-1';

const ADD_BTN_CLS =
  'inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-900 hover:bg-stone-50 hover:border-stone-400 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40';

function countForSection(profile: CareerProfile, key: SectionKey): number | null {
  if (key === 'basics') return null;
  const arr = profile[key];
  return Array.isArray(arr) ? arr.length : 0;
}

function formatDateRange(start?: string, end?: string): string {
  const s = start?.trim();
  const e = end?.trim();
  if (s && e) return `${s} – ${e}`;
  if (s) return s;
  if (e) return e;
  return '';
}

function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

interface CommaListInputProps {
  label: string;
  values: string[];
  placeholder?: string;
  onChange: (next: string[]) => void;
}

function CommaListInput({ label, values, placeholder, onChange }: CommaListInputProps) {
  const [draft, setDraft] = useState(values.join(', '));
  const [focused, setFocused] = useState(false);

  const displayed = focused ? draft : values.join(', ');

  return (
    <div>
      <label className={LABEL_CLS}>{label}</label>
      <input
        type="text"
        className={INPUT_CLS}
        value={displayed}
        placeholder={placeholder ?? 'Comma-separated items'}
        onFocus={() => {
          setDraft(values.join(', '));
          setFocused(true);
        }}
        onChange={(e) => {
          const val = e.target.value;
          setDraft(val);
          const parsed = val
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          onChange(parsed);
        }}
        onBlur={() => setFocused(false)}
      />
    </div>
  );
}

interface BulletListEditorProps {
  label: string;
  items: string[];
  placeholder?: string;
  onChange: (next: string[]) => void;
}

function BulletListEditor({ label, items, placeholder, onChange }: BulletListEditorProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className={LABEL_CLS + ' mb-0'}>{label}</label>
        <button
          type="button"
          onClick={() => onChange([...items, ''])}
          className="inline-flex items-center gap-1 text-xs font-medium text-[#3730A3] hover:text-[#312E81]"
        >
          <Plus className="h-3.5 w-3.5" /> Add bullet
        </button>
      </div>
      {items.length === 0 && (
        <p className="text-xs text-stone-500">
          No highlights yet. Add measurable outcomes or key points.
        </p>
      )}
      <div className="space-y-2">
        {items.map((bullet, idx) => (
          <div key={idx} className="flex items-start gap-2">
            <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-400" />
            <textarea
              rows={2}
              value={bullet}
              placeholder={
                placeholder ?? 'Describe measurable impact, architecture, or outcome…'
              }
              onChange={(e) => {
                const next = [...items];
                next[idx] = e.target.value;
                onChange(next);
              }}
              className={INPUT_CLS + ' resize-y text-xs leading-relaxed'}
            />
            <button
              type="button"
              title="Remove bullet"
              aria-label="Remove bullet"
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              className="mt-1.5 rounded p-1 text-stone-500 hover:bg-red-50 hover:text-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

interface MoreFieldsSectionProps {
  id: string;
  expanded: boolean;
  onToggle: () => void;
  label?: string;
  filledCount?: number;
  hasPrivate?: boolean;
  children: React.ReactNode;
}

function MoreFieldsSection({
  id,
  expanded,
  onToggle,
  label = 'More & private fields',
  filledCount = 0,
  hasPrivate = false,
  children,
}: MoreFieldsSectionProps) {
  return (
    <div className="border-t border-stone-200 pt-3">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        onClick={onToggle}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 transition"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 text-stone-500" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 text-stone-500" />
        )}
        <span>{label}</span>
        {hasPrivate && <Lock className="h-3 w-3 text-amber-700" aria-hidden="true" />}
        {filledCount > 0 && !expanded && (
          <span className="rounded-full bg-stone-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-stone-600">
            {filledCount} set
          </span>
        )}
      </button>
      {expanded && (
        <div id={id} className="mt-3 space-y-3 rounded-md bg-stone-50/80 p-3">
          {children}
        </div>
      )}
    </div>
  );
}

interface AccordionItemCardProps {
  id: string;
  title: string;
  subtitle?: string;
  dateRange?: string;
  metaPill?: React.ReactNode;
  expanded: boolean;
  onToggle: () => void;
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
  children: React.ReactNode;
}

function AccordionItemCard({
  id,
  title,
  subtitle,
  dateRange,
  metaPill,
  expanded,
  onToggle,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onDelete,
  children,
}: AccordionItemCardProps) {
  const panelId = `panel-${id}`;
  return (
    <div
      className={`rounded-lg border transition-colors ${
        expanded
          ? 'border-stone-300 bg-white'
          : 'border-stone-200 bg-white hover:border-stone-300'
      }`}
    >
      {/* Strictly sibling buttons: toggle trigger left, reorder/delete controls right */}
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          onClick={onToggle}
          className="min-w-0 flex-1 flex items-start gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 rounded"
        >
          {expanded ? (
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-[#3730A3]" />
          ) : (
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" />
          )}
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="truncate text-sm font-semibold text-stone-900">
                {title || 'Untitled Entry'}
              </span>
              {metaPill}
            </div>
            {(subtitle || dateRange) && (
              <div className="flex items-center gap-1.5 text-xs text-stone-600 flex-wrap">
                {subtitle && <span className="truncate max-w-[260px]">{subtitle}</span>}
                {subtitle && dateRange && <span className="text-stone-500">·</span>}
                {dateRange && (
                  <span className="tabular-nums text-stone-500 shrink-0">{dateRange}</span>
                )}
              </div>
            )}
          </div>
        </button>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            disabled={index === 0}
            onClick={onMoveUp}
            title="Move up"
            aria-label="Move entry up"
            className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30"
          >
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={onMoveDown}
            title="Move down"
            aria-label="Move entry down"
            className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-30"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDelete}
            title="Delete entry"
            aria-label="Delete entry"
            className="rounded p-1 text-stone-500 hover:bg-red-50 hover:text-red-700"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {expanded && (
        <div id={panelId} className="border-t border-stone-200 px-4 py-4 space-y-4">
          {children}
        </div>
      )}
    </div>
  );
}

function EmptySectionState({
  message,
  actionLabel,
  onAdd,
}: {
  message: string;
  actionLabel: string;
  onAdd: () => void;
}) {
  return (
    <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50/50 px-5 py-8 text-center space-y-3">
      <p className="text-xs text-stone-600">{message}</p>
      <button type="button" onClick={onAdd} className={ADD_BTN_CLS}>
        <Plus className="h-3.5 w-3.5" />
        {actionLabel}
      </button>
    </div>
  );
}

export function ProfileEditor({
  profile,
  locale,
  onChangeProfile,
  onImportProfile,
  importExportModalOpen,
  onCloseImportExportModal,
}: ProfileEditorProps) {
  const [activeTab, setActiveTab] = useState<SectionKey>('basics');
  const [addedSections, setAddedSections] = useState<SectionKey[]>([]);
  const [addSectionOpen, setAddSectionOpen] = useState(false);

  // 1-expanded-card-at-a-time accordion state
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [expandedMoreIds, setExpandedMoreIds] = useState<Record<string, boolean>>({});
  const [basicsMoreOpen, setBasicsMoreOpen] = useState(false);

  // Unified Import / Export modal state (works both controlled via prop and triggered locally from Publications)
  const [localModalOpen, setLocalModalOpen] = useState(false);
  const [modalTab, setModalTab] = useState<ModalFormatTab>('json-resume');
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonCopied, setJsonCopied] = useState(false);
  const [bibtexMode, setBibtexMode] = useState<'import' | 'export'>('import');
  const [bibtexInput, setBibtexInput] = useState('');
  const [bibtexCopied, setBibtexCopied] = useState(false);
  const [vfJsonInput, setVfJsonInput] = useState('');
  const [vfJsonError, setVfJsonError] = useState<string | null>(null);
  const [vfJsonCopied, setVfJsonCopied] = useState(false);

  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);
  const bibFileInputRef = useRef<HTMLInputElement | null>(null);
  const vfFileInputRef = useRef<HTMLInputElement | null>(null);
  const addPopoverDesktopRef = useRef<HTMLDivElement | null>(null);
  const addPopoverCompactRef = useRef<HTMLDivElement | null>(null);

  const isModalVisible = Boolean(importExportModalOpen || localModalOpen);

  function closeUnifiedModal() {
    setLocalModalOpen(false);
    setJsonError(null);
    setVfJsonError(null);
    onCloseImportExportModal?.();
  }

  // Close popovers & modal on Esc / outside click
  useEffect(() => {
    if (!addSectionOpen && !isModalVisible) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (addSectionOpen) setAddSectionOpen(false);
        if (isModalVisible) {
          setLocalModalOpen(false);
          setJsonError(null);
          setVfJsonError(null);
          onCloseImportExportModal?.();
        }
      }
    }

    function handleMouseDown(e: MouseEvent) {
      if (!addSectionOpen) return;
      const target = e.target as Node;
      const inDesktop = addPopoverDesktopRef.current?.contains(target) ?? false;
      const inCompact = addPopoverCompactRef.current?.contains(target) ?? false;
      if (!inDesktop && !inCompact) {
        setAddSectionOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [addSectionOpen, isModalVisible, onCloseImportExportModal]);

  // Visible outline sections: Core 5 + any populated or explicitly added Academic/Additional sections
  const visibleSections = useMemo(() => {
    const core = SECTION_META.filter((s) => s.group === 'core');
    const academic = SECTION_META.filter((s) => {
      if (s.group !== 'academic') return false;
      const count = countForSection(profile, s.key) ?? 0;
      return count > 0 || addedSections.includes(s.key);
    });
    const additional = SECTION_META.filter((s) => {
      if (s.group !== 'additional') return false;
      const count = countForSection(profile, s.key) ?? 0;
      return count > 0 || addedSections.includes(s.key);
    });
    return {
      core,
      academic,
      additional,
      all: [...core, ...academic, ...additional],
    };
  }, [profile, addedSections]);

  const unaddedSections = useMemo(() => {
    const visibleKeySet = new Set(visibleSections.all.map((s) => s.key));
    return {
      academic: SECTION_META.filter(
        (s) => s.group === 'academic' && !visibleKeySet.has(s.key)
      ),
      additional: SECTION_META.filter(
        (s) => s.group === 'additional' && !visibleKeySet.has(s.key)
      ),
    };
  }, [visibleSections.all]);

  const parsedBibtexPreview = useMemo(() => {
    if (!bibtexInput.trim()) return [];
    try {
      return parseBibtex(bibtexInput);
    } catch {
      return [];
    }
  }, [bibtexInput]);

  const exportedBibtex = useMemo(
    () => exportPublicationsToBibtex(profile.publications),
    [profile.publications]
  );

  const exportedJsonResumeString = useMemo(
    () => JSON.stringify(exportJsonResume(profile), null, 2),
    [profile]
  );

  const exportedVibeFolioString = useMemo(() => JSON.stringify(profile, null, 2), [profile]);

  function handleSelectSection(key: SectionKey) {
    setActiveTab(key);
    setExpandedItemId(null);
  }

  function handleAddSection(key: SectionKey) {
    setAddedSections((prev) => (prev.includes(key) ? prev : [...prev, key]));
    setActiveTab(key);
    setExpandedItemId(null);
    setAddSectionOpen(false);
  }

  function handleEnableAcademicPreset() {
    setAddedSections((prev) => Array.from(new Set([...prev, ...ACADEMIC_KEYS])));
    setActiveTab('publications');
    setExpandedItemId(null);
    setAddSectionOpen(false);
  }

  function toggleItemExpanded(id: string) {
    setExpandedItemId((prev) => (prev === id ? null : id));
  }

  function toggleMoreFields(id: string) {
    setExpandedMoreIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  // Array mutation helpers
  function updateArrayItem<K extends Exclude<SectionKey, 'basics'>>(
    section: K,
    index: number,
    patch: Partial<CareerProfile[K][number]>
  ) {
    const items = profile[section] as ReadonlyArray<CareerProfile[K][number]>;
    if (index < 0 || index >= items.length) return;
    const list = items.map((item, i) =>
      i === index ? { ...item, ...patch } : item
    ) as CareerProfile[K];
    onChangeProfile({ ...profile, [section]: list });
  }

  function addArrayItem<K extends Exclude<SectionKey, 'basics'>>(
    section: K,
    item: CareerProfile[K][number]
  ) {
    const list = [item, ...profile[section]] as CareerProfile[K];
    onChangeProfile({ ...profile, [section]: list });
    setExpandedItemId(item.id);
  }

  function removeArrayItem<K extends Exclude<SectionKey, 'basics'>>(
    section: K,
    index: number
  ) {
    const targetItem = profile[section][index];
    const list = profile[section].filter((_, i) => i !== index) as CareerProfile[K];
    onChangeProfile({ ...profile, [section]: list });
    if (targetItem && expandedItemId === targetItem.id) {
      setExpandedItemId(null);
    }
  }

  function moveArrayItem<K extends Exclude<SectionKey, 'basics'>>(
    section: K,
    index: number,
    direction: -1 | 1
  ) {
    const target = index + direction;
    const list: unknown[] = [...profile[section]];
    if (index < 0 || index >= list.length || target < 0 || target >= list.length) return;
    const [removed] = list.splice(index, 1);
    if (removed === undefined) return;
    list.splice(target, 0, removed);
    onChangeProfile({ ...profile, [section]: list as CareerProfile[K] });
  }

  const updateBasics = (patch: Partial<CareerProfile['basics']>) =>
    onChangeProfile({ ...profile, basics: { ...profile.basics, ...patch } });

  const updateLocation = (patch: Partial<CareerProfile['basics']['location']>) =>
    updateBasics({ location: { ...profile.basics.location, ...patch } });

  // Unified Import / Export handlers
  const fileSlug = useMemo(() => {
    const name = (profile.basics.name || 'profile')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return name || 'profile';
  }, [profile.basics.name]);

  function handleExportJsonResume() {
    downloadTextFile(
      `${fileSlug}.resume.json`,
      exportedJsonResumeString,
      'application/json;charset=utf-8'
    );
  }

  function handleConfirmJsonImport() {
    setJsonError(null);
    try {
      const parsed = importJsonResume(jsonInput);
      onImportProfile(parsed, 'Imported JSON Resume profile');
      setJsonInput('');
      closeUnifiedModal();
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON Resume content.');
    }
  }

  function handleConfirmVibeFolioImport() {
    setVfJsonError(null);
    try {
      const parsed = importJsonResume(vfJsonInput);
      onImportProfile(parsed, 'Imported VibeFolio JSON profile');
      setVfJsonInput('');
      closeUnifiedModal();
    } catch (err) {
      setVfJsonError(err instanceof Error ? err.message : 'Invalid VibeFolio JSON content.');
    }
  }

  function handleTextFileRead(
    e: React.ChangeEvent<HTMLInputElement>,
    onContent: (text: string) => void
  ) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => onContent(String(reader.result ?? ''));
    reader.readAsText(file);
    e.target.value = '';
  }

  function handleApplyBibtex(mode: 'append' | 'replace') {
    if (parsedBibtexPreview.length === 0) return;
    const nextPubs =
      mode === 'replace'
        ? parsedBibtexPreview
        : [...parsedBibtexPreview, ...profile.publications];
    const nextProfile: CareerProfile = {
      ...profile,
      publications: nextPubs,
    };
    onImportProfile(
      nextProfile,
      `${mode === 'replace' ? 'Replaced' : 'Imported'} ${parsedBibtexPreview.length} BibTeX publication(s)`
    );
    setAddedSections((prev) =>
      prev.includes('publications') ? prev : [...prev, 'publications']
    );
    setActiveTab('publications');
    setBibtexInput('');
    closeUnifiedModal();
  }

  const activeMeta =
    SECTION_META.find((s) => s.key === activeTab) ?? SECTION_META[0]!;
  const localizedHeading = getSectionHeading(locale, activeTab);

  // Count how many optional/private fields in Basics are filled
  const basicsMoreFilledCount = [
    profile.basics.nativeName,
    profile.basics.pronouns,
    profile.basics.url,
    profile.basics.photoUrl,
    profile.basics.location.address,
    profile.basics.location.postalCode,
    profile.basics.location.countryCode,
  ].filter(Boolean).length;

  function renderAddSectionPopover(placement: 'up' | 'down') {
    const hasUnaddedAcademic = unaddedSections.academic.length > 0;
    const hasUnaddedAdditional = unaddedSections.additional.length > 0;
    const allEnabled = !hasUnaddedAcademic && !hasUnaddedAdditional;

    return (
      <div
        role="menu"
        className={`absolute z-40 w-64 rounded-xl border border-stone-200 bg-white p-2 shadow-xl space-y-2 ${
          placement === 'up' ? 'left-0 bottom-full mb-1.5' : 'right-0 top-full mt-1.5'
        }`}
      >
        {allEnabled ? (
          <p className="px-2.5 py-2 text-xs text-stone-600">
            All 18 resume &amp; academic CV sections are already in your outline.
          </p>
        ) : (
          <>
            {hasUnaddedAcademic && (
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={handleEnableAcademicPreset}
                  className="w-full flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-2 text-left text-xs font-medium text-[#3730A3] hover:bg-indigo-100/80 transition"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="h-3.5 w-3.5 shrink-0" />
                    Enable Academic CV Sections
                  </span>
                  <span className="font-code text-[10px] tabular-nums">
                    +{unaddedSections.academic.length}
                  </span>
                </button>
                <div className="px-2 pt-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  Academic CV
                </div>
                <div className="grid grid-cols-1 gap-0.5">
                  {unaddedSections.academic.map((sec) => {
                    const Icon = sec.icon;
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSection(sec.key)}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-stone-800 hover:bg-stone-100"
                      >
                        <Icon className="h-3.5 w-3.5 text-stone-500" />
                        <span>{sec.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {hasUnaddedAdditional && (
              <div className="space-y-1 border-t border-stone-100 pt-1.5">
                <div className="px-2 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                  Additional
                </div>
                <div className="grid grid-cols-1 gap-0.5">
                  {unaddedSections.additional.map((sec) => {
                    const Icon = sec.icon;
                    return (
                      <button
                        key={sec.key}
                        type="button"
                        role="menuitem"
                        onClick={() => handleAddSection(sec.key)}
                        className="flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-stone-800 hover:bg-stone-100"
                      >
                        <Icon className="h-3.5 w-3.5 text-stone-500" />
                        <span>{sec.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col xl:flex-row bg-white text-stone-900">
      {/* Compact Horizontal Section Strip (< 1280px) */}
      <div className="xl:hidden shrink-0 border-b border-stone-200 bg-stone-50/80 px-3 py-2 flex items-center gap-2">
        <nav
          aria-label="Document sections"
          className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar"
        >
          {visibleSections.all.map((sec) => {
            const count = countForSection(profile, sec.key);
            const active = activeTab === sec.key;
            return (
              <button
                key={sec.key}
                type="button"
                aria-current={active ? 'step' : undefined}
                onClick={() => handleSelectSection(sec.key)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-indigo-50 text-[#3730A3] ring-1 ring-indigo-200'
                    : 'text-stone-600 hover:bg-stone-200/60 hover:text-stone-900'
                }`}
              >
                <span>{sec.label}</span>
                {count !== null && (
                  <span className="font-code text-[10px] tabular-nums text-stone-500">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div ref={addPopoverCompactRef} className="relative shrink-0">
          <button
            type="button"
            aria-expanded={addSectionOpen}
            aria-haspopup="menu"
            onClick={() => setAddSectionOpen((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
          {addSectionOpen && renderAddSectionPopover('down')}
        </div>
      </div>

      {/* Desktop Sticky Left Section Outline Rail (>= 1280px) */}
      <aside
        aria-label="Document outline"
        className="hidden xl:flex w-44 shrink-0 flex-col justify-between border-r border-stone-200 bg-stone-50/70 py-4 px-2.5"
      >
        <div className="space-y-4 overflow-y-auto pr-0.5">
          {/* Core 5 Sections */}
          <div className="space-y-0.5">
            {visibleSections.core.map((sec) => {
              const Icon = sec.icon;
              const count = countForSection(profile, sec.key);
              const active = activeTab === sec.key;
              return (
                <button
                  key={sec.key}
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  onClick={() => handleSelectSection(sec.key)}
                  className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
                    active
                      ? 'bg-indigo-50 text-[#3730A3]'
                      : 'text-stone-700 hover:bg-stone-200/60 hover:text-stone-900'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-[#3730A3]' : 'text-stone-500'
                      }`}
                    />
                    <span className="truncate">{sec.label}</span>
                  </span>
                  {count !== null && (
                    <span
                      className={`font-code text-[11px] tabular-nums ${
                        active ? 'text-[#3730A3]' : 'text-stone-500'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Populated / Added Academic Sections */}
          {visibleSections.academic.length > 0 && (
            <div className="space-y-0.5 border-t border-stone-200/80 pt-3">
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Academic
              </div>
              {visibleSections.academic.map((sec) => {
                const Icon = sec.icon;
                const count = countForSection(profile, sec.key);
                const active = activeTab === sec.key;
                return (
                  <button
                    key={sec.key}
                    type="button"
                    aria-current={active ? 'step' : undefined}
                    onClick={() => handleSelectSection(sec.key)}
                    className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-indigo-50 text-[#3730A3]'
                        : 'text-stone-700 hover:bg-stone-200/60 hover:text-stone-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? 'text-[#3730A3]' : 'text-stone-500'
                        }`}
                      />
                      <span className="truncate">{sec.label}</span>
                    </span>
                    {count !== null && (
                      <span
                        className={`font-code text-[11px] tabular-nums ${
                          active ? 'text-[#3730A3]' : 'text-stone-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* Populated / Added Additional Sections */}
          {visibleSections.additional.length > 0 && (
            <div className="space-y-0.5 border-t border-stone-200/80 pt-3">
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                Additional
              </div>
              {visibleSections.additional.map((sec) => {
                const Icon = sec.icon;
                const count = countForSection(profile, sec.key);
                const active = activeTab === sec.key;
                return (
                  <button
                    key={sec.key}
                    type="button"
                    aria-current={active ? 'step' : undefined}
                    onClick={() => handleSelectSection(sec.key)}
                    className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[13px] font-medium transition ${
                      active
                        ? 'bg-indigo-50 text-[#3730A3]'
                        : 'text-stone-700 hover:bg-stone-200/60 hover:text-stone-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`h-3.5 w-3.5 shrink-0 ${
                          active ? 'text-[#3730A3]' : 'text-stone-500'
                        }`}
                      />
                      <span className="truncate">{sec.label}</span>
                    </span>
                    {count !== null && (
                      <span
                        className={`font-code text-[11px] tabular-nums ${
                          active ? 'text-[#3730A3]' : 'text-stone-500'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* + Add Section Trigger */}
        <div ref={addPopoverDesktopRef} className="relative pt-3 border-t border-stone-200 mt-3">
          <button
            type="button"
            aria-expanded={addSectionOpen}
            aria-haspopup="menu"
            onClick={() => setAddSectionOpen((prev) => !prev)}
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Section</span>
          </button>
          {addSectionOpen && renderAddSectionPopover('up')}
        </div>
      </aside>

      {/* Active Section Canvas */}
      <div className="flex-1 min-w-0 overflow-y-auto bg-white">
        <div className="mx-auto max-w-[640px] px-4 sm:px-6 py-6 space-y-5">
          {/* ================= BASICS ================= */}
          {activeTab === 'basics' && (
            <div className="space-y-5">
              <div>
                <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                  {activeMeta.label}
                </h2>
                {locale !== 'en' && (
                  <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                )}
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className={LABEL_CLS}>Full Name</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={profile.basics.name}
                      placeholder="Dr. Linnea Chen"
                      onChange={(e) => updateBasics({ name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Professional Headline</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={profile.basics.label}
                      placeholder="Staff Systems Engineer & AI Researcher"
                      onChange={(e) => updateBasics({ label: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Email</label>
                    <input
                      type="email"
                      className={INPUT_CLS}
                      value={profile.basics.email}
                      placeholder="name@example.edu"
                      onChange={(e) => updateBasics({ email: e.target.value })}
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className={LABEL_CLS + ' mb-0'}>Phone</label>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                        <Lock className="h-2.5 w-2.5" /> Private by default
                      </span>
                    </div>
                    <input
                      type="tel"
                      className={INPUT_CLS}
                      value={profile.basics.phone ?? ''}
                      placeholder="+1 (415) 555-0194"
                      onChange={(e) => updateBasics({ phone: e.target.value || undefined })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>City</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={profile.basics.location.city ?? ''}
                      placeholder="San Francisco"
                      onChange={(e) => updateLocation({ city: e.target.value || undefined })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>State / Region</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={profile.basics.location.region ?? ''}
                      placeholder="CA"
                      onChange={(e) => updateLocation({ region: e.target.value || undefined })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Summary</label>
                    <textarea
                      rows={4}
                      className={INPUT_CLS + ' resize-y leading-relaxed'}
                      value={profile.basics.summary}
                      placeholder="Concise summary of impact, research focus, and leadership…"
                      onChange={(e) => updateBasics({ summary: e.target.value })}
                    />
                  </div>
                </div>

                {/* More & Private Fields Disclosure for Basics */}
                <MoreFieldsSection
                  id="basics-more-fields"
                  expanded={basicsMoreOpen}
                  onToggle={() => setBasicsMoreOpen((v) => !v)}
                  filledCount={basicsMoreFilledCount}
                  hasPrivate
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={LABEL_CLS}>Native / CJK Name</label>
                      <input
                        type="text"
                        className={INPUT_CLS}
                        value={profile.basics.nativeName ?? ''}
                        placeholder="陳思涵 / 田中太郎 / 김철수"
                        onChange={(e) =>
                          updateBasics({ nativeName: e.target.value || undefined })
                        }
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Pronouns</label>
                      <input
                        type="text"
                        className={INPUT_CLS}
                        value={profile.basics.pronouns ?? ''}
                        placeholder="she/her, he/him, they/them"
                        onChange={(e) =>
                          updateBasics({ pronouns: e.target.value || undefined })
                        }
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Website / Portfolio URL</label>
                      <input
                        type="url"
                        className={INPUT_CLS}
                        value={profile.basics.url ?? ''}
                        placeholder="https://example.dev"
                        onChange={(e) => updateBasics({ url: e.target.value || undefined })}
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Photo URL</label>
                      <input
                        type="url"
                        className={INPUT_CLS}
                        value={profile.basics.photoUrl ?? ''}
                        placeholder="https://…"
                        onChange={(e) =>
                          updateBasics({ photoUrl: e.target.value || undefined })
                        }
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between mb-1">
                        <label className={LABEL_CLS + ' mb-0'}>Street Address</label>
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                          <Lock className="h-2.5 w-2.5" /> Private by default
                        </span>
                      </div>
                      <input
                        type="text"
                        className={INPUT_CLS}
                        value={profile.basics.location.address ?? ''}
                        onChange={(e) =>
                          updateLocation({ address: e.target.value || undefined })
                        }
                      />
                    </div>
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className={LABEL_CLS + ' mb-0'}>Postal Code</label>
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                          <Lock className="h-2.5 w-2.5" /> Private
                        </span>
                      </div>
                      <input
                        type="text"
                        className={INPUT_CLS}
                        value={profile.basics.location.postalCode ?? ''}
                        onChange={(e) =>
                          updateLocation({ postalCode: e.target.value || undefined })
                        }
                      />
                    </div>
                    <div>
                      <label className={LABEL_CLS}>Country Code</label>
                      <input
                        type="text"
                        className={INPUT_CLS}
                        value={profile.basics.location.countryCode ?? ''}
                        placeholder="US"
                        onChange={(e) =>
                          updateLocation({ countryCode: e.target.value || undefined })
                        }
                      />
                    </div>
                  </div>
                </MoreFieldsSection>

                {/* Compact Social & Academic Profiles */}
                <div className="border-t border-stone-200 pt-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-600">
                      Profiles &amp; Links ({profile.basics.profiles.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => {
                        const next: SocialLink = {
                          id: generateId('soc'),
                          network: 'GitHub',
                          username: '',
                          url: '',
                        };
                        updateBasics({ profiles: [...profile.basics.profiles, next] });
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#3730A3] hover:text-[#312E81]"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add link
                    </button>
                  </div>

                  {profile.basics.profiles.length === 0 ? (
                    <p className="text-xs text-stone-500">
                      Add GitHub, Google Scholar, LinkedIn, ORCID, or Bluesky links.
                    </p>
                  ) : (
                    <div className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white">
                      {profile.basics.profiles.map((soc, idx) => (
                        <div
                          key={soc.id}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end p-3"
                        >
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLS}>Network</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={soc.network}
                              placeholder="GitHub"
                              onChange={(e) => {
                                const next = [...profile.basics.profiles];
                                next[idx] = { ...soc, network: e.target.value };
                                updateBasics({ profiles: next });
                              }}
                            />
                          </div>
                          <div className="sm:col-span-3">
                            <label className={LABEL_CLS}>Handle</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={soc.username}
                              placeholder="handle"
                              onChange={(e) => {
                                const next = [...profile.basics.profiles];
                                next[idx] = { ...soc, username: e.target.value };
                                updateBasics({ profiles: next });
                              }}
                            />
                          </div>
                          <div className="sm:col-span-5">
                            <label className={LABEL_CLS}>URL</label>
                            <input
                              type="url"
                              className={INPUT_CLS}
                              value={soc.url}
                              placeholder="https://…"
                              onChange={(e) => {
                                const next = [...profile.basics.profiles];
                                next[idx] = { ...soc, url: e.target.value };
                                updateBasics({ profiles: next });
                              }}
                            />
                          </div>
                          <div className="sm:col-span-1 flex justify-end">
                            <button
                              type="button"
                              title="Remove link"
                              aria-label="Remove profile link"
                              onClick={() =>
                                updateBasics({
                                  profiles: profile.basics.profiles.filter((_, i) => i !== idx),
                                })
                              }
                              className="rounded p-1.5 text-stone-500 hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ================= WORK / EXPERIENCE ================= */}
          {activeTab === 'work' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Experience
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('work', {
                      id: generateId('work'),
                      company: '',
                      position: '',
                      startDate: '',
                      endDate: 'Present',
                      highlights: [],
                    } satisfies WorkItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Role
                </button>
              </div>

              {profile.work.length === 0 ? (
                <EmptySectionState
                  message="Add your work history, leadership roles, and measurable impact."
                  actionLabel="Add First Role"
                  onAdd={() =>
                    addArrayItem('work', {
                      id: generateId('work'),
                      company: '',
                      position: '',
                      startDate: '',
                      endDate: 'Present',
                      highlights: [],
                    } satisfies WorkItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.work.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.url, item.compensation].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.position || item.company || 'New Role'}
                        subtitle={item.company}
                        dateRange={formatDateRange(item.startDate, item.endDate)}
                        metaPill={
                          item.compensation ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                              <Lock className="h-2.5 w-2.5" /> Private note
                            </span>
                          ) : item.highlights.length > 0 ? (
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium tabular-nums text-stone-600">
                              {item.highlights.length}{' '}
                              {item.highlights.length === 1 ? 'bullet' : 'bullets'}
                            </span>
                          ) : null
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.work.length}
                        onMoveUp={() => moveArrayItem('work', idx, -1)}
                        onMoveDown={() => moveArrayItem('work', idx, 1)}
                        onDelete={() => removeArrayItem('work', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={LABEL_CLS}>Position / Role</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.position}
                              onChange={(e) =>
                                updateArrayItem('work', idx, { position: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Company / Organization</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.company}
                              onChange={(e) =>
                                updateArrayItem('work', idx, { company: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Location</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.location ?? ''}
                              onChange={(e) =>
                                updateArrayItem('work', idx, {
                                  location: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={LABEL_CLS}>Start</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                placeholder="YYYY-MM"
                                value={item.startDate}
                                onChange={(e) =>
                                  updateArrayItem('work', idx, { startDate: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>End</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                placeholder="Present"
                                value={item.endDate ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('work', idx, {
                                    endDate: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Role Summary</label>
                            <textarea
                              rows={2}
                              className={INPUT_CLS + ' resize-y'}
                              value={item.summary ?? ''}
                              onChange={(e) =>
                                updateArrayItem('work', idx, {
                                  summary: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                        </div>

                        <BulletListEditor
                          label="Key Highlights"
                          items={item.highlights}
                          onChange={(highlights) => updateArrayItem('work', idx, { highlights })}
                        />

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          filledCount={moreCount}
                          hasPrivate
                        >
                          <div className="grid grid-cols-1 gap-3">
                            <div>
                              <label className={LABEL_CLS}>Company URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                placeholder="https://…"
                                onChange={(e) =>
                                  updateArrayItem('work', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className={LABEL_CLS + ' mb-0'}>
                                  Compensation Notes
                                </label>
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                                  <Lock className="h-2.5 w-2.5" /> Private by default
                                </span>
                              </div>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                placeholder="Kept private — redacted from shares & AI"
                                value={item.compensation ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('work', idx, {
                                    compensation: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= EDUCATION ================= */}
          {activeTab === 'education' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Education
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('education', {
                      id: generateId('edu'),
                      institution: '',
                      area: '',
                      studyType: '',
                      startDate: '',
                      endDate: '',
                      courses: [],
                      honors: [],
                    } satisfies EducationItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Education
                </button>
              </div>

              {profile.education.length === 0 ? (
                <EmptySectionState
                  message="Add degrees, academic institutions, thesis details, and honors."
                  actionLabel="Add Education"
                  onAdd={() =>
                    addArrayItem('education', {
                      id: generateId('edu'),
                      institution: '',
                      area: '',
                      studyType: '',
                      startDate: '',
                      endDate: '',
                      courses: [],
                      honors: [],
                    } satisfies EducationItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.education.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [
                      item.score,
                      item.thesis,
                      item.advisor,
                      item.honors?.length ? 'h' : '',
                      item.courses?.length ? 'c' : '',
                    ].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.institution || 'New Institution'}
                        subtitle={[item.studyType, item.area].filter(Boolean).join(' · ')}
                        dateRange={formatDateRange(item.startDate, item.endDate)}
                        metaPill={
                          item.score ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-700">
                              <Lock className="h-2.5 w-2.5 text-amber-700" /> GPA {item.score}
                            </span>
                          ) : null
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.education.length}
                        onMoveUp={() => moveArrayItem('education', idx, -1)}
                        onMoveDown={() => moveArrayItem('education', idx, 1)}
                        onDelete={() => removeArrayItem('education', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Institution</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.institution}
                              onChange={(e) =>
                                updateArrayItem('education', idx, { institution: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Degree / Study Type</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              placeholder="Ph.D. / M.S. / B.Sc."
                              value={item.studyType}
                              onChange={(e) =>
                                updateArrayItem('education', idx, { studyType: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Field of Study</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              placeholder="Computer Science"
                              value={item.area}
                              onChange={(e) =>
                                updateArrayItem('education', idx, { area: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Location</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.location ?? ''}
                              onChange={(e) =>
                                updateArrayItem('education', idx, {
                                  location: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={LABEL_CLS}>Start</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.startDate}
                                onChange={(e) =>
                                  updateArrayItem('education', idx, { startDate: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>End</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.endDate ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('education', idx, {
                                    endDate: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="GPA, thesis, advisor & coursework"
                          filledCount={moreCount}
                          hasPrivate
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <div className="flex items-center justify-between mb-1">
                                <label className={LABEL_CLS + ' mb-0'}>GPA / Score</label>
                                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-800">
                                  <Lock className="h-2.5 w-2.5" /> Sensitive
                                </span>
                              </div>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                placeholder="3.98 / 4.00"
                                value={item.score ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('education', idx, {
                                    score: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Advisor</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.advisor ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('education', idx, {
                                    advisor: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={LABEL_CLS}>Thesis / Dissertation Title</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.thesis ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('education', idx, {
                                    thesis: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <CommaListInput
                                label="Honors & Fellowships"
                                values={item.honors ?? []}
                                placeholder="NSF Fellowship, Summa Cum Laude"
                                onChange={(honors) => updateArrayItem('education', idx, { honors })}
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <CommaListInput
                                label="Relevant Courses"
                                values={item.courses ?? []}
                                placeholder="Distributed Systems, Compilers, Operating Systems"
                                onChange={(courses) =>
                                  updateArrayItem('education', idx, { courses })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= PROJECTS ================= */}
          {activeTab === 'projects' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Projects
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('projects', {
                      id: generateId('proj'),
                      name: '',
                      description: '',
                      highlights: [],
                      keywords: [],
                    } satisfies ProjectItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Project
                </button>
              </div>

              {profile.projects.length === 0 ? (
                <EmptySectionState
                  message="Showcase open-source tools, research software, or key engineering projects."
                  actionLabel="Add Project"
                  onAdd={() =>
                    addArrayItem('projects', {
                      id: generateId('proj'),
                      name: '',
                      description: '',
                      highlights: [],
                      keywords: [],
                    } satisfies ProjectItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.projects.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [
                      item.url,
                      item.type,
                      item.keywords.length ? 'k' : '',
                      item.roles?.length ? 'r' : '',
                    ].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.name || 'New Project'}
                        subtitle={item.entity || item.type}
                        dateRange={formatDateRange(item.startDate, item.endDate)}
                        metaPill={
                          item.keywords.length > 0 ? (
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium tabular-nums text-stone-600">
                              {item.keywords.length} tags
                            </span>
                          ) : null
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.projects.length}
                        onMoveUp={() => moveArrayItem('projects', idx, -1)}
                        onMoveDown={() => moveArrayItem('projects', idx, 1)}
                        onDelete={() => removeArrayItem('projects', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={LABEL_CLS}>Project Name</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.name}
                              onChange={(e) =>
                                updateArrayItem('projects', idx, { name: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Entity / Organization</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.entity ?? ''}
                              onChange={(e) =>
                                updateArrayItem('projects', idx, {
                                  entity: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Start Date</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.startDate ?? ''}
                              onChange={(e) =>
                                updateArrayItem('projects', idx, {
                                  startDate: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>End Date</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.endDate ?? ''}
                              onChange={(e) =>
                                updateArrayItem('projects', idx, {
                                  endDate: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Description</label>
                            <textarea
                              rows={2}
                              className={INPUT_CLS + ' resize-y'}
                              value={item.description}
                              onChange={(e) =>
                                updateArrayItem('projects', idx, { description: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        <BulletListEditor
                          label="Highlights"
                          items={item.highlights}
                          onChange={(highlights) =>
                            updateArrayItem('projects', idx, { highlights })
                          }
                        />

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="URL, tags & roles"
                          filledCount={moreCount}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className={LABEL_CLS}>Project URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('projects', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Type</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                placeholder="Open Source, Research Tool"
                                value={item.type ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('projects', idx, {
                                    type: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <CommaListInput
                              label="Keywords / Tech Stack"
                              values={item.keywords}
                              onChange={(keywords) =>
                                updateArrayItem('projects', idx, { keywords })
                              }
                            />
                            <CommaListInput
                              label="Roles"
                              values={item.roles ?? []}
                              placeholder="Creator, Maintainer"
                              onChange={(roles) =>
                                updateArrayItem('projects', idx, {
                                  roles: roles.length ? roles : undefined,
                                })
                              }
                            />
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= SKILLS ================= */}
          {activeTab === 'skills' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Skills
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('skills', {
                      id: generateId('skill'),
                      name: '',
                      level: '',
                      keywords: [],
                    } satisfies SkillGroup)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Skill Group
                </button>
              </div>

              {profile.skills.length === 0 ? (
                <EmptySectionState
                  message="Organize technical skills, programming languages, or research methods into groups."
                  actionLabel="Add Skill Group"
                  onAdd={() =>
                    addArrayItem('skills', {
                      id: generateId('skill'),
                      name: '',
                      level: '',
                      keywords: [],
                    } satisfies SkillGroup)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.skills.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.name || 'Skill Group'}
                      subtitle={item.keywords.slice(0, 5).join(', ')}
                      metaPill={
                        item.keywords.length > 0 ? (
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium tabular-nums text-stone-600">
                            {item.keywords.length}
                          </span>
                        ) : null
                      }
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.skills.length}
                      onMoveUp={() => moveArrayItem('skills', idx, -1)}
                      onMoveDown={() => moveArrayItem('skills', idx, 1)}
                      onDelete={() => removeArrayItem('skills', idx)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={LABEL_CLS}>Category Name</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            placeholder="Systems & Compilers"
                            value={item.name}
                            onChange={(e) =>
                              updateArrayItem('skills', idx, { name: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Proficiency Level (Optional)</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            placeholder="Expert / Advanced"
                            value={item.level ?? ''}
                            onChange={(e) =>
                              updateArrayItem('skills', idx, {
                                level: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <CommaListInput
                            label="Skills / Keywords"
                            values={item.keywords}
                            placeholder="Rust, TypeScript, Go, WebAssembly"
                            onChange={(keywords) =>
                              updateArrayItem('skills', idx, { keywords })
                            }
                          />
                        </div>
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= PUBLICATIONS ================= */}
          {activeTab === 'publications' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Publications
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setModalTab('bibtex');
                      setBibtexMode('import');
                      setLocalModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-medium text-[#3730A3] hover:bg-indigo-100 transition"
                  >
                    <FileCode2 className="h-3.5 w-3.5" /> BibTeX
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      addArrayItem('publications', {
                        id: generateId('pub'),
                        title: '',
                        authors: [],
                        venue: '',
                        date: '',
                        type: 'conference',
                      } satisfies PublicationItem)
                    }
                    className={ADD_BTN_CLS}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Paper
                  </button>
                </div>
              </div>

              {profile.publications.length === 0 ? (
                <EmptySectionState
                  message="Add papers manually or import your bibliography directly from BibTeX."
                  actionLabel="Add Publication"
                  onAdd={() =>
                    addArrayItem('publications', {
                      id: generateId('pub'),
                      title: '',
                      authors: [],
                      venue: '',
                      date: '',
                      type: 'conference',
                    } satisfies PublicationItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.publications.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [
                      item.doi,
                      item.url,
                      item.equalContribution ? 'eq' : '',
                      item.summary,
                      item.bibtex,
                    ].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.title || 'New Publication'}
                        subtitle={item.venue}
                        dateRange={item.date}
                        metaPill={
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-stone-600">
                            {item.type}
                          </span>
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.publications.length}
                        onMoveUp={() => moveArrayItem('publications', idx, -1)}
                        onMoveDown={() => moveArrayItem('publications', idx, 1)}
                        onDelete={() => removeArrayItem('publications', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Title</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.title}
                              onChange={(e) =>
                                updateArrayItem('publications', idx, { title: e.target.value })
                              }
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <CommaListInput
                              label="Authors"
                              values={item.authors}
                              placeholder="Linnea Chen, Elena Rostova"
                              onChange={(authors) =>
                                updateArrayItem('publications', idx, { authors })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Venue / Journal / Conference</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.venue}
                              onChange={(e) =>
                                updateArrayItem('publications', idx, { venue: e.target.value })
                              }
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={LABEL_CLS}>Date / Year</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.date}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, { date: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Type</label>
                              <select
                                className={INPUT_CLS}
                                value={item.type}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, {
                                    type: e.target.value as PublicationItem['type'],
                                  })
                                }
                              >
                                <option value="conference">Conference</option>
                                <option value="journal">Journal</option>
                                <option value="preprint">Preprint</option>
                                <option value="workshop">Workshop</option>
                                <option value="book">Book</option>
                              </select>
                            </div>
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="DOI, award note & raw BibTeX"
                          filledCount={moreCount}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className={LABEL_CLS}>DOI</label>
                              <input
                                type="text"
                                className={INPUT_CLS + ' font-code text-xs'}
                                placeholder="10.1145/…"
                                value={item.doi ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, {
                                    doi: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2 flex items-center gap-2">
                              <input
                                id={`eq-${item.id}`}
                                type="checkbox"
                                checked={Boolean(item.equalContribution)}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, {
                                    equalContribution: e.target.checked,
                                  })
                                }
                                className="rounded border-stone-300 text-[#3730A3] focus:ring-[#3730A3]"
                              />
                              <label htmlFor={`eq-${item.id}`} className="text-xs text-stone-700">
                                Mark as equal contribution (*)
                              </label>
                            </div>
                            <div className="sm:col-span-2">
                              <label className={LABEL_CLS}>Summary / Award Note</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                placeholder="Best Paper Award, Oral Presentation, etc."
                                value={item.summary ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, {
                                    summary: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={LABEL_CLS}>Raw BibTeX</label>
                              <textarea
                                rows={3}
                                className={INPUT_CLS + ' font-code text-xs'}
                                placeholder="@inproceedings{...}"
                                value={item.bibtex ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('publications', idx, {
                                    bibtex: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= GRANTS ================= */}
          {activeTab === 'grants' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Grants &amp; Funding
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('grants', {
                      id: generateId('grant'),
                      title: '',
                      funder: '',
                      role: 'PI',
                      startDate: '',
                    } satisfies GrantItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Grant
                </button>
              </div>

              {profile.grants.length === 0 ? (
                <EmptySectionState
                  message="Track research grants, fellowships, and funding awards."
                  actionLabel="Add Grant"
                  onAdd={() =>
                    addArrayItem('grants', {
                      id: generateId('grant'),
                      title: '',
                      funder: '',
                      role: 'PI',
                      startDate: '',
                    } satisfies GrantItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.grants.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.grantNumber, item.summary].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.title || 'New Grant'}
                        subtitle={[item.funder, item.role].filter(Boolean).join(' · ')}
                        dateRange={formatDateRange(item.startDate, item.endDate)}
                        metaPill={
                          item.amount ? (
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-700">
                              {item.amount}
                            </span>
                          ) : null
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.grants.length}
                        onMoveUp={() => moveArrayItem('grants', idx, -1)}
                        onMoveDown={() => moveArrayItem('grants', idx, 1)}
                        onDelete={() => removeArrayItem('grants', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Grant Title</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.title}
                              onChange={(e) =>
                                updateArrayItem('grants', idx, { title: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Funder / Agency</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.funder}
                              onChange={(e) =>
                                updateArrayItem('grants', idx, { funder: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Role (PI / Co-PI)</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.role}
                              onChange={(e) =>
                                updateArrayItem('grants', idx, { role: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Amount</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              placeholder="$480,000"
                              value={item.amount ?? ''}
                              onChange={(e) =>
                                updateArrayItem('grants', idx, {
                                  amount: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={LABEL_CLS}>Start</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.startDate}
                                onChange={(e) =>
                                  updateArrayItem('grants', idx, { startDate: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>End</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.endDate ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('grants', idx, {
                                    endDate: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="Grant number & summary"
                          filledCount={moreCount}
                        >
                          <div className="space-y-3">
                            <div>
                              <label className={LABEL_CLS}>Grant Number</label>
                              <input
                                type="text"
                                className={INPUT_CLS + ' font-code text-xs'}
                                value={item.grantNumber ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('grants', idx, {
                                    grantNumber: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Summary</label>
                              <textarea
                                rows={2}
                                className={INPUT_CLS}
                                value={item.summary ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('grants', idx, {
                                    summary: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TEACHING ================= */}
          {activeTab === 'teaching' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Teaching
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('teaching', {
                      id: generateId('teach'),
                      course: '',
                      institution: '',
                      role: 'Instructor',
                      term: '',
                    } satisfies TeachingItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Course
                </button>
              </div>

              {profile.teaching.length === 0 ? (
                <EmptySectionState
                  message="List courses taught, guest lectures, and instructional roles."
                  actionLabel="Add Course"
                  onAdd={() =>
                    addArrayItem('teaching', {
                      id: generateId('teach'),
                      course: '',
                      institution: '',
                      role: 'Instructor',
                      term: '',
                    } satisfies TeachingItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.teaching.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.url, item.summary].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.course || 'New Course'}
                        subtitle={item.institution}
                        dateRange={item.term}
                        metaPill={
                          item.role ? (
                            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                              {item.role}
                            </span>
                          ) : null
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.teaching.length}
                        onMoveUp={() => moveArrayItem('teaching', idx, -1)}
                        onMoveDown={() => moveArrayItem('teaching', idx, 1)}
                        onDelete={() => removeArrayItem('teaching', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Course Title &amp; Number</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.course}
                              onChange={(e) =>
                                updateArrayItem('teaching', idx, { course: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Institution</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.institution}
                              onChange={(e) =>
                                updateArrayItem('teaching', idx, { institution: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Role</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.role}
                              onChange={(e) =>
                                updateArrayItem('teaching', idx, { role: e.target.value })
                              }
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Term / Semester</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              placeholder="Fall 2025"
                              value={item.term}
                              onChange={(e) =>
                                updateArrayItem('teaching', idx, { term: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="Course URL & evaluation"
                          filledCount={moreCount}
                        >
                          <div className="space-y-3">
                            <div>
                              <label className={LABEL_CLS}>Course URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('teaching', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Summary / Evaluation</label>
                              <textarea
                                rows={2}
                                className={INPUT_CLS}
                                value={item.summary ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('teaching', idx, {
                                    summary: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= TALKS ================= */}
          {activeTab === 'talks' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Invited Talks &amp; Keynotes
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('talks', {
                      id: generateId('talk'),
                      title: '',
                      event: '',
                      date: '',
                      type: 'invited',
                    } satisfies TalkItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Talk
                </button>
              </div>

              {profile.talks.length === 0 ? (
                <EmptySectionState
                  message="Record keynotes, invited talks, university seminars, and panels."
                  actionLabel="Add Talk"
                  onAdd={() =>
                    addArrayItem('talks', {
                      id: generateId('talk'),
                      title: '',
                      event: '',
                      date: '',
                      type: 'invited',
                    } satisfies TalkItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.talks.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.location, item.url].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.title || 'New Talk'}
                        subtitle={item.event}
                        dateRange={item.date}
                        metaPill={
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase text-stone-600">
                            {item.type}
                          </span>
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.talks.length}
                        onMoveUp={() => moveArrayItem('talks', idx, -1)}
                        onMoveDown={() => moveArrayItem('talks', idx, 1)}
                        onDelete={() => removeArrayItem('talks', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Talk Title</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.title}
                              onChange={(e) =>
                                updateArrayItem('talks', idx, { title: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Event / Symposium</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.event}
                              onChange={(e) =>
                                updateArrayItem('talks', idx, { event: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Type</label>
                            <select
                              className={INPUT_CLS}
                              value={item.type}
                              onChange={(e) =>
                                updateArrayItem('talks', idx, {
                                  type: e.target.value as TalkItem['type'],
                                })
                              }
                            >
                              <option value="keynote">Keynote</option>
                              <option value="invited">Invited Talk</option>
                              <option value="seminar">Seminar</option>
                              <option value="panel">Panel</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Date</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.date}
                              onChange={(e) =>
                                updateArrayItem('talks', idx, { date: e.target.value })
                              }
                            />
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="Location & slides URL"
                          filledCount={moreCount}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className={LABEL_CLS}>Location</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.location ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('talks', idx, {
                                    location: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Slides / Video URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('talks', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= PATENTS ================= */}
          {activeTab === 'patents' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Patents
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('patents', {
                      id: generateId('pat'),
                      title: '',
                      patentNumber: '',
                      inventors: [],
                      status: 'granted',
                    } satisfies PatentItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Patent
                </button>
              </div>

              {profile.patents.length === 0 ? (
                <EmptySectionState
                  message="Document granted, published, or pending patents."
                  actionLabel="Add Patent"
                  onAdd={() =>
                    addArrayItem('patents', {
                      id: generateId('pat'),
                      title: '',
                      patentNumber: '',
                      inventors: [],
                      status: 'granted',
                    } satisfies PatentItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.patents.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.filingDate, item.issueDate, item.url].filter(
                      Boolean
                    ).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.title || 'New Patent'}
                        subtitle={item.patentNumber}
                        dateRange={item.issueDate || item.filingDate}
                        metaPill={
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase text-stone-600">
                            {item.status}
                          </span>
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.patents.length}
                        onMoveUp={() => moveArrayItem('patents', idx, -1)}
                        onMoveDown={() => moveArrayItem('patents', idx, 1)}
                        onDelete={() => removeArrayItem('patents', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="sm:col-span-2">
                            <label className={LABEL_CLS}>Patent Title</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.title}
                              onChange={(e) =>
                                updateArrayItem('patents', idx, { title: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Patent Number</label>
                            <input
                              type="text"
                              className={INPUT_CLS + ' font-code text-xs'}
                              value={item.patentNumber}
                              onChange={(e) =>
                                updateArrayItem('patents', idx, { patentNumber: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Status</label>
                            <select
                              className={INPUT_CLS}
                              value={item.status}
                              onChange={(e) =>
                                updateArrayItem('patents', idx, {
                                  status: e.target.value as PatentItem['status'],
                                })
                              }
                            >
                              <option value="granted">Granted</option>
                              <option value="published">Published</option>
                              <option value="pending">Pending</option>
                            </select>
                          </div>
                          <div className="sm:col-span-2">
                            <CommaListInput
                              label="Inventors"
                              values={item.inventors}
                              onChange={(inventors) =>
                                updateArrayItem('patents', idx, { inventors })
                              }
                            />
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="Filing dates & patent URL"
                          filledCount={moreCount}
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className={LABEL_CLS}>Filing Date</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.filingDate ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('patents', idx, {
                                    filingDate: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Issue Date</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.issueDate ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('patents', idx, {
                                    issueDate: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className={LABEL_CLS}>Patent URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('patents', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= ADVISING ================= */}
          {activeTab === 'advising' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Mentoring &amp; Advising
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('advising', {
                      id: generateId('adv'),
                      studentName: '',
                      level: 'PhD',
                      institution: '',
                      startDate: '',
                    } satisfies AdvisingItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Advisee
                </button>
              </div>

              {profile.advising.length === 0 ? (
                <EmptySectionState
                  message="Track postdocs, PhD, MS, and undergraduate students mentored."
                  actionLabel="Add Advisee"
                  onAdd={() =>
                    addArrayItem('advising', {
                      id: generateId('adv'),
                      studentName: '',
                      level: 'PhD',
                      institution: '',
                      startDate: '',
                    } satisfies AdvisingItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.advising.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.currentPlacement, item.thesisTitle].filter(
                      Boolean
                    ).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.studentName || 'New Advisee'}
                        subtitle={item.institution}
                        dateRange={formatDateRange(item.startDate, item.endDate)}
                        metaPill={
                          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-700">
                            {item.level}
                          </span>
                        }
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.advising.length}
                        onMoveUp={() => moveArrayItem('advising', idx, -1)}
                        onMoveDown={() => moveArrayItem('advising', idx, 1)}
                        onDelete={() => removeArrayItem('advising', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={LABEL_CLS}>Student / Mentee Name</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.studentName}
                              onChange={(e) =>
                                updateArrayItem('advising', idx, { studentName: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Level</label>
                            <select
                              className={INPUT_CLS}
                              value={item.level}
                              onChange={(e) =>
                                updateArrayItem('advising', idx, {
                                  level: e.target.value as AdvisingItem['level'],
                                })
                              }
                            >
                              <option value="Postdoc">Postdoc</option>
                              <option value="PhD">PhD</option>
                              <option value="MS">MS</option>
                              <option value="BS">BS</option>
                            </select>
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Institution</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.institution}
                              onChange={(e) =>
                                updateArrayItem('advising', idx, { institution: e.target.value })
                              }
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label className={LABEL_CLS}>Start</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.startDate}
                                onChange={(e) =>
                                  updateArrayItem('advising', idx, { startDate: e.target.value })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>End</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.endDate ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('advising', idx, {
                                    endDate: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </div>

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="Placement & thesis topic"
                          filledCount={moreCount}
                        >
                          <div className="space-y-3">
                            <div>
                              <label className={LABEL_CLS}>Current Placement</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.currentPlacement ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('advising', idx, {
                                    currentPlacement: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Thesis / Research Topic</label>
                              <input
                                type="text"
                                className={INPUT_CLS}
                                value={item.thesisTitle ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('advising', idx, {
                                    thesisTitle: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= SERVICE ================= */}
          {activeTab === 'service' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Academic Service
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('service', {
                      id: generateId('srv'),
                      role: '',
                      organization: '',
                      startDate: '',
                      type: 'pc',
                    } satisfies ServiceItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Service
                </button>
              </div>

              {profile.service.length === 0 ? (
                <EmptySectionState
                  message="Add program committees, reviewing, editorial boards, or organizing roles."
                  actionLabel="Add Service"
                  onAdd={() =>
                    addArrayItem('service', {
                      id: generateId('srv'),
                      role: '',
                      organization: '',
                      startDate: '',
                      type: 'pc',
                    } satisfies ServiceItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.service.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.role || 'Service Role'}
                      subtitle={item.organization}
                      dateRange={formatDateRange(item.startDate, item.endDate)}
                      metaPill={
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase text-stone-600">
                          {item.type}
                        </span>
                      }
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.service.length}
                      onMoveUp={() => moveArrayItem('service', idx, -1)}
                      onMoveDown={() => moveArrayItem('service', idx, 1)}
                      onDelete={() => removeArrayItem('service', idx)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={LABEL_CLS}>Role</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            placeholder="Program Committee Member"
                            value={item.role}
                            onChange={(e) =>
                              updateArrayItem('service', idx, { role: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Organization / Conference</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.organization}
                            onChange={(e) =>
                              updateArrayItem('service', idx, { organization: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Service Type</label>
                          <select
                            className={INPUT_CLS}
                            value={item.type}
                            onChange={(e) =>
                              updateArrayItem('service', idx, {
                                type: e.target.value as ServiceItem['type'],
                              })
                            }
                          >
                            <option value="pc">Program Committee</option>
                            <option value="reviewer">Reviewer</option>
                            <option value="editor">Editor</option>
                            <option value="organizer">Organizer</option>
                            <option value="committee">Committee</option>
                          </select>
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Venue / Track</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.venue ?? ''}
                            onChange={(e) =>
                              updateArrayItem('service', idx, {
                                venue: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Start Date</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.startDate}
                            onChange={(e) =>
                              updateArrayItem('service', idx, { startDate: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>End Date</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.endDate ?? ''}
                            onChange={(e) =>
                              updateArrayItem('service', idx, {
                                endDate: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= AWARDS ================= */}
          {activeTab === 'awards' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Honors &amp; Awards
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('awards', {
                      id: generateId('award'),
                      title: '',
                      date: '',
                      awarder: '',
                    } satisfies AwardItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Award
                </button>
              </div>

              {profile.awards.length === 0 ? (
                <EmptySectionState
                  message="Highlight honors, best paper awards, scholarships, and fellowships."
                  actionLabel="Add Award"
                  onAdd={() =>
                    addArrayItem('awards', {
                      id: generateId('award'),
                      title: '',
                      date: '',
                      awarder: '',
                    } satisfies AwardItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.awards.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.title || 'New Award'}
                      subtitle={item.awarder}
                      dateRange={item.date}
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.awards.length}
                      onMoveUp={() => moveArrayItem('awards', idx, -1)}
                      onMoveDown={() => moveArrayItem('awards', idx, 1)}
                      onDelete={() => removeArrayItem('awards', idx)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <label className={LABEL_CLS}>Award Title</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.title}
                            onChange={(e) =>
                              updateArrayItem('awards', idx, { title: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Awarder</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.awarder}
                            onChange={(e) =>
                              updateArrayItem('awards', idx, { awarder: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Date</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.date}
                            onChange={(e) =>
                              updateArrayItem('awards', idx, { date: e.target.value })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={LABEL_CLS}>Summary</label>
                          <textarea
                            rows={2}
                            className={INPUT_CLS}
                            value={item.summary ?? ''}
                            onChange={(e) =>
                              updateArrayItem('awards', idx, {
                                summary: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= CERTIFICATES ================= */}
          {activeTab === 'certificates' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Certificates
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('certificates', {
                      id: generateId('cert'),
                      name: '',
                      date: '',
                      issuer: '',
                    } satisfies CertificateItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Certificate
                </button>
              </div>

              {profile.certificates.length === 0 ? (
                <EmptySectionState
                  message="Add professional certifications, licenses, or verified credentials."
                  actionLabel="Add Certificate"
                  onAdd={() =>
                    addArrayItem('certificates', {
                      id: generateId('cert'),
                      name: '',
                      date: '',
                      issuer: '',
                    } satisfies CertificateItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.certificates.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.name || 'New Certificate'}
                      subtitle={item.issuer}
                      dateRange={item.date}
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.certificates.length}
                      onMoveUp={() => moveArrayItem('certificates', idx, -1)}
                      onMoveDown={() => moveArrayItem('certificates', idx, 1)}
                      onDelete={() => removeArrayItem('certificates', idx)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="sm:col-span-2">
                          <label className={LABEL_CLS}>Certificate Name</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.name}
                            onChange={(e) =>
                              updateArrayItem('certificates', idx, { name: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Issuer</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.issuer}
                            onChange={(e) =>
                              updateArrayItem('certificates', idx, { issuer: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Date</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.date}
                            onChange={(e) =>
                              updateArrayItem('certificates', idx, { date: e.target.value })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={LABEL_CLS}>Credential URL</label>
                          <input
                            type="url"
                            className={INPUT_CLS}
                            value={item.url ?? ''}
                            onChange={(e) =>
                              updateArrayItem('certificates', idx, {
                                url: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= VOLUNTEER ================= */}
          {activeTab === 'volunteer' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Volunteer &amp; Leadership
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('volunteer', {
                      id: generateId('vol'),
                      organization: '',
                      position: '',
                      startDate: '',
                      highlights: [],
                    } satisfies VolunteerItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Volunteer Role
                </button>
              </div>

              {profile.volunteer.length === 0 ? (
                <EmptySectionState
                  message="Include community leadership, non-profit work, and volunteer roles."
                  actionLabel="Add Volunteer Role"
                  onAdd={() =>
                    addArrayItem('volunteer', {
                      id: generateId('vol'),
                      organization: '',
                      position: '',
                      startDate: '',
                      highlights: [],
                    } satisfies VolunteerItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.volunteer.map((item, idx) => {
                    const expanded = expandedItemId === item.id;
                    const moreOpen = Boolean(expandedMoreIds[item.id]);
                    const moreCount = [item.url, item.summary].filter(Boolean).length;
                    return (
                      <AccordionItemCard
                        key={item.id}
                        id={item.id}
                        title={item.position || item.organization || 'Volunteer Role'}
                        subtitle={item.organization}
                        dateRange={formatDateRange(item.startDate, item.endDate)}
                        expanded={expanded}
                        onToggle={() => toggleItemExpanded(item.id)}
                        index={idx}
                        total={profile.volunteer.length}
                        onMoveUp={() => moveArrayItem('volunteer', idx, -1)}
                        onMoveDown={() => moveArrayItem('volunteer', idx, 1)}
                        onDelete={() => removeArrayItem('volunteer', idx)}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className={LABEL_CLS}>Organization</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.organization}
                              onChange={(e) =>
                                updateArrayItem('volunteer', idx, {
                                  organization: e.target.value,
                                })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Position</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.position}
                              onChange={(e) =>
                                updateArrayItem('volunteer', idx, { position: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>Start Date</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.startDate}
                              onChange={(e) =>
                                updateArrayItem('volunteer', idx, { startDate: e.target.value })
                              }
                            />
                          </div>
                          <div>
                            <label className={LABEL_CLS}>End Date</label>
                            <input
                              type="text"
                              className={INPUT_CLS}
                              value={item.endDate ?? ''}
                              onChange={(e) =>
                                updateArrayItem('volunteer', idx, {
                                  endDate: e.target.value || undefined,
                                })
                              }
                            />
                          </div>
                        </div>

                        <BulletListEditor
                          label="Highlights"
                          items={item.highlights}
                          onChange={(highlights) =>
                            updateArrayItem('volunteer', idx, { highlights })
                          }
                        />

                        <MoreFieldsSection
                          id={`more-${item.id}`}
                          expanded={moreOpen}
                          onToggle={() => toggleMoreFields(item.id)}
                          label="URL & summary"
                          filledCount={moreCount}
                        >
                          <div className="space-y-3">
                            <div>
                              <label className={LABEL_CLS}>Organization URL</label>
                              <input
                                type="url"
                                className={INPUT_CLS}
                                value={item.url ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('volunteer', idx, {
                                    url: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                            <div>
                              <label className={LABEL_CLS}>Summary</label>
                              <textarea
                                rows={2}
                                className={INPUT_CLS}
                                value={item.summary ?? ''}
                                onChange={(e) =>
                                  updateArrayItem('volunteer', idx, {
                                    summary: e.target.value || undefined,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </MoreFieldsSection>
                      </AccordionItemCard>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= LANGUAGES ================= */}
          {activeTab === 'languages' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Languages
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('languages', {
                      id: generateId('lang'),
                      language: '',
                      fluency: '',
                    } satisfies LanguageItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Language
                </button>
              </div>

              {profile.languages.length === 0 ? (
                <EmptySectionState
                  message="List spoken and written languages along with fluency."
                  actionLabel="Add Language"
                  onAdd={() =>
                    addArrayItem('languages', {
                      id: generateId('lang'),
                      language: '',
                      fluency: '',
                    } satisfies LanguageItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.languages.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.language || 'New Language'}
                      subtitle={item.fluency}
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.languages.length}
                      onMoveUp={() => moveArrayItem('languages', idx, -1)}
                      onMoveDown={() => moveArrayItem('languages', idx, 1)}
                      onDelete={() => removeArrayItem('languages', idx)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={LABEL_CLS}>Language</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            placeholder="English, Mandarin, Japanese"
                            value={item.language}
                            onChange={(e) =>
                              updateArrayItem('languages', idx, { language: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Fluency</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            placeholder="Native / Bilingual / Professional"
                            value={item.fluency}
                            onChange={(e) =>
                              updateArrayItem('languages', idx, { fluency: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= INTERESTS ================= */}
          {activeTab === 'interests' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                    Interests
                  </h2>
                  {locale !== 'en' && (
                    <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('interests', {
                      id: generateId('int'),
                      name: '',
                      keywords: [],
                    } satisfies InterestItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Interest
                </button>
              </div>

              {profile.interests.length === 0 ? (
                <EmptySectionState
                  message="Share research themes or personal interests."
                  actionLabel="Add Interest"
                  onAdd={() =>
                    addArrayItem('interests', {
                      id: generateId('int'),
                      name: '',
                      keywords: [],
                    } satisfies InterestItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.interests.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.name || 'New Interest'}
                      subtitle={item.keywords.slice(0, 4).join(', ')}
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.interests.length}
                      onMoveUp={() => moveArrayItem('interests', idx, -1)}
                      onMoveDown={() => moveArrayItem('interests', idx, 1)}
                      onDelete={() => removeArrayItem('interests', idx)}
                    >
                      <div className="space-y-3">
                        <div>
                          <label className={LABEL_CLS}>Interest Area</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.name}
                            onChange={(e) =>
                              updateArrayItem('interests', idx, { name: e.target.value })
                            }
                          />
                        </div>
                        <CommaListInput
                          label="Keywords"
                          values={item.keywords}
                          onChange={(keywords) =>
                            updateArrayItem('interests', idx, { keywords })
                          }
                        />
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= REFERENCES ================= */}
          {activeTab === 'references' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div>
                    <h2 className="font-editorial text-[22px] leading-7 font-semibold tracking-tight text-stone-900">
                      References
                    </h2>
                    {locale !== 'en' && (
                      <p className="text-xs text-stone-500 mt-0.5">{localizedHeading}</p>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                    <Lock className="h-2.5 w-2.5" /> Private by default
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addArrayItem('references', {
                      id: generateId('ref'),
                      name: '',
                      reference: '',
                    } satisfies ReferenceItem)
                  }
                  className={ADD_BTN_CLS}
                >
                  <Plus className="h-3.5 w-3.5" /> Add Reference
                </button>
              </div>

              {profile.references.length === 0 ? (
                <EmptySectionState
                  message="References are private by default and only included when explicitly shared."
                  actionLabel="Add Reference"
                  onAdd={() =>
                    addArrayItem('references', {
                      id: generateId('ref'),
                      name: '',
                      reference: '',
                    } satisfies ReferenceItem)
                  }
                />
              ) : (
                <div className="space-y-2.5">
                  {profile.references.map((item, idx) => (
                    <AccordionItemCard
                      key={item.id}
                      id={item.id}
                      title={item.name || 'New Reference'}
                      subtitle={item.affiliation}
                      expanded={expandedItemId === item.id}
                      onToggle={() => toggleItemExpanded(item.id)}
                      index={idx}
                      total={profile.references.length}
                      onMoveUp={() => moveArrayItem('references', idx, -1)}
                      onMoveDown={() => moveArrayItem('references', idx, 1)}
                      onDelete={() => removeArrayItem('references', idx)}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={LABEL_CLS}>Name</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.name}
                            onChange={(e) =>
                              updateArrayItem('references', idx, { name: e.target.value })
                            }
                          />
                        </div>
                        <div>
                          <label className={LABEL_CLS}>Affiliation / Title</label>
                          <input
                            type="text"
                            className={INPUT_CLS}
                            value={item.affiliation ?? ''}
                            onChange={(e) =>
                              updateArrayItem('references', idx, {
                                affiliation: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={LABEL_CLS}>Email</label>
                          <input
                            type="email"
                            className={INPUT_CLS}
                            value={item.email ?? ''}
                            onChange={(e) =>
                              updateArrayItem('references', idx, {
                                email: e.target.value || undefined,
                              })
                            }
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className={LABEL_CLS}>Reference Note / Quote</label>
                          <textarea
                            rows={2}
                            className={INPUT_CLS}
                            value={item.reference}
                            onChange={(e) =>
                              updateArrayItem('references', idx, { reference: e.target.value })
                            }
                          />
                        </div>
                      </div>
                    </AccordionItemCard>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ================= UNIFIED IMPORT / EXPORT MODAL ================= */}
      {isModalVisible && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="import-export-modal-title"
          onClick={closeUnifiedModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/35 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl border border-stone-200 bg-white shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
          >
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-[#3730A3]" />
                <h3
                  id="import-export-modal-title"
                  className="font-editorial text-lg font-semibold text-stone-900"
                >
                  Import &amp; Export
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                onClick={closeUnifiedModal}
                className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Format Tabs */}
            <div
              role="tablist"
              aria-label="Import and export formats"
              className="border-b border-stone-200 bg-stone-50 px-5 py-2 flex items-center gap-1.5"
            >
              {(
                [
                  { id: 'json-resume', label: 'JSON Resume' },
                  { id: 'bibtex', label: `BibTeX (${profile.publications.length})` },
                  { id: 'vibefolio-json', label: 'VibeFolio JSON' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={modalTab === t.id}
                  onClick={() => setModalTab(t.id)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    modalTab === t.id
                      ? 'bg-white text-stone-900 shadow-xs ring-1 ring-stone-200'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {/* TAB 1: JSON RESUME */}
              {modalTab === 'json-resume' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3.5">
                    <div>
                      <p className="text-xs font-semibold text-stone-900">Export JSON Resume</p>
                      <p className="text-[11px] text-stone-600">
                        Standard portable JSON Resume file including academic sections.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(exportedJsonResumeString);
                          setJsonCopied(true);
                          window.setTimeout(() => setJsonCopied(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
                      >
                        {jsonCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleExportJsonResume}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-900 hover:bg-stone-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Download .json
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-stone-900">
                        Import JSON Resume
                      </label>
                      <div>
                        <input
                          ref={jsonFileInputRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={(e) =>
                            handleTextFileRead(e, (text) => {
                              setJsonInput(text);
                              setJsonError(null);
                            })
                          }
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => jsonFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50"
                        >
                          <Upload className="h-3.5 w-3.5" /> Choose .json file
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={8}
                      value={jsonInput}
                      onChange={(e) => setJsonInput(e.target.value)}
                      placeholder='{"basics": {"name": "..."}, "work": [...]}'
                      className={INPUT_CLS + ' font-code text-xs'}
                    />

                    {jsonError && (
                      <div
                        role="alert"
                        className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                      >
                        {jsonError}
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* TAB 2: BIBTEX */}
              {modalTab === 'bibtex' && (
                <div className="space-y-4">
                  <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5">
                    <button
                      type="button"
                      onClick={() => setBibtexMode('import')}
                      className={`rounded px-3 py-1 text-xs font-medium transition ${
                        bibtexMode === 'import'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Import BibTeX
                    </button>
                    <button
                      type="button"
                      onClick={() => setBibtexMode('export')}
                      className={`rounded px-3 py-1 text-xs font-medium transition ${
                        bibtexMode === 'export'
                          ? 'bg-white text-stone-900 shadow-xs'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Export BibTeX
                    </button>
                  </div>

                  {bibtexMode === 'import' ? (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs text-stone-600">
                          Paste BibTeX entries or upload a <span className="font-code">.bib</span>{' '}
                          file to populate Publications.
                        </p>
                        <div>
                          <input
                            ref={bibFileInputRef}
                            type="file"
                            accept=".bib,.txt"
                            onChange={(e) => handleTextFileRead(e, setBibtexInput)}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => bibFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50"
                          >
                            <Upload className="h-3.5 w-3.5" /> Upload .bib
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={8}
                        value={bibtexInput}
                        onChange={(e) => setBibtexInput(e.target.value)}
                        placeholder={`@inproceedings{chen2025raft,\n  title = {Deterministic Consensus at Edge},\n  author = {Linnea Chen and Elena Rostova},\n  booktitle = {SOSP},\n  year = {2025}\n}`}
                        className={INPUT_CLS + ' font-code text-xs'}
                      />

                      {parsedBibtexPreview.length > 0 && (
                        <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3 space-y-1">
                          <p className="text-xs font-semibold text-emerald-900">
                            Parsed {parsedBibtexPreview.length} publication
                            {parsedBibtexPreview.length === 1 ? '' : 's'}:
                          </p>
                          <ul className="space-y-1 text-xs text-emerald-800 max-h-28 overflow-y-auto">
                            {parsedBibtexPreview.map((p) => (
                              <li key={p.id} className="truncate">
                                • <span className="font-medium">{p.title}</span> (
                                {p.venue || p.type}, {p.date || 'n.d.'})
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <textarea
                        readOnly
                        rows={10}
                        value={exportedBibtex || '% No publications in this profile yet.'}
                        className={INPUT_CLS + ' font-code text-xs bg-stone-50'}
                      />
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: VIBEFOLIO JSON */}
              {modalTab === 'vibefolio-json' && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-200 bg-stone-50/70 p-3.5">
                    <div>
                      <p className="text-xs font-semibold text-stone-900">
                        Export Complete Profile JSON
                      </p>
                      <p className="text-[11px] text-stone-600">
                        Full structured snapshot of all 18 sections for backup or transfer.
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(exportedVibeFolioString);
                          setVfJsonCopied(true);
                          window.setTimeout(() => setVfJsonCopied(false), 1800);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
                      >
                        {vfJsonCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-700" /> Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" /> Copy
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadTextFile(
                            `${fileSlug}.vibefolio.json`,
                            exportedVibeFolioString,
                            'application/json;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-900 hover:bg-stone-50"
                      >
                        <Download className="h-3.5 w-3.5" /> Download .json
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-stone-900">
                        Import Profile JSON
                      </label>
                      <div>
                        <input
                          ref={vfFileInputRef}
                          type="file"
                          accept=".json,application/json"
                          onChange={(e) =>
                            handleTextFileRead(e, (text) => {
                              setVfJsonInput(text);
                              setVfJsonError(null);
                            })
                          }
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => vfFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50"
                        >
                          <Upload className="h-3.5 w-3.5" /> Choose .json file
                        </button>
                      </div>
                    </div>

                    <textarea
                      rows={8}
                      value={vfJsonInput}
                      onChange={(e) => setVfJsonInput(e.target.value)}
                      placeholder="Paste exported VibeFolio JSON…"
                      className={INPUT_CLS + ' font-code text-xs'}
                    />

                    {vfJsonError && (
                      <div
                        role="alert"
                        className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                      >
                        {vfJsonError}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer (Single Primary CTA per active tab) */}
            <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
              <button
                type="button"
                onClick={closeUnifiedModal}
                className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
              >
                Close
              </button>

              {modalTab === 'json-resume' && (
                <button
                  type="button"
                  disabled={!jsonInput.trim()}
                  onClick={handleConfirmJsonImport}
                  className="rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                >
                  Import JSON Resume
                </button>
              )}

              {modalTab === 'bibtex' && bibtexMode === 'import' && (
                <>
                  <button
                    type="button"
                    disabled={parsedBibtexPreview.length === 0}
                    onClick={() => handleApplyBibtex('replace')}
                    className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                  >
                    Replace Existing
                  </button>
                  <button
                    type="button"
                    disabled={parsedBibtexPreview.length === 0}
                    onClick={() => handleApplyBibtex('append')}
                    className="rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                  >
                    Append ({parsedBibtexPreview.length})
                  </button>
                </>
              )}

              {modalTab === 'bibtex' && bibtexMode === 'export' && (
                <>
                  <button
                    type="button"
                    disabled={!exportedBibtex}
                    onClick={() => {
                      void navigator.clipboard?.writeText(exportedBibtex);
                      setBibtexCopied(true);
                      window.setTimeout(() => setBibtexCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Copy className="h-3.5 w-3.5" /> {bibtexCopied ? 'Copied' : 'Copy BibTeX'}
                  </button>
                  <button
                    type="button"
                    disabled={!exportedBibtex}
                    onClick={() =>
                      downloadTextFile(
                        `${fileSlug}.bib`,
                        exportedBibtex,
                        'application/x-bibtex'
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                  >
                    <Download className="h-3.5 w-3.5" /> Download .bib
                  </button>
                </>
              )}

              {modalTab === 'vibefolio-json' && (
                <button
                  type="button"
                  disabled={!vfJsonInput.trim()}
                  onClick={handleConfirmVibeFolioImport}
                  className="rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                >
                  Import Profile JSON
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ProfileEditor;
