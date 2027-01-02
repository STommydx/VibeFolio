import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowRight,
  BookOpen,
  Download,
  FileJson,
  FileUp,
  GitFork,
  MoreHorizontal,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CareerProfile,
  LocaleCode,
  ResumeBranch,
  ShareLink,
  TemplateArchetype,
  TemplateDefinition,
} from '../../types/career';
import { AppLink } from '../../lib/router';
import { exportJsonResume, importJsonResume, parseBibtex } from '../../lib/importers';
import { LOCALE_LABELS } from '../../lib/locales';
import { Modal } from '../layout/Drawer';

export type HubImportApplyPayload =
  | {
      mode: 'existing';
      branchId: string;
      profile: CareerProfile;
      commitMsg: string;
    }
  | {
      mode: 'new';
      sourceBranchId: string;
      slug: string;
      name: string;
      profile: CareerProfile;
      commitMsg: string;
    };

export interface ResumesHubPageProps {
  user: User | null;
  branches: ResumeBranch[];
  shareLinks: ShareLink[];
  allTemplates: TemplateDefinition[];
  onForkBranch: (
    source: ResumeBranch,
    slug: string,
    name: string,
    desc: string,
    locale?: LocaleCode
  ) => Promise<string | null>;
  onDeleteBranch: (branchId: string) => Promise<void>;
  onQuickShare: (branchId: string) => void;
  onApplyImportedProfile: (payload: HubImportApplyPayload) => Promise<void>;
  onNavigate: (path: string) => void;
  renderAiImportPane: (helpers: { onApplyParsed: (profile: CareerProfile) => void }) => ReactNode;
}

const LOCALE_BADGE: Record<LocaleCode, string> = {
  en: 'EN',
  'zh-Hans': '简中',
  'zh-Hant': '繁中',
  ja: '日本語',
  ko: '한국어',
};

