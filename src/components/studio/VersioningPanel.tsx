import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Diff,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Maximize2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BranchCommit,
  CareerProfile,
  ItemDiffEntry,
  PullCandidate,
  ResumeBranch,
  SectionKey,
} from '../../types/career';
import {
  applySelectivePull,
  computePullCandidates,
  diffProfiles,
} from '../../lib/versioning';

export interface VersioningPanelProps {
  branches: ResumeBranch[];
  activeBranch: ResumeBranch;
  commits: BranchCommit[];
  onSelectBranch: (branchId: string) => void;
  onForkBranch: (source: ResumeBranch, slug: string, name: string, desc: string) => void;
  onCommitSnapshot: (message: string) => void;
  onApplyPull: (nextData: CareerProfile, summary: string) => void;
  onDeleteBranch?: (branchId: string) => void;
  /** Slim drawer mode (default true) omits duplicate Branch cards/Fork form since Hub & Top Bar own them */
  drawerMode?: boolean;
}

const SECTION_LABELS: Record<SectionKey, string> = {
  basics: 'Basics',
  work: 'Experience',
  education: 'Education',
  projects: 'Projects',
  skills: 'Skills',
  publications: 'Publications',
  grants: 'Grants',
  teaching: 'Teaching',
  talks: 'Talks',
  patents: 'Patents',
  service: 'Service',
  advising: 'Advising',
  awards: 'Awards',
  certificates: 'Certificates',
  volunteer: 'Volunteer',
  languages: 'Languages',
  interests: 'Interests',
  references: 'References',
};

const INPUT_CLS =
  'w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#3730A3] focus:outline-none focus:ring-2 focus:ring-[#3730A3]/15 transition';

function shortSha(id: string): string {
  if (!id) return '0000000';
  const cleaned = id.replace(/^cmt-/, '');
  return cleaned.slice(0, 7);
}

function formatTimestamp(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function slugifyBranch(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function humanizeFieldKey(key: string): string {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
    .trim();
}

function formatReadableValue(val: unknown): Array<{ label?: string; text: string }> {
  if (val === undefined || val === null || val === '') {
    return [{ text: '—' }];
  }
  if (typeof val === 'string') {
    return [{ text: val }];
  }
  if (typeof val === 'number' || typeof val === 'boolean') {
    return [{ text: String(val) }];
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return [{ text: 'None' }];
    if (val.every((x) => typeof x === 'string')) {
      return [{ text: (val as string[]).map((s) => `• ${s}`).join('\n') }];
    }
    return [{ text: JSON.stringify(val, null, 2) }];
  }
  if (typeof val === 'object') {
    const rows: Array<{ label?: string; text: string }> = [];
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === 'id' || v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) {
        if (v.length === 0) continue;
        const text = v.every((x) => typeof x === 'string')
          ? (v as string[]).map((s) => `• ${s}`).join('\n')
          : JSON.stringify(v);
        rows.push({ label: humanizeFieldKey(k), text });
      } else if (typeof v === 'object') {
        const subPairs = Object.entries(v as Record<string, unknown>)
          .filter(([, sv]) => sv !== undefined && sv !== null && sv !== '')
          .map(([sk, sv]) => `${humanizeFieldKey(sk)}: ${String(sv)}`)
          .join(', ');
        if (subPairs) rows.push({ label: humanizeFieldKey(k), text: subPairs });
      } else {
        rows.push({ label: humanizeFieldKey(k), text: String(v) });
      }
    }
    return rows.length > 0 ? rows : [{ text: 'Empty entry' }];
  }
  return [{ text: String(val) }];
}

function ReadableValueBlock({ value }: { value: unknown }) {
  const rows = formatReadableValue(value);
  return (
    <div className="space-y-1.5 text-xs leading-relaxed text-stone-800">
      {rows.map((row, idx) => (
        <div key={idx}>
          {row.label && (
            <span className="font-medium text-stone-600">{row.label}: </span>
          )}
          <span className="whitespace-pre-wrap break-words">{row.text}</span>
        </div>
      ))}
    </div>
  );
}

function candidateKey(c: Pick<PullCandidate, 'section' | 'itemId'>): string {
  return `${c.section}::${c.itemId}`;
}

