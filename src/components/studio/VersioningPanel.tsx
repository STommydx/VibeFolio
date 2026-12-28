import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Diff,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Plus,
  Sparkles,
  Trash2,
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
}

function shortSha(id: string): string {
  if (!id) return '0000000';
  const cleaned = id.replace(/^cmt-/, '');
  return cleaned.slice(0, 8);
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

function formatDiffValue(val: unknown): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'string') return val;
  if (Array.isArray(val)) {
    if (val.length === 0) return '[]';
    if (val.every((x) => typeof x === 'string')) {
      return val.map((s) => `• ${s}`).join('\n');
    }
    return JSON.stringify(val, null, 2);
  }
  if (typeof val === 'object') {
    return JSON.stringify(val, null, 2);
  }
  return String(val);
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
}: VersioningPanelProps) {
  const [subTab, setSubTab] = useState<'history' | 'pull'>('history');

  // Fork form state
  const [showForkForm, setShowForkForm] = useState(false);
  const [forkSourceId, setForkSourceId] = useState(activeBranch.branchId);
  const [forkName, setForkName] = useState('');
  const [forkSlug, setForkSlug] = useState('');
  const [forkDesc, setForkDesc] = useState('');
  const [forkError, setForkError] = useState<string | null>(null);

  // Commit snapshot state
  const [commitMessage, setCommitMessage] = useState('');

  // Branch delete confirmation
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Diff explorer state
  const [diffMode, setDiffMode] = useState<'vs-main' | 'commits'>('vs-main');
  const [showAllBranchesHistory, setShowAllBranchesHistory] = useState(false);
  const [baseCommitId, setBaseCommitId] = useState<string>('');
  const [targetCommitId, setTargetCommitId] = useState<string>('');
  const [expandedDiffKeys, setExpandedDiffKeys] = useState<Record<string, boolean>>({});

  // Selective pull state
  const [selectedPullKeys, setSelectedPullKeys] = useState<Record<string, boolean>>({});
  const [expandedPullKeys, setExpandedPullKeys] = useState<Record<string, boolean>>({});
  const [pullSuccessNotice, setPullSuccessNotice] = useState<string | null>(null);

  const mainBranch = useMemo(
    () => branches.find((b) => b.isMain) ?? branches[0],
    [branches]
  );

  const sortedCommits = useMemo(
    () =>
      [...commits].sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      ),
    [commits]
  );

  const activeBranchCommits = useMemo(
    () => sortedCommits.filter((c) => c.branchId === activeBranch.branchId),
    [sortedCommits, activeBranch.branchId]
  );

  const displayedHistory = showAllBranchesHistory ? sortedCommits : activeBranchCommits;

  // Resolve effective base & target commits for 2-commit diff mode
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

  function handleSubmitFork(e: React.FormEvent) {
    e.preventDefault();
    setForkError(null);
    const source =
      branches.find((b) => b.branchId === forkSourceId) ?? activeBranch;
    const computedSlug = slugifyBranch(forkSlug || forkName);
    if (!computedSlug || computedSlug === 'main') {
      setForkError('Please enter a valid branch slug other than "main".');
      return;
    }
    if (branches.some((b) => b.branchId === computedSlug)) {
      setForkError(`Branch "${computedSlug}" already exists.`);
      return;
    }
    onForkBranch(
      source,
      computedSlug,
      forkName.trim() || computedSlug,
      forkDesc.trim()
    );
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

  const chosenPullCandidates = useMemo(
    () => pullCandidates.filter((c) => selectedPullKeys[candidateKey(c)]),
    [pullCandidates, selectedPullKeys]
  );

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
    const summary = `Cherry-picked ${chosenPullCandidates.length} update${
      chosenPullCandidates.length > 1 ? 's' : ''
    } from main (${chosenPullCandidates
      .slice(0, 3)
      .map((c) => c.label)
      .join(', ')}${chosenPullCandidates.length > 3 ? '…' : ''})`;
    onApplyPull(nextData, summary);
    setSelectedPullKeys({});
    setPullSuccessNotice(summary);
    setTimeout(() => setPullSuccessNotice(null), 4000);
  }

  return (
    <div className="flex h-full flex-col bg-stone-50 text-stone-900">
      {/* Header & Commit Snapshot Bar */}
      <div className="border-b border-stone-200 bg-white px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
              Branches, Diff &amp; Selective Pull
            </h2>
            <p className="text-xs text-stone-500">
              Maintain your canonical <span className="font-code text-stone-700">main</span> master
              and fork tailored variants without losing sync
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setForkSourceId(activeBranch.branchId);
              setForkError(null);
              setShowForkForm((s) => !s);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 transition"
          >
            <Plus className="h-3.5 w-3.5" /> Fork Branch
          </button>
        </div>

        {/* Fork New Branch Collapsible Form */}
        {showForkForm && (
          <form
            onSubmit={handleSubmitFork}
            className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-indigo-950 flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-indigo-600" />
                Fork New Tailored Branch
              </span>
              <button
                type="button"
                onClick={() => setShowForkForm(false)}
                className="text-xs text-stone-500 hover:text-stone-800"
              >
                Cancel
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                  Source Branch
                </label>
                <select
                  value={forkSourceId}
                  onChange={(e) => setForkSourceId(e.target.value)}
                  className="w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                >
                  {branches.map((b) => (
                    <option key={b.branchId} value={b.branchId}>
                      {b.branchId} ({b.name})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                  Display Name
                </label>
                <input
                  type="text"
                  required
                  value={forkName}
                  onChange={(e) => {
                    setForkName(e.target.value);
                    if (!forkSlug) {
                      // Preview slug auto-derived
                    }
                  }}
                  placeholder="Staff Infra SWE 2026"
                  className="w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                />
              </div>
              <div>
                <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                  Branch Slug
                </label>
                <input
                  type="text"
                  value={forkSlug}
                  onChange={(e) => setForkSlug(e.target.value)}
                  placeholder={slugifyBranch(forkName) || 'swe-infra-2026'}
                  className="w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 font-code text-xs text-stone-900"
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                  Description (Optional)
                </label>
                <input
                  type="text"
                  value={forkDesc}
                  onChange={(e) => setForkDesc(e.target.value)}
                  placeholder="Focused on distributed systems leadership and WebAssembly runtime impact"
                  className="w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900"
                />
              </div>
            </div>
            {forkError && (
              <p role="alert" className="text-xs text-rose-700 font-medium">
                {forkError}
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <GitBranch className="h-3.5 w-3.5" /> Create Fork
              </button>
            </div>
          </form>
        )}

        {/* Branch Selector Strip */}
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium uppercase tracking-wider text-stone-500">
            Branches ({branches.length})
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {branches.map((branch) => {
              const isActive = branch.branchId === activeBranch.branchId;
              const confirmingDelete = pendingDeleteId === branch.branchId;
              return (
                <div
                  key={branch.branchId}
                  onClick={() => onSelectBranch(branch.branchId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBranch(branch.branchId);
                    }
                  }}
                  className={`group flex items-start justify-between gap-2 rounded-lg border p-2.5 text-left transition cursor-pointer ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-50/40 ring-1 ring-indigo-500/20'
                      : 'border-stone-200 bg-white hover:border-stone-300 hover:bg-stone-50/60'
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <GitBranch
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isActive ? 'text-indigo-600' : 'text-stone-400'
                        }`}
                      />
                      <span className="truncate text-xs font-semibold text-stone-900">
                        {branch.name}
                      </span>
                      {branch.isMain && (
                        <span className="rounded-full bg-slate-900 px-1.5 py-0.2 font-code text-[10px] font-medium text-white">
                          main
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-stone-500">
                      <span className="font-code text-[10px] text-stone-600">
                        {branch.branchId}
                      </span>
                      <span>·</span>
                      <span className="font-code text-[10px]">
                        @{shortSha(branch.headCommitId)}
                      </span>
                      <span>·</span>
                      <span className="uppercase text-[10px]">{branch.locale}</span>
                    </div>
                    {branch.description && (
                      <p className="truncate text-[11px] text-stone-500">
                        {branch.description}
                      </p>
                    )}
                  </div>

                  {onDeleteBranch && !branch.isMain && (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="shrink-0 flex items-center gap-1"
                    >
                      {confirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onDeleteBranch(branch.branchId);
                              setPendingDeleteId(null);
                            }}
                            className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="rounded bg-stone-100 px-1.5 py-0.5 text-[10px] text-stone-600 hover:bg-stone-200"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          title={`Delete branch ${branch.branchId}`}
                          onClick={() => setPendingDeleteId(branch.branchId)}
                          className="rounded p-1 text-stone-400 opacity-70 hover:bg-rose-50 hover:text-rose-600 hover:opacity-100"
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
        </div>

        {/* Commit Snapshot Input */}
        <form onSubmit={handleCommit} className="flex items-center gap-2">
          <div className="relative flex-1">
            <GitCommitHorizontal className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder={`Commit snapshot to "${activeBranch.branchId}" (e.g., Added SOSP paper & refined summary)`}
              className="w-full rounded-md border border-stone-200 bg-stone-50 pl-8 pr-3 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50"
          >
            <GitCommitHorizontal className="h-3.5 w-3.5 text-indigo-600" />
            Commit Snapshot
          </button>
        </form>

        {/* Sub-tab Switcher */}
        <div className="flex items-center justify-between pt-1">
          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/80 p-0.5">
            <button
              type="button"
              onClick={() => setSubTab('history')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition ${
                subTab === 'history'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Diff className="h-3.5 w-3.5" />
              History &amp; Visual Diff
            </button>
            <button
              type="button"
              onClick={() => setSubTab('pull')}
              className={`inline-flex items-center gap-1.5 rounded px-3 py-1 text-xs font-medium transition ${
                subTab === 'pull'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <GitPullRequest className="h-3.5 w-3.5" />
              Selective Pull from main
              {!activeBranch.isMain && pullCandidates.length > 0 && (
                <span className="rounded-full bg-indigo-600 px-1.5 py-0.2 font-code text-[10px] text-white">
                  {pullCandidates.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {subTab === 'history' ? (
          <>
            {/* Visual Diff Explorer */}
            <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
              <div className="border-b border-stone-200 bg-stone-50/70 px-4 py-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Diff className="h-4 w-4 text-indigo-600" />
                    <h3 className="font-editorial text-base font-semibold text-stone-900">
                      Visual Profile Diff
                    </h3>
                  </div>
                  <div className="inline-flex rounded-md border border-stone-200 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => setDiffMode('vs-main')}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                        diffMode === 'vs-main'
                          ? 'bg-slate-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Active vs main
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiffMode('commits')}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium transition ${
                        diffMode === 'commits'
                          ? 'bg-slate-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Compare Any 2 Commits
                    </button>
                  </div>
                </div>

                {diffMode === 'commits' && (
                  <div className="grid grid-cols-1 sm:grid-cols-11 gap-2 items-center">
                    <select
                      aria-label="Base commit"
                      value={effectiveBaseCommit?.commitId ?? ''}
                      onChange={(e) => setBaseCommitId(e.target.value)}
                      className="sm:col-span-5 rounded border border-stone-200 bg-white px-2 py-1.5 font-code text-[11px] text-stone-800"
                    >
                      {sortedCommits.map((c) => (
                        <option key={c.commitId} value={c.commitId}>
                          {shortSha(c.commitId)} [{c.branchId}] {c.message}
                        </option>
                      ))}
                    </select>
                    <div className="sm:col-span-1 flex justify-center text-stone-400">
                      <ArrowRight className="h-3.5 w-3.5" />
                    </div>
                    <select
                      aria-label="Target commit"
                      value={effectiveTargetCommit?.commitId ?? ''}
                      onChange={(e) => setTargetCommitId(e.target.value)}
                      className="sm:col-span-5 rounded border border-stone-200 bg-white px-2 py-1.5 font-code text-[11px] text-stone-800"
                    >
                      {sortedCommits.map((c) => (
                        <option key={c.commitId} value={c.commitId}>
                          {shortSha(c.commitId)} [{c.branchId}] {c.message}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-code text-emerald-700 ring-1 ring-emerald-200">
                    +{diffSummary.added} added
                  </span>
                  <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-code text-indigo-700 ring-1 ring-indigo-200">
                    ~{diffSummary.modified} modified
                  </span>
                  <span className="rounded-full bg-rose-50 px-2 py-0.5 font-code text-rose-700 ring-1 ring-rose-200">
                    -{diffSummary.removed} removed
                  </span>
                </div>
              </div>

              <div className="divide-y divide-stone-100">
                {diffEntries.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-stone-500">
                    {diffMode === 'vs-main' && activeBranch.isMain
                      ? 'You are viewing main. Switch to a tailored branch or select "Compare Any 2 Commits" to inspect diffs.'
                      : 'No structural differences found between the selected snapshots.'}
                  </div>
                ) : (
                  diffEntries.map((entry) => {
                    const key = `${entry.section}:${entry.itemId}:${entry.status}`;
                    const expanded = expandedDiffKeys[key] ?? true;
                    const statusBadge =
                      entry.status === 'added'
                        ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                        : entry.status === 'removed'
                          ? 'bg-rose-50 text-rose-700 ring-rose-200'
                          : 'bg-indigo-50 text-indigo-700 ring-indigo-200';
                    return (
                      <div key={key} className="p-3.5 space-y-2">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedDiffKeys((prev) => ({ ...prev, [key]: !expanded }))
                          }
                          className="w-full flex items-center justify-between gap-2 text-left"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            {expanded ? (
                              <ChevronDown className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-stone-400 shrink-0" />
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 font-code text-[10px] font-medium uppercase ring-1 ${statusBadge}`}
                            >
                              {entry.status}
                            </span>
                            <span className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[10px] text-stone-600">
                              {entry.section}
                            </span>
                            <span className="truncate text-xs font-semibold text-stone-900">
                              {entry.label}
                            </span>
                          </div>
                          {entry.changedFields && entry.changedFields.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {entry.changedFields.map((field) => (
                                <span
                                  key={field}
                                  className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[10px] text-stone-600"
                                >
                                  {field}
                                </span>
                              ))}
                            </div>
                          )}
                        </button>

                        {expanded && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pl-5">
                            {entry.before !== undefined && (
                              <div className="rounded-md border border-rose-200/80 bg-rose-50/40 p-2.5">
                                <div className="font-code text-[10px] uppercase tracking-wider text-rose-700 mb-1">
                                  Before ({diffMode === 'vs-main' ? 'main' : shortSha(effectiveBaseCommit?.commitId ?? '')})
                                </div>
                                <pre className="whitespace-pre-wrap break-words font-code text-[11px] leading-relaxed text-stone-700 max-h-48 overflow-y-auto">
                                  {formatDiffValue(entry.before)}
                                </pre>
                              </div>
                            )}
                            {entry.after !== undefined && (
                              <div className="rounded-md border border-emerald-200/80 bg-emerald-50/40 p-2.5">
                                <div className="font-code text-[10px] uppercase tracking-wider text-emerald-700 mb-1">
                                  After ({diffMode === 'vs-main' ? activeBranch.branchId : shortSha(effectiveTargetCommit?.commitId ?? '')})
                                </div>
                                <pre className="whitespace-pre-wrap break-words font-code text-[11px] leading-relaxed text-stone-800 max-h-48 overflow-y-auto">
                                  {formatDiffValue(entry.after)}
                                </pre>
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

            {/* Commit History Timeline */}
            <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50/70 px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-stone-500" />
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    Commit Timeline ({displayedHistory.length})
                  </h3>
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAllBranchesHistory}
                    onChange={(e) => setShowAllBranchesHistory(e.target.checked)}
                    className="rounded border-stone-300 text-indigo-600"
                  />
                  All branches
                </label>
              </div>
              <div className="divide-y divide-stone-100">
                {displayedHistory.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-stone-500">
                    No commits recorded yet for this branch.
                  </p>
                ) : (
                  displayedHistory.map((cmt) => {
                    const isHead = cmt.commitId === activeBranch.headCommitId;
                    return (
                      <div
                        key={cmt.commitId}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 hover:bg-stone-50/60"
                      >
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-code text-xs font-semibold text-indigo-700">
                              {shortSha(cmt.commitId)}
                            </span>
                            <span className="text-xs font-medium text-stone-900">
                              {cmt.message}
                            </span>
                            {isHead && (
                              <span className="rounded-full bg-emerald-50 px-1.5 py-0.2 font-code text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                                HEAD
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-stone-500">
                            <span className="font-code text-[10px]">{cmt.branchId}</span>
                            <span>·</span>
                            <span>{formatTimestamp(cmt.createdAt)}</span>
                            <span>·</span>
                            <span className="font-code text-[10px]">{cmt.templateId}</span>
                            <span>·</span>
                            <span className="uppercase text-[10px]">{cmt.locale}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setDiffMode('commits');
                              setBaseCommitId(cmt.commitId);
                            }}
                            className={`rounded border px-2 py-0.5 font-code text-[10px] transition ${
                              diffMode === 'commits' &&
                              effectiveBaseCommit?.commitId === cmt.commitId
                                ? 'border-indigo-500 bg-indigo-50 text-indigo-700 font-semibold'
                                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            Set Base
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDiffMode('commits');
                              setTargetCommitId(cmt.commitId);
                            }}
                            className={`rounded border px-2 py-0.5 font-code text-[10px] transition ${
                              diffMode === 'commits' &&
                              effectiveTargetCommit?.commitId === cmt.commitId
                                ? 'border-slate-800 bg-slate-900 text-white font-semibold'
                                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                            }`}
                          >
                            Set Target
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </>
        ) : (
          /* ================= SELECTIVE PULL / CHERRY-PICK FROM MAIN ================= */
          <div className="space-y-3">
            {pullSuccessNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                <Check className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{pullSuccessNotice}</span>
              </div>
            )}

            {activeBranch.isMain ? (
              <div className="rounded-lg border border-stone-200 bg-white p-6 text-center space-y-2">
                <GitMerge className="mx-auto h-7 w-7 text-stone-400" />
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  You are on the canonical <span className="font-code">main</span> branch
                </h3>
                <p className="mx-auto max-w-md text-xs text-stone-500 leading-relaxed">
                  Selective Pull lets you cherry-pick newly added or updated roles, publications, or
                  skills from <span className="font-code">main</span> into a tailored variant branch
                  without clobbering custom rewrites. Select or fork a tailored branch above to pull
                  updates.
                </p>
              </div>
            ) : (
              <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
                <div className="border-b border-stone-200 bg-stone-50/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-editorial text-base font-semibold text-stone-900">
                      Cherry-Pick Updates from <span className="font-code">main</span> →{' '}
                      <span className="font-code text-indigo-700">{activeBranch.branchId}</span>
                    </h3>
                    <p className="text-xs text-stone-500">
                      Choose exact items to pull. Unchecked tailored edits remain untouched.
                    </p>
                  </div>
                  {pullCandidates.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={selectSafePullCandidates}
                        className="rounded border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                      >
                        Select Non-Conflicting
                      </button>
                      <button
                        type="button"
                        onClick={selectAllPullCandidates}
                        className="rounded border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedPullKeys({})}
                        className="rounded border border-stone-200 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-500 hover:bg-stone-50"
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {pullCandidates.length === 0 ? (
                  <div className="px-4 py-8 text-center space-y-1.5">
                    <Sparkles className="mx-auto h-5 w-5 text-emerald-500" />
                    <p className="text-xs font-medium text-stone-800">
                      This branch is up to date with <span className="font-code">main</span>!
                    </p>
                    <p className="text-[11px] text-stone-500">
                      New entries or edits added to <span className="font-code">main</span> will appear
                      here for selective cherry-picking.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="divide-y divide-stone-100">
                      {pullCandidates.map((cand) => {
                        const key = candidateKey(cand);
                        const checked = Boolean(selectedPullKeys[key]);
                        const expanded = Boolean(expandedPullKeys[key]);

                        const badgeStyle =
                          cand.changeType === 'new_in_main'
                            ? {
                                cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
                                label: 'new_in_main',
                                desc: 'New in main',
                              }
                            : cand.changeType === 'updated_in_main'
                              ? {
                                  cls: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
                                  label: 'updated_in_main',
                                  desc: 'Updated in main',
                                }
                              : {
                                  cls: 'bg-amber-50 text-amber-900 ring-amber-300',
                                  label: 'conflict',
                                  desc: 'Conflict — edited in both',
                                };

                        return (
                          <div
                            key={key}
                            className={`p-3.5 space-y-2 transition ${
                              checked ? 'bg-indigo-50/30' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <label className="flex items-start gap-2.5 cursor-pointer flex-1 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => togglePullKey(key)}
                                  className="mt-0.5 rounded border-stone-300 text-indigo-600 focus:ring-indigo-500"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[10px] text-stone-600">
                                      {cand.section}
                                    </span>
                                    <span className="text-xs font-semibold text-stone-900">
                                      {cand.label}
                                    </span>
                                    <span
                                      title={badgeStyle.label}
                                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ring-1 ${badgeStyle.cls}`}
                                    >
                                      {cand.changeType === 'conflict' && (
                                        <AlertTriangle className="h-2.5 w-2.5" />
                                      )}
                                      {badgeStyle.desc}
                                    </span>
                                  </div>
                                  <p className="font-code text-[10px] text-stone-400">
                                    id: {cand.itemId}
                                  </p>
                                </div>
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedPullKeys((prev) => ({
                                    ...prev,
                                    [key]: !expanded,
                                  }))
                                }
                                className="rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-50 shrink-0"
                              >
                                {expanded ? 'Hide diff' : 'Inspect'}
                              </button>
                            </div>

                            {expanded && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pl-6">
                                <div className="rounded-md border border-emerald-200/80 bg-emerald-50/40 p-2.5">
                                  <div className="font-code text-[10px] uppercase text-emerald-700 mb-1">
                                    Incoming from main
                                  </div>
                                  <pre className="whitespace-pre-wrap break-words font-code text-[11px] text-stone-800 max-h-44 overflow-y-auto">
                                    {formatDiffValue(cand.mainValue)}
                                  </pre>
                                </div>
                                {cand.branchValue !== undefined && (
                                  <div className="rounded-md border border-stone-200 bg-stone-50 p-2.5">
                                    <div className="font-code text-[10px] uppercase text-stone-600 mb-1">
                                      Current in {activeBranch.branchId}
                                    </div>
                                    <pre className="whitespace-pre-wrap break-words font-code text-[11px] text-stone-700 max-h-44 overflow-y-auto">
                                      {formatDiffValue(cand.branchValue)}
                                    </pre>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50 px-4 py-3">
                      <span className="text-xs text-stone-600">
                        <strong className="text-stone-900">{chosenPullCandidates.length}</strong> of{' '}
                        {pullCandidates.length} updates selected
                      </span>
                      <button
                        type="button"
                        disabled={chosenPullCandidates.length === 0}
                        onClick={handleExecutePull}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                      >
                        <GitPullRequest className="h-3.5 w-3.5" />
                        Pull Selected ({chosenPullCandidates.length})
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default VersioningPanel;
