import React, { useMemo, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileJson,
  FolderGit2,
  Globe,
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
import { getSectionHeading, LOCALE_LABELS, profileNeedsCjk } from '../../lib/locales';
import { generateId } from '../../lib/versioning';

export interface ProfileEditorProps {
  profile: CareerProfile;
  locale: LocaleCode;
  onChangeProfile: (next: CareerProfile) => void;
  onChangeLocale: (next: LocaleCode) => void;
  onImportProfile: (next: CareerProfile, commitMsg: string) => void;
}

type TabGroup = 'core' | 'academic' | 'more';

interface SectionTabMeta {
  key: SectionKey;
  label: string;
  group: TabGroup;
  icon: React.ComponentType<{ className?: string }>;
}

const SECTION_TABS: SectionTabMeta[] = [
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
  { key: 'service', label: 'Service', group: 'academic', icon: Users },
  { key: 'advising', label: 'Advising', group: 'academic', icon: Users },
  { key: 'awards', label: 'Awards', group: 'more', icon: Award },
  { key: 'certificates', label: 'Certificates', group: 'more', icon: Shield },
  { key: 'volunteer', label: 'Volunteer', group: 'more', icon: Heart },
  { key: 'languages', label: 'Languages', group: 'more', icon: Languages },
  { key: 'interests', label: 'Interests', group: 'more', icon: Sparkles },
  { key: 'references', label: 'References', group: 'more', icon: Users },
];

const LOCALE_CODES: LocaleCode[] = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko'];

const INPUT_CLS =
  'w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15 transition';

const LABEL_CLS = 'block text-[11px] font-medium uppercase tracking-wider text-stone-500 mb-1';

function countForSection(profile: CareerProfile, key: SectionKey): number | null {
  if (key === 'basics') return null;
  const arr = profile[key];
  return Array.isArray(arr) ? arr.length : 0;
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
        onBlur={() => {
          setFocused(false);
        }}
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
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label className={LABEL_CLS + ' mb-0'}>{label}</label>
        <button
          type="button"
          onClick={() => onChange([...items, ''])}
          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900"
        >
          <Plus className="h-3.5 w-3.5" /> Add bullet
        </button>
      </div>
      {items.length === 0 && (
        <p className="text-xs italic text-stone-400">No highlights yet. Add measurable outcomes or key points.</p>
      )}
      <div className="space-y-1.5">
        {items.map((bullet, idx) => (
          <div key={idx} className="flex items-start gap-1.5">
            <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-stone-400" />
            <textarea
              rows={2}
              value={bullet}
              placeholder={placeholder ?? 'Describe measurable impact, architecture, or outcome...'}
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
              onClick={() => onChange(items.filter((_, i) => i !== idx))}
              className="mt-1.5 rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-rose-600"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

interface ItemCardHeaderProps {
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDelete: () => void;
}

function ItemCardHeader({
  title,
  subtitle,
  badge,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onDelete,
}: ItemCardHeaderProps) {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2.5 mb-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h4 className="truncate text-sm font-semibold text-stone-900">{title || 'Untitled Entry'}</h4>
          {badge}
        </div>
        {subtitle && <p className="truncate text-xs text-stone-500 mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={index === 0}
          onClick={onMoveUp}
          title="Move up"
          className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-30"
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={onMoveDown}
          title="Move down"
          className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700 disabled:opacity-30"
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          title="Delete entry"
          className="rounded p-1 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function ProfileEditor({
  profile,
  locale,
  onChangeProfile,
  onChangeLocale,
  onImportProfile,
}: ProfileEditorProps) {
  const [activeTab, setActiveTab] = useState<SectionKey>('basics');
  const [tabGroup, setTabGroup] = useState<TabGroup>('core');

  // JSON Resume modal state
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  // BibTeX modal state
  const [showBibtexModal, setShowBibtexModal] = useState(false);
  const [bibtexMode, setBibtexMode] = useState<'import' | 'export'>('import');
  const [bibtexInput, setBibtexInput] = useState('');
  const [bibtexCopied, setBibtexCopied] = useState(false);
  const bibFileInputRef = useRef<HTMLInputElement | null>(null);

  const cjkActive = useMemo(() => profileNeedsCjk(profile, locale), [profile, locale]);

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

  // Helpers to update array sections cleanly
  function updateArrayItem<K extends Exclude<SectionKey, 'basics'>>(
    section: K,
    index: number,
    patch: Partial<CareerProfile[K][number]>
  ) {
    const items = profile[section] as ReadonlyArray<CareerProfile[K][number]>;
    if (index < 0 || index >= items.length) return;
    const list = items.map((item, i) => (i === index ? { ...item, ...patch } : item)) as CareerProfile[K];
    onChangeProfile({ ...profile, [section]: list });
  }

  function addArrayItem<K extends Exclude<SectionKey, 'basics'>>(
    section: K,
    item: CareerProfile[K][number]
  ) {
    const list = [item, ...profile[section]] as CareerProfile[K];
    onChangeProfile({ ...profile, [section]: list });
  }

  function removeArrayItem<K extends Exclude<SectionKey, 'basics'>>(section: K, index: number) {
    const list = profile[section].filter((_, i) => i !== index) as CareerProfile[K];
    onChangeProfile({ ...profile, [section]: list });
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

  function handleExportJsonResume() {
    const exported = exportJsonResume(profile);
    const slug = (profile.basics.name || 'vibefolio-profile')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    downloadTextFile(
      `${slug || 'profile'}.resume.json`,
      JSON.stringify(exported, null, 2),
      'application/json;charset=utf-8'
    );
  }

  function handleConfirmJsonImport() {
    setJsonError(null);
    try {
      const parsed = importJsonResume(jsonInput);
      onImportProfile(parsed, 'Imported JSON Resume profile');
      setShowJsonModal(false);
      setJsonInput('');
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON Resume content.');
    }
  }

  function handleJsonFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setJsonInput(String(reader.result ?? ''));
      setJsonError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  function handleBibFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setBibtexInput(String(reader.result ?? ''));
    };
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
    setShowBibtexModal(false);
    setBibtexInput('');
  }

  const visibleTabs = SECTION_TABS.filter((t) => t.group === tabGroup);

  function selectGroup(group: TabGroup) {
    setTabGroup(group);
    const first = SECTION_TABS.find((t) => t.group === group);
    if (first && !SECTION_TABS.some((t) => t.group === group && t.key === activeTab)) {
      setActiveTab(first.key);
    }
  }

  const updateBasics = (patch: Partial<CareerProfile['basics']>) =>
    onChangeProfile({ ...profile, basics: { ...profile.basics, ...patch } });

  const updateLocation = (patch: Partial<CareerProfile['basics']['location']>) =>
    updateBasics({ location: { ...profile.basics.location, ...patch } });

  return (
    <div className="flex h-full flex-col bg-stone-50 text-stone-900">
      {/* Studio Header & Locale / JSON Controls */}
      <div className="border-b border-stone-200 bg-white px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
              Career Profile Editor
            </h2>
            <p className="text-xs text-stone-500">
              Structured schema synced live to every template &amp; locale
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setJsonError(null);
                setShowJsonModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
            >
              <Upload className="h-3.5 w-3.5 text-stone-500" />
              Import JSON Resume
            </button>
            <button
              type="button"
              onClick={handleExportJsonResume}
              className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
            >
              <Download className="h-3.5 w-3.5 text-stone-500" />
              Export JSON
            </button>
          </div>
        </div>

        {/* Locale Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-stone-200/80 bg-stone-50/80 px-3 py-2">
          <div className="flex items-center gap-2">
            <Globe className="h-3.5 w-3.5 text-indigo-600" />
            <span className="text-xs font-medium text-stone-700">Document Locale</span>
            <select
              aria-label="Document Locale"
              value={locale}
              onChange={(e) => onChangeLocale(e.target.value as LocaleCode)}
              className="rounded border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-800 focus:border-indigo-500 focus:outline-none"
            >
              {LOCALE_CODES.map((code) => (
                <option key={code} value={code}>
                  {LOCALE_LABELS[code]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                cjkActive
                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70'
                  : 'bg-stone-200/70 text-stone-600'
              }`}
            >
              <Languages className="h-3 w-3" />
              {cjkActive ? 'Auto CJK Typography Active' : 'Latin Typography'}
            </span>
          </div>
        </div>

        {/* Group Switcher */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/70 p-0.5">
            {(
              [
                { id: 'core', label: 'Core Resume (5)' },
                { id: 'academic', label: 'Academic CV (7)' },
                { id: 'more', label: 'Additional (6)' },
              ] as const
            ).map((grp) => (
              <button
                key={grp.id}
                type="button"
                onClick={() => selectGroup(grp.id)}
                className={`rounded px-2.5 py-1 text-xs font-medium transition ${
                  tabGroup === grp.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {grp.label}
              </button>
            ))}
          </div>
          <span className="hidden sm:inline text-[11px] text-stone-400 font-code">
            Heading: {getSectionHeading(locale, activeTab)}
          </span>
        </div>

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-1">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const count = countForSection(profile, tab.key);
            const active = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'bg-white text-stone-600 border border-stone-200 hover:bg-stone-100 hover:text-stone-900'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{tab.label}</span>
                {count !== null && (
                  <span
                    className={`rounded-full px-1.5 py-0.2 text-[10px] font-code ${
                      active ? 'bg-white/20 text-white' : 'bg-stone-100 text-stone-500'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Editor Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ================= BASICS ================= */}
        {activeTab === 'basics' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Identity &amp; Contact
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                  <label className={LABEL_CLS}>Native / CJK Name (Optional)</label>
                  <input
                    type="text"
                    className={INPUT_CLS}
                    value={profile.basics.nativeName ?? ''}
                    placeholder="陳思涵 / 田中太郎 / 김철수"
                    onChange={(e) => updateBasics({ nativeName: e.target.value || undefined })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Headline / Title</label>
                  <input
                    type="text"
                    className={INPUT_CLS}
                    value={profile.basics.label}
                    placeholder="Staff Distributed Systems Engineer & Adjunct AI Researcher"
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
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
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
                  <label className={LABEL_CLS}>Pronouns (Optional)</label>
                  <input
                    type="text"
                    className={INPUT_CLS}
                    value={profile.basics.pronouns ?? ''}
                    placeholder="she/her, he/him, they/them"
                    onChange={(e) => updateBasics({ pronouns: e.target.value || undefined })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Photo URL (Optional)</label>
                  <input
                    type="url"
                    className={INPUT_CLS}
                    value={profile.basics.photoUrl ?? ''}
                    placeholder="https://..."
                    onChange={(e) => updateBasics({ photoUrl: e.target.value || undefined })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Executive / Research Summary</label>
                  <textarea
                    rows={4}
                    className={INPUT_CLS + ' resize-y leading-relaxed'}
                    value={profile.basics.summary}
                    placeholder="Concise summary of impact, research focus, and leadership..."
                    onChange={(e) => updateBasics({ summary: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* Location */}
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-base font-semibold text-stone-900">Location</h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-stone-500">
                  <Lock className="h-3 w-3 text-amber-600" /> Street &amp; postal code private by default
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className={LABEL_CLS}>Street Address</label>
                  <input
                    type="text"
                    className={INPUT_CLS}
                    value={profile.basics.location.address ?? ''}
                    onChange={(e) => updateLocation({ address: e.target.value || undefined })}
                  />
                </div>
                <div>
                  <label className={LABEL_CLS}>Postal Code</label>
                  <input
                    type="text"
                    className={INPUT_CLS}
                    value={profile.basics.location.postalCode ?? ''}
                    onChange={(e) => updateLocation({ postalCode: e.target.value || undefined })}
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
                <div>
                  <label className={LABEL_CLS}>Country Code</label>
                  <input
                    type="text"
                    className={INPUT_CLS}
                    value={profile.basics.location.countryCode ?? ''}
                    placeholder="US"
                    onChange={(e) => updateLocation({ countryCode: e.target.value || undefined })}
                  />
                </div>
              </div>
            </div>

            {/* Social Links */}
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Social &amp; Academic Profiles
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
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Link
                </button>
              </div>
              {profile.basics.profiles.length === 0 && (
                <p className="text-xs text-stone-400 italic">
                  Add GitHub, LinkedIn, Google Scholar, ORCID, or Bluesky links.
                </p>
              )}
              <div className="space-y-2">
                {profile.basics.profiles.map((soc, idx) => (
                  <div
                    key={soc.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-md border border-stone-100 bg-stone-50/70 p-2.5"
                  >
                    <div className="sm:col-span-3">
                      <label className={LABEL_CLS}>Network</label>
                      <input
                        type="text"
                        className={INPUT_CLS}
                        value={soc.network}
                        placeholder="GitHub / ORCID"
                        onChange={(e) => {
                          const next = [...profile.basics.profiles];
                          next[idx] = { ...soc, network: e.target.value };
                          updateBasics({ profiles: next });
                        }}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className={LABEL_CLS}>Handle / ID</label>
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
                        placeholder="https://..."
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
                        onClick={() =>
                          updateBasics({
                            profiles: profile.basics.profiles.filter((_, i) => i !== idx),
                          })
                        }
                        className="rounded p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= WORK ================= */}
        {activeTab === 'work' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Work Experience ({profile.work.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Role
              </button>
            </div>
            {profile.work.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.position || item.company || 'New Role'}
                  subtitle={[item.company, item.startDate && `${item.startDate} – ${item.endDate || 'Present'}`]
                    .filter(Boolean)
                    .join(' · ')}
                  badge={
                    item.compensation ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                        <Lock className="h-2.5 w-2.5" /> Private Comp
                      </span>
                    ) : null
                  }
                  index={idx}
                  total={profile.work.length}
                  onMoveUp={() => moveArrayItem('work', idx, -1)}
                  onMoveDown={() => moveArrayItem('work', idx, 1)}
                  onDelete={() => removeArrayItem('work', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Position / Role</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.position}
                      onChange={(e) => updateArrayItem('work', idx, { position: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Company / Organization</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.company}
                      onChange={(e) => updateArrayItem('work', idx, { company: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Location</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.location ?? ''}
                      onChange={(e) =>
                        updateArrayItem('work', idx, { location: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Company URL</label>
                    <input
                      type="url"
                      className={INPUT_CLS}
                      value={item.url ?? ''}
                      onChange={(e) =>
                        updateArrayItem('work', idx, { url: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Start Date</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="YYYY-MM"
                      value={item.startDate}
                      onChange={(e) => updateArrayItem('work', idx, { startDate: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>End Date</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Present or YYYY-MM"
                      value={item.endDate ?? ''}
                      onChange={(e) =>
                        updateArrayItem('work', idx, { endDate: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className={LABEL_CLS + ' mb-0'}>Compensation Notes (Optional)</label>
                      <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200/80">
                        <Lock className="h-2.5 w-2.5" /> Private by default — redacted from shares &amp; AI
                      </span>
                    </div>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="e.g., $280k base + equity (kept private)"
                      value={item.compensation ?? ''}
                      onChange={(e) =>
                        updateArrayItem('work', idx, { compensation: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Role Summary</label>
                    <textarea
                      rows={2}
                      className={INPUT_CLS + ' resize-y'}
                      value={item.summary ?? ''}
                      onChange={(e) =>
                        updateArrayItem('work', idx, { summary: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
                <BulletListEditor
                  label="Key Highlights"
                  items={item.highlights}
                  onChange={(highlights) => updateArrayItem('work', idx, { highlights })}
                />
              </div>
            ))}
          </div>
        )}

        {/* ================= EDUCATION ================= */}
        {activeTab === 'education' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Education ({profile.education.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Education
              </button>
            </div>
            {profile.education.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.institution || 'New Institution'}
                  subtitle={[item.studyType, item.area].filter(Boolean).join(' in ')}
                  badge={
                    item.score ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-medium text-indigo-700">
                        GPA: {item.score}
                      </span>
                    ) : null
                  }
                  index={idx}
                  total={profile.education.length}
                  onMoveUp={() => moveArrayItem('education', idx, -1)}
                  onMoveDown={() => moveArrayItem('education', idx, 1)}
                  onDelete={() => removeArrayItem('education', idx)}
                />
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
                      onChange={(e) => updateArrayItem('education', idx, { area: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Location</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.location ?? ''}
                      onChange={(e) =>
                        updateArrayItem('education', idx, { location: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className={LABEL_CLS + ' mb-0'}>GPA / Score</label>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-stone-500">
                        <Lock className="h-2.5 w-2.5" /> Sensitive field
                      </span>
                    </div>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="3.98 / 4.00"
                      value={item.score ?? ''}
                      onChange={(e) =>
                        updateArrayItem('education', idx, { score: e.target.value || undefined })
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
                        updateArrayItem('education', idx, { startDate: e.target.value })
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
                        updateArrayItem('education', idx, { endDate: e.target.value || undefined })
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
                        updateArrayItem('education', idx, { thesis: e.target.value || undefined })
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
                        updateArrayItem('education', idx, { advisor: e.target.value || undefined })
                      }
                    />
                  </div>
                  <CommaListInput
                    label="Honors & Fellowships"
                    values={item.honors ?? []}
                    placeholder="NSF Fellowship, Summa Cum Laude"
                    onChange={(honors) => updateArrayItem('education', idx, { honors })}
                  />
                  <div className="sm:col-span-2">
                    <CommaListInput
                      label="Relevant Courses"
                      values={item.courses ?? []}
                      placeholder="Distributed Systems, Compilers, Operating Systems"
                      onChange={(courses) => updateArrayItem('education', idx, { courses })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= PROJECTS ================= */}
        {activeTab === 'projects' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Projects ({profile.projects.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Project
              </button>
            </div>
            {profile.projects.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.name || 'New Project'}
                  subtitle={item.entity || item.url}
                  index={idx}
                  total={profile.projects.length}
                  onMoveUp={() => moveArrayItem('projects', idx, -1)}
                  onMoveDown={() => moveArrayItem('projects', idx, 1)}
                  onDelete={() => removeArrayItem('projects', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Project Name</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.name}
                      onChange={(e) => updateArrayItem('projects', idx, { name: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>URL</label>
                    <input
                      type="url"
                      className={INPUT_CLS}
                      value={item.url ?? ''}
                      onChange={(e) =>
                        updateArrayItem('projects', idx, { url: e.target.value || undefined })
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
                        updateArrayItem('projects', idx, { entity: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Type</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Open Source, Research Tool, Library"
                      value={item.type ?? ''}
                      onChange={(e) =>
                        updateArrayItem('projects', idx, { type: e.target.value || undefined })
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
                        updateArrayItem('projects', idx, { startDate: e.target.value || undefined })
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
                        updateArrayItem('projects', idx, { endDate: e.target.value || undefined })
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
                  <CommaListInput
                    label="Keywords / Tech Stack"
                    values={item.keywords}
                    onChange={(keywords) => updateArrayItem('projects', idx, { keywords })}
                  />
                  <CommaListInput
                    label="Roles"
                    values={item.roles ?? []}
                    placeholder="Creator, Maintainer"
                    onChange={(roles) =>
                      updateArrayItem('projects', idx, { roles: roles.length ? roles : undefined })
                    }
                  />
                </div>
                <BulletListEditor
                  label="Highlights"
                  items={item.highlights}
                  onChange={(highlights) => updateArrayItem('projects', idx, { highlights })}
                />
              </div>
            ))}
          </div>
        )}

        {/* ================= SKILLS ================= */}
        {activeTab === 'skills' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Skill Groups ({profile.skills.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Skill Group
              </button>
            </div>
            {profile.skills.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.name || 'Skill Group'}
                  subtitle={item.level}
                  index={idx}
                  total={profile.skills.length}
                  onMoveUp={() => moveArrayItem('skills', idx, -1)}
                  onMoveDown={() => moveArrayItem('skills', idx, 1)}
                  onDelete={() => removeArrayItem('skills', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Category Name</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Systems & Compilers"
                      value={item.name}
                      onChange={(e) => updateArrayItem('skills', idx, { name: e.target.value })}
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
                        updateArrayItem('skills', idx, { level: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <CommaListInput
                      label="Skills / Keywords"
                      values={item.keywords}
                      placeholder="Rust, TypeScript, Go, WebAssembly"
                      onChange={(keywords) => updateArrayItem('skills', idx, { keywords })}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= PUBLICATIONS (with BibTeX Modal) ================= */}
        {activeTab === 'publications' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Publications ({profile.publications.length})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setBibtexMode('import');
                    setShowBibtexModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-xs font-medium text-indigo-800 hover:bg-indigo-100"
                >
                  <FileCode2 className="h-3.5 w-3.5" /> BibTeX Import / Export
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
                  className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Paper
                </button>
              </div>
            </div>
            {profile.publications.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.title || 'New Publication'}
                  subtitle={[item.venue, item.date].filter(Boolean).join(' · ')}
                  badge={
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-stone-600">
                      {item.type}
                    </span>
                  }
                  index={idx}
                  total={profile.publications.length}
                  onMoveUp={() => moveArrayItem('publications', idx, -1)}
                  onMoveDown={() => moveArrayItem('publications', idx, 1)}
                  onDelete={() => removeArrayItem('publications', idx)}
                />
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
                      onChange={(authors) => updateArrayItem('publications', idx, { authors })}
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
                  <div>
                    <label className={LABEL_CLS}>DOI</label>
                    <input
                      type="text"
                      className={INPUT_CLS + ' font-code text-xs'}
                      placeholder="10.1145/..."
                      value={item.doi ?? ''}
                      onChange={(e) =>
                        updateArrayItem('publications', idx, { doi: e.target.value || undefined })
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
                        updateArrayItem('publications', idx, { url: e.target.value || undefined })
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
                      className="rounded border-stone-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <label htmlFor={`eq-${item.id}`} className="text-xs text-stone-700">
                      Mark as equal contribution (*)
                    </label>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Summary / Award Note (Optional)</label>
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
                    <label className={LABEL_CLS}>Raw BibTeX (Optional)</label>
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
              </div>
            ))}
          </div>
        )}

        {/* ================= GRANTS ================= */}
        {activeTab === 'grants' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Grants &amp; Funding ({profile.grants.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Grant
              </button>
            </div>
            {profile.grants.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.title || 'New Grant'}
                  subtitle={[item.funder, item.role, item.amount].filter(Boolean).join(' · ')}
                  index={idx}
                  total={profile.grants.length}
                  onMoveUp={() => moveArrayItem('grants', idx, -1)}
                  onMoveDown={() => moveArrayItem('grants', idx, 1)}
                  onDelete={() => removeArrayItem('grants', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Grant Title</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.title}
                      onChange={(e) => updateArrayItem('grants', idx, { title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Funder / Agency</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.funder}
                      onChange={(e) => updateArrayItem('grants', idx, { funder: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Role (PI / Co-PI)</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.role}
                      onChange={(e) => updateArrayItem('grants', idx, { role: e.target.value })}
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
                        updateArrayItem('grants', idx, { amount: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Grant Number</label>
                    <input
                      type="text"
                      className={INPUT_CLS + ' font-code text-xs'}
                      value={item.grantNumber ?? ''}
                      onChange={(e) =>
                        updateArrayItem('grants', idx, { grantNumber: e.target.value || undefined })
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
                        updateArrayItem('grants', idx, { startDate: e.target.value })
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
                        updateArrayItem('grants', idx, { endDate: e.target.value || undefined })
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
                        updateArrayItem('grants', idx, { summary: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= TEACHING ================= */}
        {activeTab === 'teaching' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Teaching ({profile.teaching.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Course
              </button>
            </div>
            {profile.teaching.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.course || 'New Course'}
                  subtitle={[item.institution, item.term].filter(Boolean).join(' · ')}
                  index={idx}
                  total={profile.teaching.length}
                  onMoveUp={() => moveArrayItem('teaching', idx, -1)}
                  onMoveDown={() => moveArrayItem('teaching', idx, 1)}
                  onDelete={() => removeArrayItem('teaching', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Course Title &amp; Number</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.course}
                      onChange={(e) => updateArrayItem('teaching', idx, { course: e.target.value })}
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
                      onChange={(e) => updateArrayItem('teaching', idx, { role: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Term / Semester</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Fall 2025"
                      value={item.term}
                      onChange={(e) => updateArrayItem('teaching', idx, { term: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Course URL</label>
                    <input
                      type="url"
                      className={INPUT_CLS}
                      value={item.url ?? ''}
                      onChange={(e) =>
                        updateArrayItem('teaching', idx, { url: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Summary / Evaluation</label>
                    <textarea
                      rows={2}
                      className={INPUT_CLS}
                      value={item.summary ?? ''}
                      onChange={(e) =>
                        updateArrayItem('teaching', idx, { summary: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= TALKS ================= */}
        {activeTab === 'talks' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Invited Talks &amp; Keynotes ({profile.talks.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Talk
              </button>
            </div>
            {profile.talks.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.title || 'New Talk'}
                  subtitle={[item.event, item.date].filter(Boolean).join(' · ')}
                  badge={
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase text-stone-600">
                      {item.type}
                    </span>
                  }
                  index={idx}
                  total={profile.talks.length}
                  onMoveUp={() => moveArrayItem('talks', idx, -1)}
                  onMoveDown={() => moveArrayItem('talks', idx, 1)}
                  onDelete={() => removeArrayItem('talks', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Talk Title</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.title}
                      onChange={(e) => updateArrayItem('talks', idx, { title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Event / Symposium</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.event}
                      onChange={(e) => updateArrayItem('talks', idx, { event: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Type</label>
                    <select
                      className={INPUT_CLS}
                      value={item.type}
                      onChange={(e) =>
                        updateArrayItem('talks', idx, { type: e.target.value as TalkItem['type'] })
                      }
                    >
                      <option value="keynote">Keynote</option>
                      <option value="invited">Invited Talk</option>
                      <option value="seminar">Seminar</option>
                      <option value="panel">Panel</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Date</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.date}
                      onChange={(e) => updateArrayItem('talks', idx, { date: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Location</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.location ?? ''}
                      onChange={(e) =>
                        updateArrayItem('talks', idx, { location: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Slides / Video URL</label>
                    <input
                      type="url"
                      className={INPUT_CLS}
                      value={item.url ?? ''}
                      onChange={(e) =>
                        updateArrayItem('talks', idx, { url: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= PATENTS ================= */}
        {activeTab === 'patents' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Patents ({profile.patents.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Patent
              </button>
            </div>
            {profile.patents.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.title || 'New Patent'}
                  subtitle={item.patentNumber}
                  badge={
                    <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium uppercase text-stone-600">
                      {item.status}
                    </span>
                  }
                  index={idx}
                  total={profile.patents.length}
                  onMoveUp={() => moveArrayItem('patents', idx, -1)}
                  onMoveDown={() => moveArrayItem('patents', idx, 1)}
                  onDelete={() => removeArrayItem('patents', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Patent Title</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.title}
                      onChange={(e) => updateArrayItem('patents', idx, { title: e.target.value })}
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
                  <div>
                    <label className={LABEL_CLS}>Filing Date</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.filingDate ?? ''}
                      onChange={(e) =>
                        updateArrayItem('patents', idx, { filingDate: e.target.value || undefined })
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
                        updateArrayItem('patents', idx, { issueDate: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <CommaListInput
                      label="Inventors"
                      values={item.inventors}
                      onChange={(inventors) => updateArrayItem('patents', idx, { inventors })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Patent URL</label>
                    <input
                      type="url"
                      className={INPUT_CLS}
                      value={item.url ?? ''}
                      onChange={(e) =>
                        updateArrayItem('patents', idx, { url: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= SERVICE ================= */}
        {activeTab === 'service' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Academic &amp; Community Service ({profile.service.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Service
              </button>
            </div>
            {profile.service.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.role || 'Service Role'}
                  subtitle={item.organization}
                  index={idx}
                  total={profile.service.length}
                  onMoveUp={() => moveArrayItem('service', idx, -1)}
                  onMoveDown={() => moveArrayItem('service', idx, 1)}
                  onDelete={() => removeArrayItem('service', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Role</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      placeholder="Program Committee Member"
                      value={item.role}
                      onChange={(e) => updateArrayItem('service', idx, { role: e.target.value })}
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
                    <label className={LABEL_CLS}>Venue / Track</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.venue ?? ''}
                      onChange={(e) =>
                        updateArrayItem('service', idx, { venue: e.target.value || undefined })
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
                        updateArrayItem('service', idx, { endDate: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= ADVISING ================= */}
        {activeTab === 'advising' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Mentoring &amp; Advising ({profile.advising.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Advisee
              </button>
            </div>
            {profile.advising.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.studentName || 'New Advisee'}
                  subtitle={[item.level, item.institution].filter(Boolean).join(' · ')}
                  index={idx}
                  total={profile.advising.length}
                  onMoveUp={() => moveArrayItem('advising', idx, -1)}
                  onMoveDown={() => moveArrayItem('advising', idx, 1)}
                  onDelete={() => removeArrayItem('advising', idx)}
                />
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
                    <label className={LABEL_CLS}>Start Date</label>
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
                    <label className={LABEL_CLS}>End Date</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.endDate ?? ''}
                      onChange={(e) =>
                        updateArrayItem('advising', idx, { endDate: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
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
              </div>
            ))}
          </div>
        )}

        {/* ================= AWARDS ================= */}
        {activeTab === 'awards' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Honors &amp; Awards ({profile.awards.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Award
              </button>
            </div>
            {profile.awards.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.title || 'New Award'}
                  subtitle={[item.awarder, item.date].filter(Boolean).join(' · ')}
                  index={idx}
                  total={profile.awards.length}
                  onMoveUp={() => moveArrayItem('awards', idx, -1)}
                  onMoveDown={() => moveArrayItem('awards', idx, 1)}
                  onDelete={() => removeArrayItem('awards', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Award Title</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.title}
                      onChange={(e) => updateArrayItem('awards', idx, { title: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Awarder</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.awarder}
                      onChange={(e) => updateArrayItem('awards', idx, { awarder: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Date</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.date}
                      onChange={(e) => updateArrayItem('awards', idx, { date: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Summary</label>
                    <textarea
                      rows={2}
                      className={INPUT_CLS}
                      value={item.summary ?? ''}
                      onChange={(e) =>
                        updateArrayItem('awards', idx, { summary: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= CERTIFICATES ================= */}
        {activeTab === 'certificates' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Certifications ({profile.certificates.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Certificate
              </button>
            </div>
            {profile.certificates.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.name || 'New Certificate'}
                  subtitle={[item.issuer, item.date].filter(Boolean).join(' · ')}
                  index={idx}
                  total={profile.certificates.length}
                  onMoveUp={() => moveArrayItem('certificates', idx, -1)}
                  onMoveDown={() => moveArrayItem('certificates', idx, 1)}
                  onDelete={() => removeArrayItem('certificates', idx)}
                />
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
                        updateArrayItem('certificates', idx, { url: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= VOLUNTEER ================= */}
        {activeTab === 'volunteer' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Leadership &amp; Volunteering ({profile.volunteer.length})
              </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Volunteer Role
              </button>
            </div>
            {profile.volunteer.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.position || item.organization || 'Volunteer Role'}
                  subtitle={item.organization}
                  index={idx}
                  total={profile.volunteer.length}
                  onMoveUp={() => moveArrayItem('volunteer', idx, -1)}
                  onMoveDown={() => moveArrayItem('volunteer', idx, 1)}
                  onDelete={() => removeArrayItem('volunteer', idx)}
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={LABEL_CLS}>Organization</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.organization}
                      onChange={(e) =>
                        updateArrayItem('volunteer', idx, { organization: e.target.value })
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
                        updateArrayItem('volunteer', idx, { endDate: e.target.value || undefined })
                      }
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>URL</label>
                    <input
                      type="url"
                      className={INPUT_CLS}
                      value={item.url ?? ''}
                      onChange={(e) =>
                        updateArrayItem('volunteer', idx, { url: e.target.value || undefined })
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
                        updateArrayItem('volunteer', idx, { summary: e.target.value || undefined })
                      }
                    />
                  </div>
                </div>
                <BulletListEditor
                  label="Highlights"
                  items={item.highlights}
                  onChange={(highlights) => updateArrayItem('volunteer', idx, { highlights })}
                />
              </div>
            ))}
          </div>
        )}

        {/* ================= LANGUAGES ================= */}
        {activeTab === 'languages' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Languages ({profile.languages.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  addArrayItem('languages', {
                    id: generateId('lang'),
                    language: '',
                    fluency: '',
                  } satisfies LanguageItem)
                }
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Language
              </button>
            </div>
            {profile.languages.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.language || 'New Language'}
                  subtitle={item.fluency}
                  index={idx}
                  total={profile.languages.length}
                  onMoveUp={() => moveArrayItem('languages', idx, -1)}
                  onMoveDown={() => moveArrayItem('languages', idx, 1)}
                  onDelete={() => removeArrayItem('languages', idx)}
                />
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
                      placeholder="Native / Bilingual / Professional Working"
                      value={item.fluency}
                      onChange={(e) =>
                        updateArrayItem('languages', idx, { fluency: e.target.value })
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= INTERESTS ================= */}
        {activeTab === 'interests' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Research &amp; Personal Interests ({profile.interests.length})
              </h3>
              <button
                type="button"
                onClick={() =>
                  addArrayItem('interests', {
                    id: generateId('int'),
                    name: '',
                    keywords: [],
                  } satisfies InterestItem)
                }
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Interest
              </button>
            </div>
            {profile.interests.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.name || 'New Interest'}
                  index={idx}
                  total={profile.interests.length}
                  onMoveUp={() => moveArrayItem('interests', idx, -1)}
                  onMoveDown={() => moveArrayItem('interests', idx, 1)}
                  onDelete={() => removeArrayItem('interests', idx)}
                />
                <div className="space-y-3">
                  <div>
                    <label className={LABEL_CLS}>Interest Area</label>
                    <input
                      type="text"
                      className={INPUT_CLS}
                      value={item.name}
                      onChange={(e) => updateArrayItem('interests', idx, { name: e.target.value })}
                    />
                  </div>
                  <CommaListInput
                    label="Keywords"
                    values={item.keywords}
                    onChange={(keywords) => updateArrayItem('interests', idx, { keywords })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ================= REFERENCES ================= */}
        {activeTab === 'references' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  References ({profile.references.length})
                </h3>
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
                className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-3.5 w-3.5" /> Add Reference
              </button>
            </div>
            {profile.references.map((item, idx) => (
              <div key={item.id} className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                <ItemCardHeader
                  title={item.name || 'New Reference'}
                  subtitle={item.affiliation}
                  index={idx}
                  total={profile.references.length}
                  onMoveUp={() => moveArrayItem('references', idx, -1)}
                  onMoveDown={() => moveArrayItem('references', idx, 1)}
                  onDelete={() => removeArrayItem('references', idx)}
                />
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
                        updateArrayItem('references', idx, { email: e.target.value || undefined })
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
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ================= JSON RESUME IMPORT MODAL ================= */}
      {showJsonModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl rounded-xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <FileJson className="h-4 w-4 text-indigo-600" />
                <h3 className="font-editorial text-lg font-semibold text-stone-900">
                  Import JSON Resume
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <p className="text-xs text-stone-600">
                Upload a <span className="font-code">.json</span> file or paste standard JSON Resume v1.0.0 data (including optional <span className="font-code">x-vibefolio</span> academic sections).
              </p>
              <div className="flex items-center gap-2">
                <input
                  ref={jsonFileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleJsonFileUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => jsonFileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100"
                >
                  <Upload className="h-3.5 w-3.5" /> Choose .json file
                </button>
              </div>
              <textarea
                rows={10}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder='{"basics": {"name": "..."}, "work": [...]}'
                className={INPUT_CLS + ' font-code text-xs'}
              />
              {jsonError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
                >
                  {jsonError}
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!jsonInput.trim()}
                onClick={handleConfirmJsonImport}
                className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                Import &amp; Commit Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================= BIBTEX IMPORT / EXPORT MODAL ================= */}
      {showBibtexModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/40 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-2xl rounded-xl border border-stone-200 bg-white shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-indigo-600" />
                <h3 className="font-editorial text-lg font-semibold text-stone-900">
                  BibTeX Publications Manager
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowBibtexModal(false)}
                className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="border-b border-stone-200 bg-stone-50 px-5 py-2 flex gap-2">
              <button
                type="button"
                onClick={() => setBibtexMode('import')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  bibtexMode === 'import'
                    ? 'bg-slate-900 text-white'
                    : 'text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                Import BibTeX
              </button>
              <button
                type="button"
                onClick={() => setBibtexMode('export')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  bibtexMode === 'export'
                    ? 'bg-slate-900 text-white'
                    : 'text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                Export BibTeX ({profile.publications.length})
              </button>
            </div>

            {bibtexMode === 'import' ? (
              <>
                <div className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-stone-600">
                      Paste one or more BibTeX entries or upload a <span className="font-code">.bib</span> file.
                    </p>
                    <div>
                      <input
                        ref={bibFileInputRef}
                        type="file"
                        accept=".bib,.txt"
                        onChange={handleBibFileUpload}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => bibFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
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
                        Parsed {parsedBibtexPreview.length} publication(s):
                      </p>
                      <ul className="space-y-1 text-xs text-emerald-800 max-h-28 overflow-y-auto">
                        {parsedBibtexPreview.map((p) => (
                          <li key={p.id} className="truncate">
                            • <span className="font-medium">{p.title}</span> ({p.venue || p.type},{' '}
                            {p.date || 'n.d.'})
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
                  <button
                    type="button"
                    onClick={() => setShowBibtexModal(false)}
                    className="rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Cancel
                  </button>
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
                    className="rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    Append ({parsedBibtexPreview.length})
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="p-5 space-y-3">
                  <textarea
                    readOnly
                    rows={11}
                    value={exportedBibtex || '% No publications in profile yet.'}
                    className={INPUT_CLS + ' font-code text-xs bg-stone-50'}
                  />
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3">
                  <button
                    type="button"
                    disabled={!exportedBibtex}
                    onClick={() => {
                      navigator.clipboard?.writeText(exportedBibtex);
                      setBibtexCopied(true);
                      setTimeout(() => setBibtexCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Copy className="h-3.5 w-3.5" /> {bibtexCopied ? 'Copied!' : 'Copy BibTeX'}
                  </button>
                  <button
                    type="button"
                    disabled={!exportedBibtex}
                    onClick={() =>
                      downloadTextFile('publications.bib', exportedBibtex, 'application/x-bibtex')
                    }
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" /> Download .bib
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default ProfileEditor;
