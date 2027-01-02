import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileUp,
  GitBranch,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Sparkles,
  Target,
  Unlock,
  Wand2,
} from 'lucide-react';
import type {
  AIProviderConfig,
  AIProviderId,
  CareerProfile,
  TailoringProposal,
} from '../../types/career';
import {
  clearSessionConfig,
  getSessionConfig,
  hasEncryptedVault,
  unlockEncryptedConfig,
} from '../../ai/vault';
import {
  applyApprovedTailoring,
  generateGuidedFollowUp,
  parseResumeWithAI,
  tailorResumeToJobDescription,
} from '../../ai/workflows';
import { extractTextFromPdf } from '../../compilers';

export interface AiAssistantPanelProps {
  masterProfile: CareerProfile;
  activeProfile: CareerProfile;
  onApplyParsedProfile: (profile: CareerProfile) => void;
  onApplyTailoredProfile: (profile: CareerProfile, commitMsg: string) => void;
  /** Optional fork action for JD Tailoring ("Fork to New Branch") */
  onForkTailoredProfile?: (profile: CareerProfile, commitMsg: string) => void;
  onApplyGuidedPatch: (patch: Partial<CareerProfile>) => void;
  /** Optional initial mode ('tailor' in Editor AI drawer, 'import' in Hub Import modal) */
  initialMode?: 'tailor' | 'import' | 'guided';
  /** Restrict visible modes (e.g., ['import'] in Hub Import modal hides Tailor & Guided tabs) */
  allowedModes?: Array<'tailor' | 'import' | 'guided'>;
  /** Navigate to /settings/ai to configure or manage the BYOK Key Vault */
  onOpenAiSettings?: () => void;
}

type AiMode = 'tailor' | 'import' | 'guided';

interface GuidedTurn {
  id: string;
  role: 'coach' | 'user';
  text: string;
  patch?: Partial<CareerProfile>;
  patchApplied?: boolean;
}

const ALL_MODES: AiMode[] = ['tailor', 'import', 'guided'];

const PROVIDER_LABELS: Record<AIProviderId, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini',
  custom: 'Custom Provider',
};

const DEFAULT_GUIDED_TOPIC = {
  id: 'work',
  label: 'Experience',
  starter:
    'Tell me about a recent role or major project you led—what problem did you solve, what tools did you use, and what measurable impact did it achieve?',
} as const;

const GUIDED_TOPICS = [
  DEFAULT_GUIDED_TOPIC,
  {
    id: 'publications',
    label: 'Publications',
    starter:
      'Share a paper, preprint, or thesis milestone you want to add—include title, co-authors, venue/year, and key contribution.',
  },
  {
    id: 'projects',
    label: 'Projects',
    starter:
      'Describe an open-source library, prototype, or side project you built, including links, architecture highlights, or adoption numbers.',
  },
  {
    id: 'basics',
    label: 'Summary',
    starter:
      'How would you describe your core technical identity and target roles in 2–3 sentences?',
  },
  {
    id: 'education',
    label: 'Education',
    starter:
      'Share a degree, thesis topic, advisor, or fellowship/award you want structured cleanly into your profile.',
  },
];

const INPUT_CLS =
  'w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#3730A3] focus:outline-none focus:ring-2 focus:ring-[#3730A3]/15 transition';

function summarizePatchPlainEnglish(patch: Partial<CareerProfile>): string[] {
  const lines: string[] = [];
  if (patch.basics) {
    const parts: string[] = [];
    if (patch.basics.name) parts.push(`name (${patch.basics.name})`);
    if (patch.basics.label) parts.push('headline');
    if (patch.basics.summary) parts.push('summary');
    lines.push(parts.length > 0 ? `Updates basics: ${parts.join(', ')}` : 'Updates basics details');
  }
  const arrayLabels: Array<[keyof CareerProfile, string]> = [
    ['work', 'experience role'],
    ['education', 'education entry'],
    ['projects', 'project'],
    ['skills', 'skill group'],
    ['publications', 'publication'],
    ['grants', 'grant'],
    ['teaching', 'course'],
    ['talks', 'talk'],
    ['patents', 'patent'],
    ['awards', 'award'],
    ['certificates', 'certificate'],
    ['volunteer', 'volunteer role'],
    ['languages', 'language'],
    ['interests', 'interest'],
    ['references', 'reference'],
    ['service', 'service entry'],
    ['advising', 'advising entry'],
  ];
  for (const [key, singular] of arrayLabels) {
    const val = patch[key];
    if (Array.isArray(val) && val.length > 0) {
      lines.push(`Adds ${val.length} ${singular}${val.length === 1 ? '' : 's'}`);
    }
  }
  return lines.length > 0 ? lines : ['Updates profile fields'];
}