export function VersioningPanel({
  branches,
  activeBranch,
  commits,
  onSelectBranch,
  onForkBranch,
  onCommitSnapshot,
  onApplyPull,
  onDeleteBranch,
  drawerMode = true,
}: VersioningPanelProps) {
  const [activeSegment, setActiveSegment] = useState<'snapshots' | 'compare' | 'pull'>('snapshots');

  // Optional Fork form state
  const [showForkForm, setShowForkForm] = useState(false);
  const [forkSourceId, setForkSourceId] = useState(activeBranch.branchId);
  const [forkName, setForkName] = useState('');
  const [forkSlug, setForkSlug] = useState('');
  const [forkDesc, setForkDesc] = useState('');
  const [forkError, setForkError] = useState<string | null>(null);

  // Branch delete confirmation (only used when drawerMode is false)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Snapshot message
  const [commitMessage, setCommitMessage] = useState('');

  // Diff explorer state
  const [diffMode, setDiffMode] = useState<'vs-main' | 'commits'>('vs-main');
  const [showAllBranchesHistory, setShowAllBranchesHistory] = useState(false);
  const [baseCommitId, setBaseCommitId] = useState<string>('');
  const [targetCommitId, setTargetCommitId] = useState<string>('');
  const [expandedDiffKeys, setExpandedDiffKeys] = useState<Record<string, boolean>>({});
  const [wideDiffEntry, setWideDiffEntry] = useState<ItemDiffEntry | null>(null);

  // Selective pull state
  const [selectedPullKeys, setSelectedPullKeys] = useState<Record<string, boolean>>({});
  const [expandedPullKeys, setExpandedPullKeys] = useState<Record<string, boolean>>({});
  const [pullSuccessNotice, setPullSuccessNotice] = useState<string | null>(null);

  // Close wide diff modal on Esc
  useEffect(() => {
    if (!wideDiffEntry) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setWideDiffEntry(null);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wideDiffEntry]);

  const mainBranch = useMemo(
    () => branches.find((b) => b.isMain) ?? branches[0],
    [branches]
  );

  const sortedCommits = useMemo(
    () => [...commits].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [commits]
  );

  const activeBranchCommits = useMemo(
    () => sortedCommits.filter((c) => c.branchId === activeBranch.branchId),
    [sortedCommits, activeBranch.branchId]
  );

  const displayedHistory = showAllBranchesHistory ? sortedCommits : activeBranchCommits;

  const effectiveTargetCommit = useMemo(() => {
    if (targetCommitId) {
      const found = sortedCommits.find((c) => c.commitId === targetCommitId);
      if (found) return found;
    }
    return activeBranchCommits[0] ?? sortedCommits[0];
  }, [targetCommitId, sortedCommits, activeBranchCommits]);

  const effectiveBaseCommit = useMemo(() => {
    if (baseCommitId) {
      const found = sortedCommits.find((c) => c.commitId === baseCommitId);
      if (found) return found;
    }
    if (effectiveTargetCommit?.parentCommitId) {
      const parent = sortedCommits.find(
        (c) => c.commitId === effectiveTargetCommit.parentCommitId
      );
      if (parent) return parent;
    }
    return activeBranchCommits[1] ?? sortedCommits[1] ?? effectiveTargetCommit;
  }, [baseCommitId, sortedCommits, activeBranchCommits, effectiveTargetCommit]);

  const diffEntries: ItemDiffEntry[] = useMemo(() => {
    if (diffMode === 'vs-main') {
      if (!mainBranch) return [];
      return diffProfiles(mainBranch.data, activeBranch.data);
    }
    if (!effectiveBaseCommit || !effectiveTargetCommit) return [];
    return diffProfiles(effectiveBaseCommit.data, effectiveTargetCommit.data);
  }, [diffMode, mainBranch, activeBranch.data, effectiveBaseCommit, effectiveTargetCommit]);

  const diffSummary = useMemo(() => {
    let added = 0;
    let modified = 0;
    let removed = 0;
    for (const d of diffEntries) {
      if (d.status === 'added') added++;
      else if (d.status === 'modified') modified++;
      else if (d.status === 'removed') removed++;
    }
    return { added, modified, removed };
  }, [diffEntries]);

  // Estimate fork ancestor profile for true 3-way conflict detection
  const forkBaseProfile = useMemo(() => {
    if (activeBranch.isMain || activeBranchCommits.length === 0) return undefined;
    const earliest = activeBranchCommits[activeBranchCommits.length - 1];
    if (earliest?.parentCommitId) {
      const parentCommit = sortedCommits.find(
        (c) => c.commitId === earliest.parentCommitId
      );
      if (parentCommit) return parentCommit.data;
    }
    return earliest?.data;
  }, [activeBranch.isMain, activeBranchCommits, sortedCommits]);

  const pullCandidates: PullCandidate[] = useMemo(() => {
    if (!mainBranch || activeBranch.isMain) return [];
    return computePullCandidates(mainBranch.data, activeBranch.data, forkBaseProfile);
  }, [mainBranch, activeBranch.isMain, activeBranch.data, forkBaseProfile]);

  const chosenPullCandidates = useMemo(
    () => pullCandidates.filter((c) => selectedPullKeys[candidateKey(c)]),
    [pullCandidates, selectedPullKeys]
  );

  function handleSubmitFork(e: React.FormEvent) {
    e.preventDefault();
    setForkError(null);
    const source = branches.find((b) => b.branchId === forkSourceId) ?? activeBranch;
    const computedSlug = slugifyBranch(forkSlug || forkName);
    if (!computedSlug || computedSlug === 'main') {
      setForkError('Please enter a valid branch slug other than "main".');
      return;
    }
    if (branches.some((b) => b.branchId === computedSlug)) {
      setForkError(`Branch "${computedSlug}" already exists.`);
      return;
    }
    onForkBranch(source, computedSlug, forkName.trim() || computedSlug, forkDesc.trim());
    setForkName('');
    setForkSlug('');
    setForkDesc('');
    setShowForkForm(false);
  }

  function handleCommit(e: React.FormEvent) {
    e.preventDefault();
    const msg = commitMessage.trim() || 'Save profile snapshot';
    onCommitSnapshot(msg);
    setCommitMessage('');
  }

  function handleQuickCompareCommit(cmt: BranchCommit) {
    setDiffMode('commits');
    setTargetCommitId(cmt.commitId);
    if (cmt.parentCommitId) {
      setBaseCommitId(cmt.parentCommitId);
    } else {
      const idx = sortedCommits.findIndex((c) => c.commitId === cmt.commitId);
      const prev = idx >= 0 ? sortedCommits[idx + 1] : undefined;
      setBaseCommitId(prev?.commitId ?? cmt.commitId);
    }
    setExpandedDiffKeys({});
    setActiveSegment('compare');
  }

  function togglePullKey(key: string) {
    setSelectedPullKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function selectSafePullCandidates() {
    const next: Record<string, boolean> = {};
    for (const c of pullCandidates) {
      if (c.changeType !== 'conflict') {
        next[candidateKey(c)] = true;
      }
    }
    setSelectedPullKeys(next);
  }

  function selectAllPullCandidates() {
    const next: Record<string, boolean> = {};
    for (const c of pullCandidates) {
      next[candidateKey(c)] = true;
    }
    setSelectedPullKeys(next);
  }

  function handleExecutePull() {
    if (!mainBranch || chosenPullCandidates.length === 0) return;
    const selectedPairs: Array<{ section: SectionKey; itemId: string }> =
      chosenPullCandidates.map((c) => ({
        section: c.section,
        itemId: c.itemId,
      }));
    const nextData = applySelectivePull(
      mainBranch.data,
      activeBranch.data,
      selectedPairs
    );
    const summary = `Pulled ${chosenPullCandidates.length} update${
      chosenPullCandidates.length > 1 ? 's' : ''
    } from master (${chosenPullCandidates
      .slice(0, 3)
      .map((c) => c.label)
      .join(', ')}${chosenPullCandidates.length > 3 ? '…' : ''})`;
    onApplyPull(nextData, summary);
    setSelectedPullKeys({});
    setPullSuccessNotice(summary);
    window.setTimeout(() => setPullSuccessNotice(null), 4000);
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-stone-50 text-stone-900">
      {/* Top Bar: Branch Context + Fork Trigger + 3-Segment Switcher */}
      <div className="shrink-0 border-b border-stone-200 bg-white px-4 py-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2">
            <GitBranch className="h-4 w-4 shrink-0 text-[#3730A3]" />
            <span className="truncate text-xs font-semibold text-stone-900">
              {activeBranch.name}
            </span>
            <span className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[11px] text-stone-600 shrink-0">
              {activeBranch.branchId}
            </span>
          </div>
          <button
            type="button"
            aria-expanded={showForkForm}
            onClick={() => {
              setForkSourceId(activeBranch.branchId);
              setForkError(null);
              setShowForkForm((s) => !s);
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-50 transition"
          >
            <Plus className="h-3.5 w-3.5" />
            Fork Branch
          </button>
        </div>

        {/* Collapsible Fork Form */}
        {showForkForm && (
          <form
            onSubmit={handleSubmitFork}
            className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-stone-900">
                Fork Tailored Branch
              </span>
              <button
                type="button"
                onClick={() => setShowForkForm(false)}
                className="text-xs text-stone-600 hover:text-stone-900"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-600 mb-1">
                  Source Branch
                </label>
                <select
                  value={forkSourceId}
                  onChange={(e) => setForkSourceId(e.target.value)}
                  className={INPUT_CLS}
                >
                  {branches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.name} ({b.branchId})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-600 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={forkName}
                  onChange={(e) => setForkName(e.target.value)}
                  placeholder="Staff Infra SWE"
                  className={INPUT_CLS}
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-600 mb-1">
                  Slug
                </label>
                <input
                  type="text"
                  value={forkSlug}
                  onChange={(e) => setForkSlug(e.target.value)}
                  placeholder={slugifyBranch(forkName) || 'swe-infra-2026'}
                  className={INPUT_CLS + ' font-code'}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium uppercase tracking-wider text-stone-600 mb-1">
                  Note (Optional)
                </label>
                <input
                  type="text"
                  value={forkDesc}
                  onChange={(e) => setForkDesc(e.target.value)}
                  placeholder="Focus on distributed systems & leadership"
                  className={INPUT_CLS}
                />
              </div>
            </div>
            {forkError && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {forkError}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-[#3730A3] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] transition"
              >
                <GitBranch className="h-3.5 w-3.5" /> Create Fork
              </button>
            </div>
          </form>
        )}

        {/* Optional Branch List ONLY when not in slim drawerMode */}
        {!drawerMode && (
          <div className="divide-y divide-stone-200 rounded-lg border border-stone-200 bg-white overflow-hidden">
            {branches.map((branch) => {
              const isActive = branch.branchId === activeBranch.branchId;
              const confirmingDelete = pendingDeleteId === branch.branchId;
              return (
                <div
                  key={branch.branchId}
                  className={`flex items-center justify-between gap-2 px-3 py-2 ${
                    isActive ? 'bg-indigo-50/50' : 'bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectBranch(branch.branchId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-semibold text-stone-900">
                        {branch.name}
                      </span>
                      <span className="font-code text-[10px] text-stone-500">
                        {branch.branchId}
                      </span>
                    </div>
                  </button>
                  {onDeleteBranch && !branch.isMain && (
                    <div className="shrink-0 flex items-center gap-1">
                      {confirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteBranch(branch.branchId);
                              setPendingDeleteId(null);
                            }}
                            className="rounded bg-red-700 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-red-800"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="rounded border border-stone-200 bg-white px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-50"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          title={`Delete branch ${branch.branchId}`}
                          onClick={() => setPendingDeleteId(branch.branchId)}
                          className="rounded p-1 text-stone-500 hover:bg-red-50 hover:text-red-700"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* 3-Segment Switcher */}
        <div
          role="tablist"
          aria-label="History and diff views"
          className="grid grid-cols-3 rounded-lg border border-stone-200 bg-stone-100 p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSegment === 'snapshots'}
            onClick={() => setActiveSegment('snapshots')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              activeSegment === 'snapshots'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span>Snapshots</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSegment === 'compare'}
            onClick={() => setActiveSegment('compare')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              activeSegment === 'compare'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Diff className="h-3.5 w-3.5 shrink-0" />
            <span>Compare</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSegment === 'pull'}
            onClick={() => setActiveSegment('pull')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              activeSegment === 'pull'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <GitPullRequest className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Pull</span>
            {!activeBranch.isMain && pullCandidates.length > 0 && (
              <span className="rounded-full bg-[#3730A3] px-1.5 py-0.2 font-code text-[10px] tabular-nums text-white">
                {pullCandidates.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ================= 1. SNAPSHOTS TIMELINE ================= */}
        {activeSegment === 'snapshots' && (
          <>
            <form onSubmit={handleCommit} className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <GitCommitHorizontal className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-500" />
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  placeholder="Snapshot note (e.g., Added latest paper)"
                  className={INPUT_CLS + ' pl-8'}
                />
              </div>
              <button
                type="submit"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#3730A3] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] transition"
              >
                Save Snapshot
              </button>
            </form>

            <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-3.5 py-2.5">
                <span className="text-xs font-semibold text-stone-900">
                  Timeline ({displayedHistory.length})
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAllBranchesHistory}
                    onChange={(e) => setShowAllBranchesHistory(e.target.checked)}
                    className="rounded border-stone-300 text-[#3730A3] focus:ring-[#3730A3]"
                  />
                  All branches
                </label>
              </div>

              <div className="divide-y divide-stone-200">
                {displayedHistory.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-stone-500">
                    No snapshots recorded yet for this branch.
                  </p>
                ) : (
                  displayedHistory.map((cmt) => {
                    const isHead = cmt.commitId === activeBranch.headCommitId;
                    return (
                      <div
                        key={cmt.commitId}
                        className="flex items-start justify-between gap-3 px-3.5 py-3 hover:bg-stone-50/70 transition"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-medium text-stone-900">
                              {cmt.message}
                            </span>
                            {isHead && (
                              <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 font-code text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                                Current
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-stone-500">
                            <span className="font-code text-[#3730A3]">
                              {shortSha(cmt.commitId)}
                            </span>
                            <span>·</span>
                            <span className="tabular-nums">{formatTimestamp(cmt.createdAt)}</span>
                            {showAllBranchesHistory && (
                              <>
                                <span>·</span>
                                <span className="font-code text-stone-600">{cmt.branchId}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleQuickCompareCommit(cmt)}
                          className="shrink-0 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-900 transition"
                        >
                          Compare
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>
        )}

        {/* ================= 2. VISUAL DIFF COMPARE ================= */}
        {activeSegment === 'compare' && (
          <div className="space-y-3">
            <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
              <div className="border-b border-stone-200 bg-stone-50 px-3.5 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-stone-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDiffMode('vs-main');
                        setExpandedDiffKeys({});
                      }}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                        diffMode === 'vs-main'
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Active vs Master
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDiffMode('commits');
                        setExpandedDiffKeys({});
                      }}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                        diffMode === 'commits'
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      2 Snapshots
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-code text-emerald-800 ring-1 ring-emerald-200">
                      +{diffSummary.added}
                    </span>
                    <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-code text-[#3730A3] ring-1 ring-indigo-200">
                      ~{diffSummary.modified}
                    </span>
                    <span className="rounded-full bg-red-50 px-2 py-0.5 font-code text-red-700 ring-1 ring-red-200">
                      -{diffSummary.removed}
                    </span>
                  </div>
                </div>

                {diffMode === 'commits' && (
                  <div className="space-y-2">
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                        Base Snapshot
                      </label>
                      <select
                        aria-label="Base snapshot"
                        value={effectiveBaseCommit?.commitId ?? ''}
                        onChange={(e) => setBaseCommitId(e.target.value)}
                        className={INPUT_CLS + ' font-code text-[11px]'}
                      >
                        {sortedCommits.map((c) => (
                          <option key={c.commitId} value={c.commitId}>
                            {shortSha(c.commitId)} [{c.branchId}] {c.message}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500 mb-1">
                        Compared Snapshot
                      </label>
                      <select
                        aria-label="Compared snapshot"
                        value={effectiveTargetCommit?.commitId ?? ''}
                        onChange={(e) => setTargetCommitId(e.target.value)}
                        className={INPUT_CLS + ' font-code text-[11px]'}
                      >
                        {sortedCommits.map((c) => (
                          <option key={c.commitId} value={c.commitId}>
                            {shortSha(c.commitId)} [{c.branchId}] {c.message}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="divide-y divide-stone-200">
                {diffEntries.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-stone-500">
                    {diffMode === 'vs-main' && activeBranch.isMain
                      ? 'You are on the master profile. Switch to a tailored branch or choose "2 Snapshots" to compare versions.'
                      : 'No differences found between these snapshots.'}
                  </div>
                ) : (
                  diffEntries.map((entry) => {
                    const key = `${entry.section}:${entry.itemId}:${entry.status}`;
                    const expanded = expandedDiffKeys[key] ?? false;
                    const statusMeta =
                      entry.status === 'added'
                        ? {
                            label: 'Added',
                            cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
                          }
                        : entry.status === 'removed'
                          ? {
                              label: 'Removed',
                              cls: 'bg-red-50 text-red-700 ring-red-200',
                            }
                          : {
                              label: 'Edited',
                              cls: 'bg-indigo-50 text-[#3730A3] ring-indigo-200',
                            };
                    const sectionLabel = SECTION_LABELS[entry.section] ?? entry.section;

                    return (
                      <div key={key} className="px-3.5 py-2.5 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() =>
                              setExpandedDiffKeys((prev) => ({ ...prev, [key]: !expanded }))
                            }
                            className="flex flex-1 min-w-0 items-start gap-2 text-left"
                          >
                            {expanded ? (
                              <ChevronDown className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500" />
                            ) : (
                              <ChevronRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-500" />
                            )}
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${statusMeta.cls}`}
                                >
                                  {statusMeta.label}
                                </span>
                                <span className="text-[11px] font-medium text-stone-500">
                                  {sectionLabel}
                                </span>
                              </div>
                              <p className="truncate text-xs font-semibold text-stone-900">
                                {entry.label}
                              </p>
                              {entry.changedFields && entry.changedFields.length > 0 && (
                                <p className="text-[11px] text-stone-500">
                                  Changed: {entry.changedFields.map(humanizeFieldKey).join(', ')}
                                </p>
                              )}
                            </div>
                          </button>

                          {expanded && (
                            <button
                              type="button"
                              title="Expand side-by-side wide view"
                              onClick={() => setWideDiffEntry(entry)}
                              className="shrink-0 rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
                            >
                              <Maximize2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        {expanded && (
                          <div className="pl-5 space-y-2">
                            {entry.before !== undefined && (
                              <div className="rounded-md bg-red-50/70 border-l-2 border-red-400 px-3 py-2 space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-red-800">
                                  Before ({diffMode === 'vs-main' ? 'Master' : shortSha(effectiveBaseCommit?.commitId ?? '')})
                                </div>
                                <ReadableValueBlock value={entry.before} />
                              </div>
                            )}
                            {entry.after !== undefined && (
                              <div className="rounded-md bg-emerald-50/70 border-l-2 border-emerald-500 px-3 py-2 space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                                  After ({diffMode === 'vs-main' ? activeBranch.name : shortSha(effectiveTargetCommit?.commitId ?? '')})
                                </div>
                                <ReadableValueBlock value={entry.after} />
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= 3. SELECTIVE PULL FROM MASTER ================= */}
        {activeSegment === 'pull' && (
          <div className="space-y-3">
            {pullSuccessNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
              >
                <Check className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>{pullSuccessNotice}</span>
              </div>
            )}

            {activeBranch.isMain ? (
              <div className="rounded-lg border border-stone-200 bg-white p-6 text-center space-y-3">
                <GitMerge className="mx-auto h-6 w-6 text-stone-500" />
                <div className="space-y-1">
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    You are on the Master Profile
                  </h3>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Selective Pull lets you cherry-pick new roles, papers, or skills from your
                    master profile into a tailored branch without overwriting custom rewrites.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setForkSourceId(activeBranch.branchId);
                    setShowForkForm(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Fork a Tailored Branch
                </button>
              </div>
            ) : (
              <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
                <div className="border-b border-stone-200 bg-stone-50 px-3.5 py-3 space-y-2">
                  <div>
                    <h3 className="text-xs font-semibold text-stone-900">
                      Pull Updates from Master
                    </h3>
                    <p className="text-[11px] text-stone-600">
                      Pick exact items to bring into{' '}
                      <span className="font-code text-stone-800">{activeBranch.branchId}</span>.
                      Unchecked tailored edits stay untouched.
                    </p>
                  </div>
                  {pullCandidates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={selectSafePullCandidates}
                        className="rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                      >
                        Select Safe
                      </button>
                      <button
                        type="button"
                        onClick={selectAllPullCandidates}
                        className="rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-100"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPullKeys({})}
                        className="rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {pullCandidates.length === 0 ? (
                  <div className="px-4 py-8 text-center space-y-1.5">
                    <Sparkles className="mx-auto h-5 w-5 text-emerald-700" />
                    <p className="text-xs font-medium text-stone-900">
                      Up to date with Master
                    </p>
                    <p className="text-[11px] text-stone-500">
                      New or updated items in your master profile will appear here for cherry-picking.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-stone-200">
                      {pullCandidates.map((cand) => {
                        const key = candidateKey(cand);
                        const checked = Boolean(selectedPullKeys[key]);
                        const expanded = Boolean(expandedPullKeys[key]);
                        const sectionLabel = SECTION_LABELS[cand.section] ?? cand.section;

                        const badgeStyle =
                          cand.changeType === 'new_in_main'
                            ? {
                                cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
                                desc: 'New in Master',
                              }
                            : cand.changeType === 'updated_in_main'
                              ? {
                                  cls: 'bg-indigo-50 text-[#3730A3] ring-indigo-200',
                                  desc: 'Updated in Master',
                                }
                              : {
                                  cls: 'bg-amber-50 text-amber-900 ring-amber-300',
                                  desc: 'Edited in Both',
                                };

                        return (
                          <div
                            key={key}
                            className={`px-3.5 py-3 space-y-2.5 transition ${
                              checked ? 'bg-indigo-50/40' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePullKey(key)}
                                  className="mt-0.5 rounded border-stone-300 text-[#3730A3] focus:ring-[#3730A3]"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-[11px] font-medium text-stone-500">
                                      {sectionLabel}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${badgeStyle.cls}`}
                                    >
                                      {cand.changeType === 'conflict' && (
                                        <AlertTriangle className="h-2.5 w-2.5" />
                                      )}
                                      {badgeStyle.desc}
                                    </span>
                                  </div>
                                  <p className="text-xs font-semibold text-stone-900 break-words">
                                    {cand.label}
                                  </p>
                                </div>
                              </label>

                              <button
                                type="button"
                                aria-expanded={expanded}
                                onClick={() =>
                                  setExpandedPullKeys((prev) => ({
                                    ...prev,
                                    [key]: !expanded,
                                  }))
                                }
                                className="shrink-0 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                              >
                                {expanded ? 'Hide' : 'Compare'}
                              </button>
                            </div>

                            {expanded && (
                              <div className="pl-6 space-y-2">
                                <div className="rounded-md bg-emerald-50/70 border-l-2 border-emerald-500 px-3 py-2 space-y-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                                    Incoming from Master
                                  </div>
                                  <ReadableValueBlock value={cand.mainValue} />
                                </div>
                                {cand.branchValue !== undefined && (
                                  <div className="rounded-md bg-stone-50 border-l-2 border-stone-300 px-3 py-2 space-y-1">
                                    <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-600">
                                      Current in {activeBranch.name}
                                    </div>
                                    <ReadableValueBlock value={cand.branchValue} />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-stone-200 bg-stone-50 px-3.5 py-3">
                      <span className="text-xs text-stone-600 tabular-nums">
                        <strong className="text-stone-900">{chosenPullCandidates.length}</strong> of{' '}
                        {pullCandidates.length} selected
                      </span>
                      <button
                        type="button"
                        disabled={chosenPullCandidates.length === 0}
                        onClick={handleExecutePull}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                      >
                        <GitPullRequest className="h-3.5 w-3.5" />
                        Pull Selected Updates
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Optional Wide Side-by-Side Diff Modal */}
      {wideDiffEntry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="wide-diff-title"
          onClick={() => setWideDiffEntry(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/35 p-4 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-xl border border-stone-200 bg-white shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between border-b border-stone-200 px-5 py-3.5">
              <div>
                <h3 id="wide-diff-title" className="font-editorial text-lg font-semibold text-stone-900">
                  {wideDiffEntry.label}
                </h3>
                <p className="text-xs text-stone-500">
                  {SECTION_LABELS[wideDiffEntry.section] ?? wideDiffEntry.section} ·{' '}
                  {wideDiffEntry.status}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close wide comparison"
                onClick={() => setWideDiffEntry(null)}
                className="rounded-md p-1.5 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-stone-200 max-h-[70vh] overflow-y-auto">
              <div className="p-4 bg-red-50/30 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                  Before ({diffMode === 'vs-main' ? 'Master' : shortSha(effectiveBaseCommit?.commitId ?? '')})
                </div>
                <ReadableValueBlock value={wideDiffEntry.before} />
              </div>
              <div className="p-4 bg-emerald-50/30 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                  After ({diffMode === 'vs-main' ? activeBranch.name : shortSha(effectiveTargetCommit?.commitId ?? '')})
                </div>
                <ReadableValueBlock value={wideDiffEntry.after} />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default VersioningPanel;