function slugifyBranchName(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Recently';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * Quiet editorial miniature layout wire showing the branch's template archetype.
 */
function ArchetypeThumbnail({
  archetype,
  accentColor,
}: {
  archetype?: TemplateArchetype;
  accentColor: string;
}) {
  const safeAccent = accentColor || '#3730A3';

  if (archetype === 'modern-sidebar' || archetype === 'split-header') {
    return (
      <div className="h-16 rounded-md bg-stone-50 border border-stone-200/80 p-2.5 flex gap-2.5 overflow-hidden">
        <div
          className="w-10 shrink-0 rounded-xs opacity-15"
          style={{ backgroundColor: safeAccent }}
        />
        <div className="flex-1 space-y-1.5 py-0.5">
          <div className="h-2 w-24 rounded-xs bg-stone-800/75" />
          <div className="h-1.5 w-full rounded-xs bg-stone-300/90" />
          <div className="h-1.5 w-4/5 rounded-xs bg-stone-200" />
          <div className="h-1.5 w-3/5 rounded-xs bg-stone-200" />
        </div>
      </div>
    );
  }

  if (archetype === 'swiss-grid' || archetype === 'cjk-bilingual') {
    return (
      <div className="h-16 rounded-md bg-stone-50 border border-stone-200/80 p-2.5 flex flex-col justify-between overflow-hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="h-2 w-28 rounded-xs bg-stone-800/80" />
          <div
            className="h-1.5 w-10 rounded-xs opacity-70"
            style={{ backgroundColor: safeAccent }}
          />
        </div>
        <div className="grid grid-cols-3 gap-2">
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-xs bg-stone-300" />
            <div className="h-1.5 w-2/3 rounded-xs bg-stone-200" />
          </div>
          <div className="col-span-2 space-y-1">
            <div className="h-1.5 w-full rounded-xs bg-stone-300/80" />
            <div className="h-1.5 w-5/6 rounded-xs bg-stone-200" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-16 rounded-md bg-stone-50 border border-stone-200/80 p-2.5 flex flex-col justify-between overflow-hidden">
      <div className="space-y-1">
        <div className="flex items-center gap-2">
          <div className="h-2 w-28 rounded-xs bg-stone-800/80" />
          <div
            className="h-1.5 w-8 rounded-xs opacity-75"
            style={{ backgroundColor: safeAccent }}
          />
        </div>
        <div className="h-px w-full bg-stone-200" />
      </div>
      <div className="space-y-1">
        <div className="h-1.5 w-full rounded-xs bg-stone-300/85" />
        <div className="h-1.5 w-4/5 rounded-xs bg-stone-200" />
      </div>
    </div>
  );
}

export function ResumesHubPage({
  user,
  branches,
  shareLinks,
  allTemplates,
  onForkBranch,
  onDeleteBranch,
  onQuickShare,
  onApplyImportedProfile,
  onNavigate,
  renderAiImportPane,
}: ResumesHubPageProps) {
  const [playgroundNoticeDismissed, setPlaygroundNoticeDismissed] = useState(false);

  // Card `⋯` overflow menu state
  const [openMenuBranchId, setOpenMenuBranchId] = useState<string | null>(null);
  const [confirmDeleteBranchId, setConfirmDeleteBranchId] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  // Fork / New Branch modal state
  const [forkModalOpen, setForkModalOpen] = useState(false);
  const [forkSourceId, setForkSourceId] = useState<string>('main');
  const [forkName, setForkName] = useState('');
  const [forkSlug, setForkSlug] = useState('');
  const [forkSlugEdited, setForkSlugEdited] = useState(false);
  const [forkDesc, setForkDesc] = useState('');
  const [forkLocale, setForkLocale] = useState<LocaleCode>('en');
  const [forkError, setForkError] = useState<string | null>(null);
  const [forkSubmitting, setForkSubmitting] = useState(false);

  // Import modal state
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importTab, setImportTab] = useState<'json' | 'bibtex' | 'ai'>('json');
  const [importTargetMode, setImportTargetMode] = useState<'existing' | 'new'>('existing');
  const [importTargetBranchId, setImportTargetBranchId] = useState<string>('main');
  const [importNewBranchName, setImportNewBranchName] = useState('Imported Resume');
  const [jsonInput, setJsonInput] = useState('');
  const [bibtexInput, setBibtexInput] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importSubmitting, setImportSubmitting] = useState(false);

  useEffect(() => {
    if (!openMenuBranchId) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenuBranchId(null);
        setConfirmDeleteBranchId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenMenuBranchId(null);
        setConfirmDeleteBranchId(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuBranchId]);

  const templateMap = useMemo(() => {
    const map = new Map<string, TemplateDefinition>();
    for (const tpl of allTemplates) {
      map.set(tpl.id, tpl);
    }
    return map;
  }, [allTemplates]);

  const activeShareCountByBranch = useMemo(() => {
    const counts = new Map<string, number>();
    const now = Date.now();
    for (const link of shareLinks) {
      if (link.revoked) continue;
      if (link.expiresAt && Date.parse(link.expiresAt) < now) continue;
      counts.set(link.branchId, (counts.get(link.branchId) ?? 0) + 1);
    }
    return counts;
  }, [shareLinks]);

  const mainBranch = useMemo(
    () => branches.find((b) => b.isMain || b.branchId === 'main') ?? branches[0],
    [branches]
  );

  const cjkSampleBranch = useMemo(
    () =>
      branches.find((b) => b.branchId === 'apac-bilingual-zh') ??
      branches.find((b) => b.locale !== 'en'),
    [branches]
  );

  const tailoredCount = Math.max(0, branches.length - 1);

  const openForkModal = (source?: ResumeBranch) => {
    const chosen = source ?? mainBranch;
    setForkSourceId(chosen?.branchId ?? 'main');
    setForkName('');
    setForkSlug('');
    setForkSlugEdited(false);
    setForkDesc('');
    setForkLocale(chosen?.locale ?? 'en');
    setForkError(null);
    setForkModalOpen(true);
  };

  const handleForkSubmit = async () => {
    setForkError(null);
    const source = branches.find((b) => b.branchId === forkSourceId) ?? mainBranch;
    if (!source) {
      setForkError('Please select a source branch to fork from.');
      return;
    }
    const cleanName = forkName.trim();
    const cleanSlug = slugifyBranchName(forkSlug || cleanName);
    if (!cleanName) {
      setForkError('Please enter a title for the new resume branch.');
      return;
    }
    if (!cleanSlug || cleanSlug === 'main') {
      setForkError('Branch slug must be a valid identifier other than "main".');
      return;
    }
    if (branches.some((b) => b.branchId === cleanSlug)) {
      setForkError(`A branch with slug "${cleanSlug}" already exists.`);
      return;
    }
    setForkSubmitting(true);
    try {
      const createdId = await onForkBranch(source, cleanSlug, cleanName, forkDesc.trim(), forkLocale);
      setForkModalOpen(false);
      if (createdId) {
        onNavigate(`/editor/${encodeURIComponent(createdId)}`);
      }
    } catch (err: unknown) {
      setForkError(err instanceof Error ? err.message : 'Unable to create branch.');
    } finally {
      setForkSubmitting(false);
    }
  };

  const openImportModal = () => {
    setImportTab('json');
    setImportTargetMode('existing');
    setImportTargetBranchId(mainBranch?.branchId ?? branches[0]?.branchId ?? 'main');
    setImportNewBranchName('Imported Resume');
    setJsonInput('');
    setBibtexInput('');
    setImportError(null);
    setImportModalOpen(true);
  };

  const buildUniqueSlug = (baseLabel: string): string => {
    const base = slugifyBranchName(baseLabel) || 'imported-resume';
    const safeBase = base === 'main' ? 'imported-resume' : base;
    if (!branches.some((b) => b.branchId === safeBase)) return safeBase;
    let idx = 2;
    while (branches.some((b) => b.branchId === `${safeBase}-${idx}`)) {
      idx += 1;
    }
    return `${safeBase}-${idx}`;
  };

  const applyImportedProfileToTarget = async (nextProfile: CareerProfile, commitMsg: string) => {
    setImportError(null);
    setImportSubmitting(true);
    try {
      if (importTargetMode === 'existing') {
        const targetId =
          branches.find((b) => b.branchId === importTargetBranchId)?.branchId ??
          mainBranch?.branchId ??
          'main';
        await onApplyImportedProfile({
          mode: 'existing',
          branchId: targetId,
          profile: nextProfile,
          commitMsg,
        });
        setImportModalOpen(false);
      } else {
        const name = importNewBranchName.trim() || 'Imported Resume';
        const slug = buildUniqueSlug(name);
        await onApplyImportedProfile({
          mode: 'new',
          sourceBranchId: mainBranch?.branchId ?? 'main',
          slug,
          name,
          profile: nextProfile,
          commitMsg,
        });
        setImportModalOpen(false);
      }
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Unable to apply imported profile.');
    } finally {
      setImportSubmitting(false);
    }
  };

  const handleJsonFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonInput(reader.result);
        setImportError(null);
      }
    };
    reader.readAsText(file);
  };

  const handleBibtexFileUpload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setBibtexInput(reader.result);
        setImportError(null);
      }
    };
    reader.readAsText(file);
  };

  const handleImportJsonSubmit = async () => {
    setImportError(null);
    if (!jsonInput.trim()) {
      setImportError('Paste a JSON Resume document or upload a .json file first.');
      return;
    }
    try {
      const parsed = importJsonResume(jsonInput);
      await applyImportedProfileToTarget(parsed, 'Imported JSON Resume');
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : 'Could not parse JSON Resume.');
    }
  };

  const parsedBibtexPreview = useMemo(() => {
    if (!bibtexInput.trim()) return [];
    try {
      return parseBibtex(bibtexInput);
    } catch {
      return [];
    }
  }, [bibtexInput]);

  const handleImportBibtexSubmit = async () => {
    setImportError(null);
    const entries = parseBibtex(bibtexInput);
    if (entries.length === 0) {
      setImportError('No valid BibTeX entries found. Ensure each entry starts with @article{... or @inproceedings{...');
      return;
    }
    const baseBranch =
      importTargetMode === 'existing'
        ? branches.find((b) => b.branchId === importTargetBranchId) ?? mainBranch
        : mainBranch;
    if (!baseBranch) return;

    const merged: CareerProfile = {
      ...baseBranch.data,
      publications: [...entries, ...baseBranch.data.publications],
    };
    await applyImportedProfileToTarget(
      merged,
      `Imported ${entries.length} publication${entries.length === 1 ? '' : 's'} from BibTeX`
    );
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8">
      {/* Pre-Sign-In Playground Editorial Notice */}
      {!user && !playgroundNoticeDismissed && (
        <div className="mb-6 rounded-lg border border-stone-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-[#3730A3] shrink-0 mt-0.5 sm:mt-0" />
            <p className="text-[13px] text-stone-700 leading-relaxed">
              Explore with a sample multilingual profile — edit live, switch across 20 Typst &amp;
              LaTeX layouts, and sign in when ready to save or share.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0 ml-auto sm:ml-0">
            {cjkSampleBranch && (
              <AppLink
                to={`/editor/${encodeURIComponent(cjkSampleBranch.branchId)}`}
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#3730A3] hover:text-[#312E81] whitespace-nowrap"
              >
                <span>Open Bilingual CJK Sample</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </AppLink>
            )}
            <button
              type="button"
              onClick={() => setPlaygroundNoticeDismissed(true)}
              aria-label="Dismiss sample workspace notice"
              className="p-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Calm Editorial Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-stone-200">
        <div>
          <h1 className="font-editorial text-[28px] leading-[34px] font-semibold tracking-[-0.02em] text-stone-900">
            Resumes
          </h1>
          <p className="mt-1 text-sm text-stone-600 tabular-nums">
            1 master profile · {tailoredCount} tailored{' '}
            {tailoredCount === 1 ? 'variant' : 'variants'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openImportModal}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md text-[13px] font-medium border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 hover:border-stone-400 transition-colors"
          >
            <FileUp className="w-3.5 h-3.5 text-stone-600" />
            <span>Import</span>
          </button>

          {/* Single Primary CTA on Resumes Hub */}
          <button
            type="button"
            onClick={() => openForkModal(mainBranch)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md text-[13px] font-medium bg-[#3730A3] hover:bg-[#312E81] text-white transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New Branch</span>
          </button>
        </div>
      </div>

      {/* 3-Column Branch Document Card Grid */}
      <section aria-label="Your resume branches" className="mt-6">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {branches.map((branch) => {
            const tpl = templateMap.get(branch.templateId);
            const activeShares = activeShareCountByBranch.get(branch.branchId) ?? 0;
            const editorUrl = `/editor/${encodeURIComponent(branch.branchId)}`;
            const isMenuOpen = openMenuBranchId === branch.branchId;
            const isConfirmingDelete = confirmDeleteBranchId === branch.branchId;

            return (
              <article
                key={branch.branchId}
                className="bg-white border border-stone-200 hover:border-stone-300 rounded-lg p-5 flex flex-col justify-between transition-colors"
              >
                {/* Top clickable AppLink — zero nested interactive elements */}
                <AppLink
                  to={editorUrl}
                  className="block group rounded-md focus-visible:outline-none"
                >
                  <div className="relative">
                    <ArchetypeThumbnail
                      archetype={tpl?.archetype}
                      accentColor={branch.designTokens.accentColor}
                    />
                    {tpl && (
                      <span className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-stone-600">
                        <span className="truncate max-w-[180px]">{tpl.name}</span>
                        <span aria-hidden="true" className="text-stone-300">
                          ·
                        </span>
                        <span className="uppercase tracking-wider text-[10px] text-stone-500">
                          {tpl.engine}
                        </span>
                      </span>
                    )}
                  </div>

                  <div className="mt-3">
                    <h2 className="font-editorial text-[18px] leading-[24px] font-semibold tracking-[-0.01em] text-stone-900 group-hover:text-[#3730A3] transition-colors">
                      {branch.name}
                    </h2>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <span className="font-code text-[11px] text-stone-700 bg-stone-100 px-1.5 py-0.5 rounded">
                        {branch.branchId}
                      </span>
                      <span className="text-[11px] font-medium text-stone-600 bg-stone-100 px-1.5 py-0.5 rounded">
                        {LOCALE_BADGE[branch.locale]}
                      </span>
                      {branch.isMain && (
                        <span className="text-[11px] font-medium text-[#3730A3] bg-indigo-50 border border-indigo-200/80 px-1.5 py-0.5 rounded">
                          Master
                        </span>
                      )}
                    </div>

                    {branch.description && (
                      <p className="mt-2 text-xs text-stone-600 line-clamp-2 leading-relaxed">
                        {branch.description}
                      </p>
                    )}

                    <p className="mt-3 text-xs text-stone-500 tabular-nums">
                      Updated {formatRelativeTime(branch.updatedAt)}
                      {activeShares > 0 && (
                        <>
                          {' '}
                          · {activeShares} active {activeShares === 1 ? 'share' : 'shares'}
                        </>
                      )}
                    </p>
                  </div>
                </AppLink>

                {/* Sibling Footer Row: Open Editor link + ⋯ menu button */}
                <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                  <AppLink
                    to={editorUrl}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[#3730A3] hover:text-[#312E81] py-1"
                  >
                    <span>Open Editor</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </AppLink>

                  <div
                    ref={isMenuOpen ? menuContainerRef : undefined}
                    className="relative"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteBranchId(null);
                        setOpenMenuBranchId((curr) =>
                          curr === branch.branchId ? null : branch.branchId
                        );
                      }}
                      aria-label={`Actions for ${branch.name}`}
                      aria-expanded={isMenuOpen}
                      aria-haspopup="menu"
                      className="inline-flex items-center justify-center w-8 h-8 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>

                    {isMenuOpen && (
                      <div
                        role="menu"
                        className="absolute right-0 bottom-full mb-1.5 w-48 rounded-xl border border-stone-200 bg-white shadow-xl py-1.5 z-40"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuBranchId(null);
                            openForkModal(branch);
                          }}
                          className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 hover:text-stone-900 text-left"
                        >
                          <GitFork className="w-3.5 h-3.5 text-stone-500" />
                          <span>Fork branch</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuBranchId(null);
                            onQuickShare(branch.branchId);
                          }}
                          className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 hover:text-stone-900 text-left"
                        >
                          <Share2 className="w-3.5 h-3.5 text-stone-500" />
                          <span>Quick Share</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOpenMenuBranchId(null);
                            downloadJsonFile(
                              `${branch.branchId}-resume.json`,
                              exportJsonResume(branch.data)
                            );
                          }}
                          className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 hover:text-stone-900 text-left"
                        >
                          <Download className="w-3.5 h-3.5 text-stone-500" />
                          <span>Export JSON</span>
                        </button>

                        {!branch.isMain && branch.branchId !== 'main' && (
                          <div className="mt-1 pt-1 border-t border-stone-100">
                            {isConfirmingDelete ? (
                              <div className="px-3 py-1.5 space-y-1.5">
                                <p className="text-[11px] font-medium text-red-700">
                                  Delete "{branch.branchId}"?
                                </p>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuBranchId(null);
                                      setConfirmDeleteBranchId(null);
                                      void onDeleteBranch(branch.branchId);
                                    }}
                                    className="flex-1 px-2 py-1 rounded text-xs font-medium bg-red-700 text-white hover:bg-red-800"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteBranchId(null)}
                                    className="flex-1 px-2 py-1 rounded text-xs font-medium border border-stone-200 text-stone-700 hover:bg-stone-50"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => setConfirmDeleteBranchId(branch.branchId)}
                                className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-red-700 hover:bg-red-50 text-left"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete branch</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Modal 1: Create / Fork Resume Branch */}
      <Modal
        open={forkModalOpen}
        title="New Resume Branch"
        subtitle="Fork an existing resume to tailor content, layout, or language without altering your master profile."
        maxWidth="md"
        onClose={() => setForkModalOpen(false)}
      >
        <div className="space-y-4">
          {forkError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {forkError}
            </div>
          )}

          <div>
            <label
              htmlFor="hub-fork-source"
              className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
            >
              Source Branch
            </label>
            <select
              id="hub-fork-source"
              value={forkSourceId}
              onChange={(e) => {
                const nextId = e.target.value;
                setForkSourceId(nextId);
                const found = branches.find((b) => b.branchId === nextId);
                if (found) setForkLocale(found.locale);
              }}
              className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900"
            >
              {branches.map((b) => (
                <option key={b.branchId} value={b.branchId}>
                  {b.name} ({b.branchId})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="hub-fork-name"
              className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
            >
              Branch Title
            </label>
            <input
              id="hub-fork-name"
              type="text"
              value={forkName}
              onChange={(e) => {
                const val = e.target.value;
                setForkName(val);
                if (!forkSlugEdited) {
                  setForkSlug(slugifyBranchName(val));
                }
              }}
              placeholder="e.g. Staff Systems Engineer — 2026"
              className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="hub-fork-slug"
                className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
              >
                Branch Slug
              </label>
              <input
                id="hub-fork-slug"
                type="text"
                value={forkSlug}
                onChange={(e) => {
                  setForkSlugEdited(true);
                  setForkSlug(e.target.value);
                }}
                placeholder="staff-systems-2026"
                className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 font-code text-xs text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div>
              <label
                htmlFor="hub-fork-locale"
                className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
              >
                Document Language
              </label>
              <select
                id="hub-fork-locale"
                value={forkLocale}
                onChange={(e) => setForkLocale(e.target.value as LocaleCode)}
                className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900"
              >
                {(Object.keys(LOCALE_LABELS) as LocaleCode[]).map((code) => (
                  <option key={code} value={code}>
                    {LOCALE_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="hub-fork-desc"
              className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
            >
              Role / Purpose Note (optional)
            </label>
            <input
              id="hub-fork-desc"
              type="text"
              value={forkDesc}
              onChange={(e) => setForkDesc(e.target.value)}
              placeholder="Concise 1-page industry resume focusing on distributed systems"
              className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setForkModalOpen(false)}
              className="h-9 px-3.5 rounded-md text-[13px] font-medium border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={forkSubmitting}
              onClick={() => void handleForkSubmit()}
              className="h-9 px-4 rounded-md text-[13px] font-medium bg-[#3730A3] hover:bg-[#312E81] text-white disabled:opacity-60 transition-colors"
            >
              {forkSubmitting ? 'Creating…' : 'Create Branch'}
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal 2: Hub Import Modal (JSON Resume | BibTeX | AI PDF/Text Parse slot) */}
      <Modal
        open={importModalOpen}
        title="Import Resume or Publications"
        subtitle="Bring in an existing JSON Resume, BibTeX bibliography, or parse a PDF/text resume with AI."
        maxWidth="lg"
        onClose={() => setImportModalOpen(false)}
      >
        <div className="space-y-5">
          {/* Destination Target Selector */}
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-3.5 space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              Destination Branch
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-start gap-2.5 rounded-md border border-stone-200 bg-white px-3 py-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="hub-import-target"
                  checked={importTargetMode === 'existing'}
                  onChange={() => setImportTargetMode('existing')}
                  className="mt-0.5 accent-[#3730A3]"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-stone-900">
                    Update existing branch
                  </span>
                  {importTargetMode === 'existing' && (
                    <select
                      aria-label="Target existing branch"
                      value={importTargetBranchId}
                      onChange={(e) => setImportTargetBranchId(e.target.value)}
                      className="mt-2 w-full h-8 rounded-md border border-stone-300 bg-white px-2 text-xs text-stone-900"
                    >
                      {branches.map((b) => (
                        <option key={b.branchId} value={b.branchId}>
                          {b.name} ({b.branchId})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </label>

              <label className="flex items-start gap-2.5 rounded-md border border-stone-200 bg-white px-3 py-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="hub-import-target"
                  checked={importTargetMode === 'new'}
                  onChange={() => setImportTargetMode('new')}
                  className="mt-0.5 accent-[#3730A3]"
                />
                <div className="min-w-0 flex-1">
                  <span className="block text-xs font-medium text-stone-900">
                    Create new tailored branch
                  </span>
                  {importTargetMode === 'new' && (
                    <input
                      type="text"
                      aria-label="New branch title"
                      value={importNewBranchName}
                      onChange={(e) => setImportNewBranchName(e.target.value)}
                      placeholder="Imported Resume"
                      className="mt-2 w-full h-8 rounded-md border border-stone-300 bg-white px-2.5 text-xs text-stone-900 placeholder:text-stone-400"
                    />
                  )}
                </div>
              </label>
            </div>
          </div>

          {/* Source Format Segmented Switcher */}
          <div
            role="tablist"
            aria-label="Import format"
            className="inline-flex rounded-lg border border-stone-200 bg-stone-100 p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={importTab === 'json'}
              onClick={() => {
                setImportTab('json');
                setImportError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                importTab === 'json'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <FileJson className="w-3.5 h-3.5" />
              <span>JSON Resume</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={importTab === 'bibtex'}
              onClick={() => {
                setImportTab('bibtex');
                setImportError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                importTab === 'bibtex'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>BibTeX</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={importTab === 'ai'}
              onClick={() => {
                setImportTab('ai');
                setImportError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                importTab === 'ai'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI PDF / Text Parse</span>
            </button>
          </div>

          {importError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
            >
              {importError}
            </div>
          )}

          {/* Tab 1: JSON Resume */}
          {importTab === 'json' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hub-json-input"
                  className="text-xs font-medium text-stone-700"
                >
                  Paste JSON Resume v1.0 or VibeFolio export
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Upload .json</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    onChange={handleJsonFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                id="hub-json-input"
                rows={8}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder='{"basics": {"name": "Alex Rivera", "label": "Staff Engineer", ...}}'
                className="w-full rounded-md border border-stone-300 bg-white p-3 font-code text-xs text-stone-900 placeholder:text-stone-400"
              />
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="h-9 px-3.5 rounded-md text-[13px] font-medium border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importSubmitting}
                  onClick={() => void handleImportJsonSubmit()}
                  className="h-9 px-4 rounded-md text-[13px] font-medium bg-[#3730A3] hover:bg-[#312E81] text-white disabled:opacity-60"
                >
                  {importSubmitting ? 'Importing…' : 'Import JSON Resume'}
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: BibTeX */}
          {importTab === 'bibtex' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="hub-bibtex-input"
                  className="text-xs font-medium text-stone-700"
                >
                  Paste BibTeX entries to append to Publications
                </label>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer">
                  <FileUp className="w-3.5 h-3.5" />
                  <span>Upload .bib</span>
                  <input
                    type="file"
                    accept=".bib,.txt,text/plain"
                    onChange={handleBibtexFileUpload}
                    className="sr-only"
                  />
                </label>
              </div>
              <textarea
                id="hub-bibtex-input"
                rows={8}
                value={bibtexInput}
                onChange={(e) => setBibtexInput(e.target.value)}
                placeholder={'@inproceedings{chen2025raft,\n  title = {Deterministic Replicated State Machines},\n  author = {Chen, Linnea and Rostova, Elena},\n  booktitle = {SOSP},\n  year = {2025}\n}'}
                className="w-full rounded-md border border-stone-300 bg-white p-3 font-code text-xs text-stone-900 placeholder:text-stone-400"
              />
              {parsedBibtexPreview.length > 0 && (
                <p className="text-xs font-medium text-emerald-700">
                  Detected {parsedBibtexPreview.length} publication{' '}
                  {parsedBibtexPreview.length === 1 ? 'entry' : 'entries'} ready to append.
                </p>
              )}
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="h-9 px-3.5 rounded-md text-[13px] font-medium border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importSubmitting}
                  onClick={() => void handleImportBibtexSubmit()}
                  className="h-9 px-4 rounded-md text-[13px] font-medium bg-[#3730A3] hover:bg-[#312E81] text-white disabled:opacity-60"
                >
                  {importSubmitting ? 'Importing…' : 'Import Publications'}
                </button>
              </div>
            </div>
          )}

          {/* Tab 3: AI PDF / Text Parse (decoupled render slot from App.tsx) */}
          {importTab === 'ai' && (
            <div>
              {renderAiImportPane({
                onApplyParsed: (parsedProfile) => {
                  void applyImportedProfileToTarget(parsedProfile, 'Imported AI-parsed resume');
                },
              })}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