export function AiAssistantPanel({
  masterProfile,
  activeProfile,
  onApplyParsedProfile,
  onApplyTailoredProfile,
  onForkTailoredProfile,
  onApplyGuidedPatch,
  initialMode,
  allowedModes,
  onOpenAiSettings,
}: AiAssistantPanelProps) {
  const effectiveModes = useMemo<AiMode[]>(() => {
    if (allowedModes && allowedModes.length > 0) return allowedModes;
    return ALL_MODES;
  }, [allowedModes]);

  const resolvedInitialMode: AiMode =
    initialMode && effectiveModes.includes(initialMode)
      ? initialMode
      : effectiveModes[0] ?? 'tailor';

  const [subTab, setSubTab] = useState<AiMode>(resolvedInitialMode);

  useEffect(() => {
    if (initialMode && effectiveModes.includes(initialMode)) {
      setSubTab(initialMode);
    } else if (!effectiveModes.includes(subTab)) {
      setSubTab(effectiveModes[0] ?? 'tailor');
    }
  }, [initialMode, effectiveModes, subTab]);

  // --- Compact Shared BYOK Vault State ---
  const [sessionConfig, setLocalSessionConfig] = useState<AIProviderConfig | null>(() =>
    getSessionConfig()
  );
  const [vaultExists, setVaultExists] = useState<boolean>(() => {
    try {
      return hasEncryptedVault();
    } catch {
      return false;
    }
  });
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [unlockBusy, setUnlockBusy] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Sync shared vault state on mount and focus
  useEffect(() => {
    function syncVaultState() {
      setLocalSessionConfig(getSessionConfig());
      try {
        setVaultExists(hasEncryptedVault());
      } catch {
        setVaultExists(false);
      }
    }
    syncVaultState();
    window.addEventListener('focus', syncVaultState);
    window.addEventListener('storage', syncVaultState);
    return () => {
      window.removeEventListener('focus', syncVaultState);
      window.removeEventListener('storage', syncVaultState);
    };
  }, []);

  // --- Mode 1: Resume Import / Parser ---
  const [rawResumeText, setRawResumeText] = useState('');
  const [extractingPdf, setExtractingPdf] = useState(false);
  const [parsingResume, setParsingResume] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<{
    profile: CareerProfile;
    warnings: string[];
  } | null>(null);
  const [showParsedJson, setShowParsedJson] = useState(false);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Mode 2: Guided Coach ---
  const [guidedTopic, setGuidedTopic] = useState<string>(DEFAULT_GUIDED_TOPIC.id);
  const [guidedTurns, setGuidedTurns] = useState<GuidedTurn[]>([
    {
      id: 'starter-0',
      role: 'coach',
      text: DEFAULT_GUIDED_TOPIC.starter,
    },
  ]);
  const [expandedPatchJson, setExpandedPatchJson] = useState<Record<string, boolean>>({});
  const [guidedInput, setGuidedInput] = useState('');
  const [guidedBusy, setGuidedBusy] = useState(false);
  const [guidedError, setGuidedError] = useState<string | null>(null);

  // --- Mode 3: Grounded JD Tailoring ---
  const [jdText, setJdText] = useState('');
  const [tailorBusy, setTailorBusy] = useState(false);
  const [tailorError, setTailorError] = useState<string | null>(null);
  const [proposal, setProposal] = useState<TailoringProposal | null>(null);
  const [approveSummary, setApproveSummary] = useState(false);
  const [approvedWorkIds, setApprovedWorkIds] = useState<Record<string, boolean>>({});
  const [tailorAppliedNotice, setTailorAppliedNotice] = useState<string | null>(null);

  function getActiveConfigOrThrow(): AIProviderConfig {
    const stored = getSessionConfig();
    if (stored && (stored.apiKey.trim() || stored.provider === 'custom')) {
      return stored;
    }
    if (vaultExists) {
      throw new Error('Unlock your saved AI key above using your vault passphrase to continue.');
    }
    throw new Error('Connect an AI API key in Settings first. Keys stay strictly in your browser.');
  }

  async function handleUnlockVault(e: React.FormEvent) {
    e.preventDefault();
    if (!unlockPassphrase) return;
    setUnlockError(null);
    setUnlockBusy(true);
    try {
      const unlocked = await unlockEncryptedConfig(unlockPassphrase);
      setLocalSessionConfig(unlocked);
      setUnlockPassphrase('');
    } catch (err) {
      setUnlockError(err instanceof Error ? err.message : 'Incorrect passphrase.');
    } finally {
      setUnlockBusy(false);
    }
  }

  function handleLockSession() {
    clearSessionConfig();
    setLocalSessionConfig(null);
  }

  // --- Resume Import / Parser Handlers ---
  async function handleResumeFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);
    setExtractingPdf(true);
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const extracted = await extractTextFromPdf(file);
        if (!extracted.trim()) {
          setParseError(
            'No selectable text could be extracted from this PDF. Try pasting the resume text directly.'
          );
        } else {
          setRawResumeText(extracted);
        }
      } else {
        const text = await file.text();
        setRawResumeText(text);
      }
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Failed to extract text from file.');
    } finally {
      setExtractingPdf(false);
      e.target.value = '';
    }
  }

  async function handleParseResume() {
    setParseError(null);
    setParsedResult(null);
    let cfg: AIProviderConfig;
    try {
      cfg = getActiveConfigOrThrow();
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Configure an AI key in Settings first.');
      return;
    }

    setParsingResume(true);
    try {
      const res = await parseResumeWithAI(cfg, rawResumeText);
      setParsedResult(res);
      setShowParsedJson(false);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'AI resume parsing failed.');
    } finally {
      setParsingResume(false);
    }
  }

  // --- Guided Coach Handlers ---
  function handleSwitchGuidedTopic(topicId: string) {
    setGuidedTopic(topicId);
    const meta = GUIDED_TOPICS.find((t) => t.id === topicId) ?? DEFAULT_GUIDED_TOPIC;
    setGuidedTurns([
      {
        id: `starter-${topicId}-${Date.now()}`,
        role: 'coach',
        text: meta.starter,
      },
    ]);
    setGuidedError(null);
  }

  async function handleSendGuidedAnswer(e: React.FormEvent) {
    e.preventDefault();
    if (!guidedInput.trim()) return;
    setGuidedError(null);

    let cfg: AIProviderConfig;
    try {
      cfg = getActiveConfigOrThrow();
    } catch (err) {
      setGuidedError(err instanceof Error ? err.message : 'Configure an AI key in Settings first.');
      return;
    }

    const answer = guidedInput.trim();
    setGuidedInput('');
    const userTurnId = `u-${Date.now()}`;
    setGuidedTurns((prev) => [...prev, { id: userTurnId, role: 'user', text: answer }]);

    setGuidedBusy(true);
    try {
      const res = await generateGuidedFollowUp(cfg, activeProfile, answer, guidedTopic);
      setGuidedTurns((prev) => [
        ...prev,
        {
          id: `c-${Date.now()}`,
          role: 'coach',
          text: `${res.reply}\n\nNext: ${res.nextPrompt}`,
          patch: res.suggestedPatch,
          patchApplied: false,
        },
      ]);
    } catch (err) {
      setGuidedError(err instanceof Error ? err.message : 'Guided coach request failed.');
    } finally {
      setGuidedBusy(false);
    }
  }

  function handleApplyTurnPatch(turnId: string, patch: Partial<CareerProfile>) {
    onApplyGuidedPatch(patch);
    setGuidedTurns((prev) =>
      prev.map((t) => (t.id === turnId ? { ...t, patchApplied: true } : t))
    );
  }

  // --- JD Tailoring Handlers ---
  async function handleRunTailoring() {
    setTailorError(null);
    setTailorAppliedNotice(null);
    setProposal(null);

    let cfg: AIProviderConfig;
    try {
      cfg = getActiveConfigOrThrow();
    } catch (err) {
      setTailorError(err instanceof Error ? err.message : 'Configure an AI key in Settings first.');
      return;
    }

    setTailorBusy(true);
    try {
      const result = await tailorResumeToJobDescription(cfg, masterProfile, jdText);
      setProposal(result);
      // Pre-select ONLY fully grounded items so ungrounded claims strictly require manual opt-in
      setApproveSummary(result.summaryGrounded);
      const initialApproved: Record<string, boolean> = {};
      for (const rw of result.workRewrites) {
        const allBulletsGrounded =
          rw.proposedHighlights.length > 0 &&
          rw.proposedHighlights.every((h) => h.grounded);
        initialApproved[rw.workId] = allBulletsGrounded;
      }
      setApprovedWorkIds(initialApproved);
    } catch (err) {
      setTailorError(err instanceof Error ? err.message : 'Tailoring request failed.');
    } finally {
      setTailorBusy(false);
    }
  }

  const tailoringStats = useMemo(() => {
    if (!proposal) return { grounded: 0, flagged: 0 };
    let grounded = proposal.summaryGrounded ? 1 : 0;
    let flagged = proposal.summaryGrounded ? 0 : 1;
    for (const rw of proposal.workRewrites) {
      for (const h of rw.proposedHighlights) {
        if (h.grounded) grounded++;
        else flagged++;
      }
    }
    return { grounded, flagged };
  }, [proposal]);

  const approvedWorkIdList = useMemo(
    () => Object.entries(approvedWorkIds).filter(([, v]) => v).map(([id]) => id),
    [approvedWorkIds]
  );

  function buildApprovedTailoredResult(): { nextProfile: CareerProfile; msg: string } | null {
    if (!proposal) return null;
    if (!approveSummary && approvedWorkIdList.length === 0) return null;
    const nextProfile = applyApprovedTailoring(
      activeProfile,
      proposal,
      approvedWorkIdList,
      approveSummary
    );
    const msg = `AI-tailored for ${proposal.targetRole} (${approvedWorkIdList.length} role${
      approvedWorkIdList.length === 1 ? '' : 's'
    }${approveSummary ? ' + summary' : ''})`;
    return { nextProfile, msg };
  }

  function handleApplyApprovedTailoring() {
    const built = buildApprovedTailoredResult();
    if (!built) return;
    onApplyTailoredProfile(built.nextProfile, built.msg);
    setTailorAppliedNotice(`Applied to branch: ${built.msg}`);
  }

  function handleForkApprovedTailoring() {
    if (!onForkTailoredProfile) return;
    const built = buildApprovedTailoredResult();
    if (!built) return;
    onForkTailoredProfile(built.nextProfile, built.msg);
    setTailorAppliedNotice(`Forked new branch: ${built.msg}`);
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-stone-50 text-stone-900">
      {/* Compact 1-Line AI Connection Status Bar + Optional Mode Switcher */}
      <div className="shrink-0 border-b border-stone-200 bg-white">
        {/* 1-Line Connection Bar */}
        <div className="border-b border-stone-200/80 bg-stone-50 px-3.5 py-2.5 space-y-1.5">
          {sessionConfig ? (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full bg-emerald-600"
                />
                <span className="truncate font-medium text-stone-900">
                  {PROVIDER_LABELS[sessionConfig.provider]}
                </span>
                <span className="truncate font-code text-[11px] text-stone-600">
                  {sessionConfig.model}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  title="Clear session key"
                  onClick={handleLockSession}
                  className="rounded p-1 text-stone-500 hover:bg-stone-200/70 hover:text-stone-900"
                >
                  <Lock className="h-3.5 w-3.5" />
                </button>
                {onOpenAiSettings && (
                  <button
                    type="button"
                    onClick={onOpenAiSettings}
                    className="text-[11px] font-medium text-[#3730A3] hover:text-[#312E81]"
                  >
                    Change in Settings →
                  </button>
                )}
              </div>
            </div>
          ) : vaultExists ? (
            <form onSubmit={(e) => void handleUnlockVault(e)} className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 shrink-0 text-amber-700" />
              <input
                type="password"
                value={unlockPassphrase}
                onChange={(e) => setUnlockPassphrase(e.target.value)}
                placeholder="Vault passphrase to unlock AI key…"
                aria-label="AI key vault passphrase"
                className="min-w-0 flex-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs text-stone-900 placeholder:text-stone-400 focus:border-[#3730A3] focus:outline-none"
              />
              <button
                type="submit"
                disabled={unlockBusy || !unlockPassphrase}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-stone-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-stone-800 disabled:opacity-40"
              >
                {unlockBusy ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Unlock className="h-3 w-3" />
                )}
                Unlock
              </button>
              {onOpenAiSettings && (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="shrink-0 text-[11px] font-medium text-[#3730A3] hover:text-[#312E81]"
                >
                  Settings →
                </button>
              )}
            </form>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1.5 text-stone-600 min-w-0">
                <KeyRound className="h-3.5 w-3.5 shrink-0 text-stone-500" />
                <span className="truncate">No AI key connected (browser-only)</span>
              </div>
              {onOpenAiSettings && (
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="shrink-0 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-[#3730A3] hover:bg-indigo-50 transition"
                >
                  Configure AI Key in Settings →
                </button>
              )}
            </div>
          )}

          {unlockError && (
            <p role="alert" className="text-[11px] font-medium text-red-700">
              {unlockError}
            </p>
          )}
        </div>

        {/* Mode Switcher — ONLY rendered when > 1 mode is allowed */}
        {effectiveModes.length > 1 && (
          <div className="px-3.5 py-2.5">
            <div
              role="tablist"
              aria-label="AI Assistant modes"
              className="grid rounded-lg border border-stone-200 bg-stone-100 p-0.5"
              style={{
                gridTemplateColumns: `repeat(${effectiveModes.length}, minmax(0, 1fr))`,
              }}
            >
              {effectiveModes.includes('tailor') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'tailor'}
                  onClick={() => setSubTab('tailor')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                    subTab === 'tailor'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Target className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Tailor to JD</span>
                </button>
              )}
              {effectiveModes.includes('import') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'import'}
                  onClick={() => setSubTab('import')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                    subTab === 'import'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <FileUp className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Import Resume</span>
                </button>
              )}
              {effectiveModes.includes('guided') && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={subTab === 'guided'}
                  onClick={() => setSubTab('guided')}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
                    subTab === 'guided'
                      ? 'bg-white text-stone-900 shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Guided Coach</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ================= 1. JD TAILORING (GROUNDED) ================= */}
        {subTab === 'tailor' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <div>
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Target Job Description
                </h3>
                <p className="text-xs text-stone-600">
                  Every proposed rewrite cites source IDs from your master profile and flags
                  unsupported claims automatically.
                </p>
              </div>
              <textarea
                rows={6}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Paste the job description (requirements, responsibilities, preferred skills)…"
                className={INPUT_CLS + ' leading-relaxed'}
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-stone-500 tabular-nums">
                  Grounded against {masterProfile.work.length} roles &amp;{' '}
                  {masterProfile.skills.length} skill groups
                </span>
                <button
                  type="button"
                  disabled={tailorBusy || !jdText.trim()}
                  onClick={() => void handleRunTailoring()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                >
                  {tailorBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Target className="h-3.5 w-3.5" />
                  )}
                  {tailorBusy ? 'Generating Proposal…' : 'Tailor to Job Description'}
                </button>
              </div>

              {tailorError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {tailorError}
                </div>
              )}
            </div>

            {tailorAppliedNotice && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
              >
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
                <span>{tailorAppliedNotice}</span>
              </div>
            )}

            {proposal && (
              <div className="space-y-4">
                {/* Proposal Overview */}
                <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-editorial text-base font-semibold text-stone-900">
                      {proposal.targetRole}
                    </h4>
                    <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800 ring-1 ring-emerald-200">
                        <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                        {tailoringStats.grounded} Grounded
                      </span>
                      {tailoringStats.flagged > 0 && (
                        <span
                          role="alert"
                          className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-900 ring-1 ring-amber-300"
                        >
                          <AlertTriangle className="h-3 w-3 text-amber-700" />
                          {tailoringStats.flagged} Unsupported Claim — Verify
                        </span>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-stone-600">
                    Review each proposed rewrite below and select only the edits you want applied.
                  </p>
                </div>

                {/* Missing Qualifications Honesty Panel */}
                {proposal.missingQualifications.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                      <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                      Missing Qualifications (Flagged Honestly — Not Fabricated)
                    </div>
                    <p className="text-[11px] text-amber-900">
                      These requirements were not found in your master profile and were intentionally
                      left out of proposed rewrites:
                    </p>
                    <ul className="flex flex-wrap gap-1.5">
                      {proposal.missingQualifications.map((q, idx) => (
                        <li
                          key={idx}
                          className="rounded-md border border-amber-200 bg-white px-2 py-1 text-xs text-amber-950"
                        >
                          {q}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Proposed Summary Vertical Diff Card */}
                <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-3.5 py-2.5">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approveSummary}
                        onChange={(e) => setApproveSummary(e.target.checked)}
                        className="rounded border-stone-300 text-[#3730A3] focus:ring-[#3730A3]"
                      />
                      <span className="text-xs font-semibold text-stone-900">
                        Proposed Summary
                      </span>
                    </label>
                    {proposal.summaryGrounded ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                        <CheckCircle2 className="h-3 w-3 text-emerald-700" /> Grounded
                      </span>
                    ) : (
                      <span
                        role="alert"
                        className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900 ring-1 ring-amber-300"
                      >
                        <AlertTriangle className="h-3 w-3 text-amber-700" /> Unsupported Claim —
                        Verify
                      </span>
                    )}
                  </div>

                  <div className="divide-y divide-stone-200">
                    {!proposal.summaryGrounded && proposal.summaryWarning && (
                      <div
                        role="alert"
                        className="bg-amber-50 px-3.5 py-2 text-[11px] text-amber-900"
                      >
                        {proposal.summaryWarning}
                      </div>
                    )}
                    <div className="bg-stone-50/60 px-3.5 py-2.5 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                        Original Summary
                      </div>
                      <p className="text-xs leading-relaxed text-stone-700">
                        {activeProfile.basics.summary || '—'}
                      </p>
                    </div>
                    <div className="border-l-2 border-[#3730A3] bg-indigo-50/25 px-3.5 py-2.5 space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3730A3]">
                        Proposed Tailored Summary
                      </div>
                      <p className="text-xs leading-relaxed text-stone-900">
                        {proposal.suggestedSummary}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Per-Role Work Rewrites (Vertical Full-Width Diff Cards, <= 2 nesting levels) */}
                {proposal.workRewrites.map((rw) => {
                  const checked = Boolean(approvedWorkIds[rw.workId]);
                  const hasFlagged = rw.proposedHighlights.some((h) => !h.grounded);
                  return (
                    <div
                      key={rw.workId}
                      className={`rounded-lg border bg-white overflow-hidden transition ${
                        checked ? 'border-[#3730A3]/60' : 'border-stone-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-3.5 py-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setApprovedWorkIds((prev) => ({
                                ...prev,
                                [rw.workId]: e.target.checked,
                              }))
                            }
                            className="rounded border-stone-300 text-[#3730A3] focus:ring-[#3730A3]"
                          />
                          <span className="truncate text-xs font-semibold text-stone-900">
                            {rw.position} — {rw.company}
                          </span>
                        </label>
                        {hasFlagged ? (
                          <span
                            role="alert"
                            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900 ring-1 ring-amber-300"
                          >
                            <AlertTriangle className="h-3 w-3 text-amber-700" />
                            Verify Claims
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                            <CheckCircle2 className="h-3 w-3 text-emerald-700" />
                            All Grounded
                          </span>
                        )}
                      </div>

                      <div className="divide-y divide-stone-200">
                        {/* Original Highlights */}
                        <div className="bg-stone-50/60 px-3.5 py-2.5 space-y-1.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                            Original Bullets
                          </div>
                          <ul className="space-y-1 text-xs text-stone-600">
                            {rw.originalHighlights.map((orig, idx) => (
                              <li key={idx} className="leading-relaxed">
                                • {orig}
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Proposed Grounded Highlights */}
                        <div className="px-3.5 py-3 space-y-2.5">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-[#3730A3]">
                            Proposed Rewrites &amp; Provenance
                          </div>
                          <ul className="divide-y divide-stone-100">
                            {rw.proposedHighlights.map((claim, idx) => (
                              <li
                                key={idx}
                                className={`py-2 first:pt-0 last:pb-0 space-y-1.5 text-xs ${
                                  claim.grounded
                                    ? ''
                                    : 'border-l-2 border-amber-500 bg-amber-50/50 pl-2.5 rounded-r'
                                }`}
                              >
                                <p className="leading-relaxed text-stone-900">• {claim.text}</p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {claim.grounded ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                                      <CheckCircle2 className="h-2.5 w-2.5 text-emerald-700" />
                                      Grounded
                                    </span>
                                  ) : (
                                    <span
                                      role="alert"
                                      className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-950 ring-1 ring-amber-300"
                                    >
                                      <AlertTriangle className="h-2.5 w-2.5 text-amber-700" />
                                      Unsupported Claim — Verify
                                    </span>
                                  )}
                                  {claim.sourceItemIds.map((srcId) => (
                                    <span
                                      key={srcId}
                                      className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[10px] text-stone-600"
                                    >
                                      src:{srcId}
                                    </span>
                                  ))}
                                </div>
                                {!claim.grounded && claim.warning && (
                                  <p role="alert" className="text-[11px] text-amber-900">
                                    {claim.warning}
                                  </p>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Approval Action Bar */}
                <div className="sticky bottom-0 rounded-lg border border-stone-200 bg-white px-3.5 py-3 shadow-sm space-y-2.5">
                  <div className="text-xs text-stone-600">
                    Selected:{' '}
                    <strong className="text-stone-900">
                      {approveSummary ? 'Summary + ' : ''}
                      {approvedWorkIdList.length} role{approvedWorkIdList.length === 1 ? '' : 's'}
                    </strong>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    {onForkTailoredProfile && (
                      <button
                        type="button"
                        disabled={!approveSummary && approvedWorkIdList.length === 0}
                        onClick={handleForkApprovedTailoring}
                        className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-40 transition"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        Fork to New Branch
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!approveSummary && approvedWorkIdList.length === 0}
                      onClick={handleApplyApprovedTailoring}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Apply to Branch
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= 2. RESUME IMPORT / PARSER ================= */}
        {subTab === 'import' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    Upload PDF or Paste Existing Resume
                  </h3>
                  <p className="text-xs text-stone-600">
                    PDF text is extracted locally in your browser before sending to your connected
                    AI provider.
                  </p>
                </div>
                <div>
                  <input
                    ref={pdfFileInputRef}
                    type="file"
                    accept=".pdf,.txt,.md,application/pdf,text/plain"
                    onChange={(e) => void handleResumeFileUpload(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={extractingPdf}
                    onClick={() => pdfFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50"
                  >
                    {extractingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3730A3]" />
                    ) : (
                      <FileUp className="h-3.5 w-3.5 text-[#3730A3]" />
                    )}
                    {extractingPdf ? 'Extracting…' : 'Upload PDF / Text'}
                  </button>
                </div>
              </div>

              <textarea
                rows={8}
                value={rawResumeText}
                onChange={(e) => setRawResumeText(e.target.value)}
                placeholder="Paste your resume or CV text here, or upload a PDF above…"
                className={INPUT_CLS + ' font-code leading-relaxed'}
              />

              <div className="flex items-center justify-between gap-2">
                <span className="font-code text-[11px] tabular-nums text-stone-500">
                  {rawResumeText.length.toLocaleString()} chars
                </span>
                <button
                  type="button"
                  disabled={parsingResume || !rawResumeText.trim()}
                  onClick={() => void handleParseResume()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                >
                  {parsingResume ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  {parsingResume ? 'Parsing Resume…' : 'Parse with AI'}
                </button>
              </div>

              {parseError && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
                >
                  {parseError}
                </div>
              )}
            </div>

            {parsedResult && (
              <div className="rounded-lg border border-emerald-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/50 px-4 py-3">
                  <div className="min-w-0">
                    <h4 className="font-editorial text-base font-semibold text-stone-900 truncate">
                      {parsedResult.profile.basics.name || 'Parsed Profile'}
                    </h4>
                    <p className="text-xs text-stone-600 truncate">
                      {parsedResult.profile.basics.label || 'Review extracted sections before applying'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyParsedProfile(parsedResult.profile)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#312E81] transition"
                  >
                    <Check className="h-3.5 w-3.5" /> Apply Parsed Profile
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                    {(
                      [
                        ['Experience', parsedResult.profile.work.length],
                        ['Education', parsedResult.profile.education.length],
                        ['Projects', parsedResult.profile.projects.length],
                        ['Skills', parsedResult.profile.skills.length],
                        ['Publications', parsedResult.profile.publications.length],
                        ['Grants', parsedResult.profile.grants.length],
                        ['Talks', parsedResult.profile.talks.length],
                        ['Awards', parsedResult.profile.awards.length],
                      ] as const
                    )
                      .filter(([, count]) => count > 0)
                      .map(([label, count]) => (
                        <span
                          key={label}
                          className="rounded-full bg-stone-100 px-2.5 py-0.5 text-stone-700"
                        >
                          {label}: <strong className="text-stone-900">{count}</strong>
                        </span>
                      ))}
                  </div>

                  {parsedResult.warnings.length > 0 && (
                    <div
                      role="status"
                      className="rounded-md border border-amber-200 bg-amber-50/70 p-3 space-y-1"
                    >
                      <div className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-700" />
                        Parser Notices
                      </div>
                      <ul className="list-disc pl-4 text-xs text-amber-900 space-y-0.5">
                        {parsedResult.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      aria-expanded={showParsedJson}
                      onClick={() => setShowParsedJson((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900"
                    >
                      {showParsedJson ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Inspect raw JSON
                    </button>
                    {showParsedJson && (
                      <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-stone-50 p-3 font-code text-[11px] text-stone-700">
                        {JSON.stringify(parsedResult.profile, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= 3. GUIDED PROFILE COACH ================= */}
        {subTab === 'guided' && (
          <div className="space-y-3">
            {/* Topic Selector Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {GUIDED_TOPICS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleSwitchGuidedTopic(t.id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    guidedTopic === t.id
                      ? 'bg-stone-900 text-white'
                      : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Conversation Transcript */}
            <div className="rounded-lg border border-stone-200 bg-white p-3.5 space-y-3 min-h-[260px]">
              {guidedTurns.map((turn) => {
                const rawOpen = Boolean(expandedPatchJson[turn.id]);
                const summaryLines = turn.patch ? summarizePatchPlainEnglish(turn.patch) : [];
                return (
                  <div
                    key={turn.id}
                    className={`flex flex-col gap-2 ${
                      turn.role === 'user' ? 'items-end' : 'items-start'
                    }`}
                  >
                    <div
                      className={`max-w-[92%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                        turn.role === 'user'
                          ? 'bg-stone-900 text-white'
                          : 'bg-stone-100 text-stone-800'
                      }`}
                    >
                      {turn.text}
                    </div>

                    {turn.patch && (
                      <div className="w-full rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-900">
                            <Sparkles className="h-3.5 w-3.5 text-[#3730A3]" />
                            Suggested Profile Update
                          </span>
                          {turn.patchApplied ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                              <Check className="h-3 w-3" /> Applied
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                if (turn.patch) handleApplyTurnPatch(turn.id, turn.patch);
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-[#3730A3] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#312E81] transition"
                            >
                              <Check className="h-3 w-3" /> Apply Patch
                            </button>
                          )}
                        </div>

                        <ul className="space-y-0.5 text-xs text-stone-700">
                          {summaryLines.map((line, i) => (
                            <li key={i}>• {line}</li>
                          ))}
                        </ul>

                        <div>
                          <button
                            type="button"
                            aria-expanded={rawOpen}
                            onClick={() =>
                              setExpandedPatchJson((prev) => ({ ...prev, [turn.id]: !rawOpen }))
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-600 hover:text-stone-900"
                          >
                            {rawOpen ? (
                              <ChevronDown className="h-3 w-3" />
                            ) : (
                              <ChevronRight className="h-3 w-3" />
                            )}
                            View raw JSON
                          </button>
                          {rawOpen && (
                            <pre className="mt-1.5 max-h-44 overflow-auto rounded bg-white p-2 font-code text-[11px] text-stone-700">
                              {JSON.stringify(turn.patch, null, 2)}
                            </pre>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {guidedBusy && (
                <div className="inline-flex items-center gap-2 text-xs text-stone-600">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3730A3]" />
                  Structuring your notes…
                </div>
              )}
            </div>

            {guidedError && (
              <div
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
              >
                {guidedError}
              </div>
            )}

            <form onSubmit={(e) => void handleSendGuidedAnswer(e)} className="flex items-end gap-2">
              <textarea
                rows={3}
                value={guidedInput}
                onChange={(e) => setGuidedInput(e.target.value)}
                placeholder="Share your project impact, role metrics, or career notes…"
                className={INPUT_CLS + ' resize-none leading-relaxed'}
              />
              <button
                type="submit"
                disabled={guidedBusy || !guidedInput.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[#3730A3] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#312E81] disabled:opacity-40 transition"
              >
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default AiAssistantPanel;
