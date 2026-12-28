import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileUp,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  Unlock,
  Wand2,
} from 'lucide-react';
import type {
  AIProviderConfig,
  AIProviderId,
  CareerProfile,
  TailoringProposal,
} from '../../types/career';
import { DEFAULT_MODELS } from '../../ai/providers';
import {
  clearSessionConfig,
  deleteEncryptedVault,
  getSessionConfig,
  hasEncryptedVault,
  saveEncryptedConfig,
  setSessionConfig,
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
  onApplyGuidedPatch: (patch: Partial<CareerProfile>) => void;
}

type AiSubTab = 'import' | 'guided' | 'tailor';

interface GuidedTurn {
  id: string;
  role: 'coach' | 'user';
  text: string;
  patch?: Partial<CareerProfile>;
  patchApplied?: boolean;
}

const PROVIDER_LABELS: Record<AIProviderId, string> = {
  openai: 'OpenAI',
  anthropic: 'Anthropic (Claude)',
  gemini: 'Google Gemini',
  custom: 'Custom OpenAI-Compatible',
};

const DEFAULT_GUIDED_TOPIC = {
  id: 'work',
  label: 'Work Experience',
  starter:
    'Tell me about a recent role or major project you led—what problem did you solve, what tech did you use, and what measurable impact did it achieve?',
} as const;

const GUIDED_TOPICS = [
  DEFAULT_GUIDED_TOPIC,
  {
    id: 'publications',
    label: 'Publications & Research',
    starter:
      'Share a paper, preprint, or thesis milestone you want to add—include title, co-authors, venue/year, and key contribution.',
  },
  {
    id: 'projects',
    label: 'Projects & Open Source',
    starter:
      'Describe an open-source library, prototype, or side project you built, including links, architecture highlights, or adoption numbers.',
  },
  {
    id: 'basics',
    label: 'Summary & Positioning',
    starter:
      'How would you describe your core technical identity and target roles in 2–3 sentences?',
  },
  {
    id: 'education',
    label: 'Education & Honors',
    starter:
      'Share a degree, thesis topic, advisor, or fellowship/award you want structured cleanly into your profile.',
  },
];

const INPUT_CLS =
  'w-full rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs text-stone-900 placeholder:text-stone-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/15 transition';

export function AiAssistantPanel({
  masterProfile,
  activeProfile,
  onApplyParsedProfile,
  onApplyTailoredProfile,
  onApplyGuidedPatch,
}: AiAssistantPanelProps) {
  const [subTab, setSubTab] = useState<AiSubTab>('tailor');

  // --- BYOK Key Vault State ---
  const [vaultExpanded, setVaultExpanded] = useState(true);
  const [provider, setProvider] = useState<AIProviderId>('openai');
  const [model, setModel] = useState<string>(DEFAULT_MODELS.openai);
  const [apiKey, setApiKey] = useState<string>('');
  const [baseUrl, setBaseUrl] = useState<string>('');
  const [showKey, setShowKey] = useState(false);

  const [storageMode, setStorageMode] = useState<'session' | 'encrypted'>('session');
  const [vaultPassphrase, setVaultPassphrase] = useState('');
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [vaultExists, setVaultExists] = useState<boolean>(() => {
    try {
      return hasEncryptedVault();
    } catch {
      return false;
    }
  });
  const [sessionActive, setSessionActive] = useState<boolean>(false);
  const [vaultStatus, setVaultStatus] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);

  // Sync existing session config on mount
  useEffect(() => {
    const existing = getSessionConfig();
    if (existing) {
      setProvider(existing.provider);
      setModel(existing.model);
      setApiKey(existing.apiKey);
      setBaseUrl(existing.baseUrl ?? '');
      setSessionActive(true);
      setVaultExpanded(false);
    }
  }, []);

  // --- Sub-tab 1: Resume Import / Parser ---
  const [rawResumeText, setRawResumeText] = useState('');
  const [extractingPdf, setExtractingPdf] = useState(false);
  const [parsingResume, setParsingResume] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsedResult, setParsedResult] = useState<{
    profile: CareerProfile;
    warnings: string[];
  } | null>(null);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);

  // --- Sub-tab 2: Guided Builder ---
  const [guidedTopic, setGuidedTopic] = useState<string>(DEFAULT_GUIDED_TOPIC.id);
  const [guidedTurns, setGuidedTurns] = useState<GuidedTurn[]>([
    {
      id: 'starter-0',
      role: 'coach',
      text: DEFAULT_GUIDED_TOPIC.starter,
    },
  ]);
  const [guidedInput, setGuidedInput] = useState('');
  const [guidedBusy, setGuidedBusy] = useState(false);
  const [guidedError, setGuidedError] = useState<string | null>(null);

  // --- Sub-tab 3: Grounded JD Tailoring ---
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
    if (apiKey.trim() || (provider === 'custom' && baseUrl.trim())) {
      const cfg: AIProviderConfig = {
        provider,
        model: model.trim() || DEFAULT_MODELS[provider],
        apiKey: apiKey.trim(),
        ...(provider === 'custom' && baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
      };
      setSessionConfig(cfg);
      setSessionActive(true);
      return cfg;
    }
    setVaultExpanded(true);
    throw new Error(
      'Please configure your BYOK provider API key in the Key Vault Bar above (keys stay strictly in your browser).'
    );
  }

  function handleProviderChange(nextProvider: AIProviderId) {
    setProvider(nextProvider);
    setModel(DEFAULT_MODELS[nextProvider]);
    setVaultError(null);
  }

  async function handleSaveVaultConfig(e: React.FormEvent) {
    e.preventDefault();
    setVaultError(null);
    setVaultStatus(null);

    if (provider !== 'custom' && !apiKey.trim()) {
      setVaultError(`Enter an API key for ${PROVIDER_LABELS[provider]}.`);
      return;
    }
    if (provider === 'custom' && !baseUrl.trim()) {
      setVaultError('Enter a Custom Base URL (e.g., https://openrouter.ai/api/v1).');
      return;
    }

    const cfg: AIProviderConfig = {
      provider,
      model: model.trim() || DEFAULT_MODELS[provider],
      apiKey: apiKey.trim(),
      ...(provider === 'custom' && baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
    };

    if (storageMode === 'session') {
      setSessionConfig(cfg);
      setSessionActive(true);
      setVaultStatus('Saved to browser session memory (automatically cleared on reload).');
      setVaultExpanded(false);
      return;
    }

    if (!vaultPassphrase.trim()) {
      setVaultError('Enter a passphrase to encrypt your key with WebCrypto AES-GCM.');
      return;
    }

    setVaultBusy(true);
    try {
      await saveEncryptedConfig(cfg, vaultPassphrase);
      setVaultExists(true);
      setSessionActive(true);
      setVaultPassphrase('');
      setVaultStatus('Encrypted with AES-GCM (PBKDF2) and stored locally in your browser.');
      setVaultExpanded(false);
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Failed to encrypt key vault.');
    } finally {
      setVaultBusy(false);
    }
  }

  async function handleUnlockVault(e: React.FormEvent) {
    e.preventDefault();
    setVaultError(null);
    setVaultStatus(null);
    setVaultBusy(true);
    try {
      const unlocked = await unlockEncryptedConfig(unlockPassphrase);
      setProvider(unlocked.provider);
      setModel(unlocked.model);
      setApiKey(unlocked.apiKey);
      setBaseUrl(unlocked.baseUrl ?? '');
      setSessionActive(true);
      setUnlockPassphrase('');
      setVaultStatus('Encrypted browser vault unlocked for this session.');
      setVaultExpanded(false);
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Unable to unlock vault.');
    } finally {
      setVaultBusy(false);
    }
  }

  function handleLockSession() {
    clearSessionConfig();
    setSessionActive(false);
    setApiKey('');
    setVaultStatus('Session memory cleared.');
  }

  function handleDeleteVault() {
    deleteEncryptedVault();
    clearSessionConfig();
    setVaultExists(false);
    setSessionActive(false);
    setApiKey('');
    setVaultStatus('Encrypted browser vault deleted.');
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
          setParseError('No selectable text could be extracted from this PDF. Try pasting text directly.');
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
      setParseError(err instanceof Error ? err.message : 'Configure API key first.');
      return;
    }

    setParsingResume(true);
    try {
      const res = await parseResumeWithAI(cfg, rawResumeText);
      setParsedResult(res);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'AI resume parsing failed.');
    } finally {
      setParsingResume(false);
    }
  }

  // --- Guided Builder Handlers ---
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
      setGuidedError(err instanceof Error ? err.message : 'Configure API key first.');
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
      setGuidedError(err instanceof Error ? err.message : 'Guided builder request failed.');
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
      setTailorError(err instanceof Error ? err.message : 'Configure API key first.');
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

  function handleApplyApprovedTailoring() {
    if (!proposal) return;
    if (!approveSummary && approvedWorkIdList.length === 0) return;
    const nextProfile = applyApprovedTailoring(
      activeProfile,
      proposal,
      approvedWorkIdList,
      approveSummary
    );
    const msg = `AI-tailored for ${proposal.targetRole} (${approvedWorkIdList.length} role${
      approvedWorkIdList.length === 1 ? '' : 's'
    }${approveSummary ? ' + summary' : ''})`;
    onApplyTailoredProfile(nextProfile, msg);
    setTailorAppliedNotice(`Applied approved changes: ${msg}`);
  }

  return (
    <div className="flex h-full flex-col bg-stone-50 text-stone-900">
      {/* Header + BYOK Key Vault Bar */}
      <div className="border-b border-stone-200 bg-white px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
              Client-Side BYOK AI Workbench
            </h2>
            <p className="text-xs text-stone-500">
              Grounded parsing, guided coaching &amp; provenance-checked JD tailoring
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 ring-1 ring-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Keys stay in your browser — never sent to our server
          </span>
        </div>

        {/* BYOK Key Vault Bar */}
        <div className="rounded-lg border border-stone-200 bg-stone-50/80 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setVaultExpanded((v) => !v)}
              className="flex items-center gap-2 text-left text-xs font-semibold text-stone-800"
            >
              <KeyRound className="h-3.5 w-3.5 text-indigo-600" />
              <span>BYOK Key Vault</span>
              {sessionActive ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-code text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                  <Unlock className="h-2.5 w-2.5" />
                  {PROVIDER_LABELS[provider]} · {model || DEFAULT_MODELS[provider]}
                </span>
              ) : vaultExists ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200">
                  <Lock className="h-2.5 w-2.5" /> Encrypted Vault Locked
                </span>
              ) : (
                <span className="rounded-full bg-stone-200/80 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                  Not Configured
                </span>
              )}
              {vaultExpanded ? (
                <ChevronUp className="h-3.5 w-3.5 text-stone-400" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5 text-stone-400" />
              )}
            </button>

            <div className="flex items-center gap-1.5">
              {sessionActive && (
                <button
                  type="button"
                  onClick={handleLockSession}
                  className="inline-flex items-center gap-1 rounded border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-100"
                >
                  <Lock className="h-3 w-3" /> Lock / Clear Session
                </button>
              )}
              {vaultExists && (
                <button
                  type="button"
                  onClick={handleDeleteVault}
                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3 w-3" /> Delete Vault
                </button>
              )}
            </div>
          </div>

          {vaultExpanded && (
            <div className="border-t border-stone-200 bg-white p-3.5 space-y-3">
              {/* Unlock Existing Encrypted Vault Prompt */}
              {vaultExists && !sessionActive && (
                <form
                  onSubmit={handleUnlockVault}
                  className="rounded-md border border-amber-200 bg-amber-50/60 p-3 space-y-2"
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                    <Lock className="h-3.5 w-3.5 text-amber-700" />
                    Unlock Saved Encrypted Key Vault (WebCrypto AES-GCM)
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="password"
                      value={unlockPassphrase}
                      onChange={(e) => setUnlockPassphrase(e.target.value)}
                      placeholder="Enter your vault passphrase…"
                      className={INPUT_CLS}
                    />
                    <button
                      type="submit"
                      disabled={vaultBusy || !unlockPassphrase}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-40"
                    >
                      <Unlock className="h-3.5 w-3.5" /> Unlock
                    </button>
                  </div>
                </form>
              )}

              {/* Provider & Key Form */}
              <form onSubmit={handleSaveVaultConfig} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                      Provider
                    </label>
                    <select
                      aria-label="AI Provider"
                      value={provider}
                      onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
                      className={INPUT_CLS}
                    >
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic (Claude)</option>
                      <option value="gemini">Google Gemini</option>
                      <option value="custom">Custom OpenAI-Compatible</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                      Model
                    </label>
                    <input
                      type="text"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder={DEFAULT_MODELS[provider]}
                      className={INPUT_CLS + ' font-code'}
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                      API Key
                    </label>
                    <div className="relative">
                      <input
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={provider === 'custom' ? 'Optional for local Ollama' : 'sk-... / AIza...'}
                        className={INPUT_CLS + ' pr-8 font-code'}
                      />
                      <button
                        type="button"
                        onClick={() => setShowKey((s) => !s)}
                        title={showKey ? 'Hide key' : 'Show key'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700"
                      >
                        {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                {provider === 'custom' && (
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                      Custom Base URL (OpenRouter, Ollama, vLLM, etc.)
                    </label>
                    <input
                      type="url"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://openrouter.ai/api/v1"
                      className={INPUT_CLS + ' font-code'}
                    />
                  </div>
                )}

                {/* Storage Mode Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-stone-200 bg-stone-50 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="vaultStorageMode"
                        checked={storageMode === 'session'}
                        onChange={() => setStorageMode('session')}
                        className="text-indigo-600"
                      />
                      <span className="font-medium text-stone-800">Session Memory (Default)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        name="vaultStorageMode"
                        checked={storageMode === 'encrypted'}
                        onChange={() => setStorageMode('encrypted')}
                        className="text-indigo-600"
                      />
                      <span className="font-medium text-stone-800">
                        Save Encrypted to Browser (AES-GCM)
                      </span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={vaultBusy}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    {vaultBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {storageMode === 'encrypted' ? 'Encrypt & Save' : 'Use in Session'}
                  </button>
                </div>

                {storageMode === 'encrypted' && (
                  <div>
                    <label className="block text-[10px] font-medium uppercase tracking-wider text-stone-500 mb-1">
                      Encryption Passphrase (PBKDF2 120,000 iterations + AES-GCM 256-bit)
                    </label>
                    <input
                      type="password"
                      value={vaultPassphrase}
                      onChange={(e) => setVaultPassphrase(e.target.value)}
                      placeholder="Choose a strong passphrase to protect your key locally…"
                      className={INPUT_CLS}
                    />
                  </div>
                )}
              </form>

              {vaultStatus && (
                <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> {vaultStatus}
                </p>
              )}
              {vaultError && (
                <p role="alert" className="text-xs font-medium text-rose-700 flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" /> {vaultError}
                </p>
              )}
            </div>
          )}
        </div>

        {/* 3 Workflow Sub-Tabs */}
        <div className="inline-flex flex-wrap rounded-md border border-stone-200 bg-stone-100/80 p-0.5">
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'import'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" />
            Resume Import / Parser
          </button>
          <button
            type="button"
            onClick={() => setSubTab('guided')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'guided'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Guided Builder
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tailor')}
            className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'tailor'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Target className="h-3.5 w-3.5" />
            JD Tailoring (Grounded)
          </button>
        </div>
      </div>

      {/* Scrollable Sub-Tab Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* ================= 1. RESUME IMPORT / PARSER ================= */}
        {subTab === 'import' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    Upload PDF or Paste Existing Resume
                  </h3>
                  <p className="text-xs text-stone-500">
                    PDF text is extracted locally in your browser before sending directly to your chosen provider.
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
                    className="inline-flex items-center gap-1.5 rounded-md border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-50"
                  >
                    {extractingPdf ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <FileUp className="h-3.5 w-3.5 text-indigo-600" />
                    )}
                    {extractingPdf ? 'Extracting PDF text…' : 'Upload PDF / Text'}
                  </button>
                </div>
              </div>

              <textarea
                rows={9}
                value={rawResumeText}
                onChange={(e) => setRawResumeText(e.target.value)}
                placeholder="Paste your resume or CV text here, or upload a PDF above…"
                className={INPUT_CLS + ' font-code leading-relaxed'}
              />

              <div className="flex items-center justify-between">
                <span className="font-code text-[11px] text-stone-400">
                  {rawResumeText.length.toLocaleString()} chars
                </span>
                <button
                  type="button"
                  disabled={parsingResume || !rawResumeText.trim()}
                  onClick={() => void handleParseResume()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  {parsingResume ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  {parsingResume ? 'Parsing into CareerProfile…' : 'Parse with AI'}
                </button>
              </div>

              {parseError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  {parseError}
                </div>
              )}
            </div>

            {parsedResult && (
              <div className="rounded-lg border border-emerald-200 bg-white overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/50 px-4 py-3">
                  <div>
                    <h4 className="font-editorial text-base font-semibold text-stone-900">
                      Parsed Preview: {parsedResult.profile.basics.name || 'Unnamed Profile'}
                    </h4>
                    <p className="text-xs text-stone-600">
                      {parsedResult.profile.basics.label || 'Review extracted sections before applying'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onApplyParsedProfile(parsedResult.profile)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <Check className="h-3.5 w-3.5" /> Apply Parsed Profile
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex flex-wrap gap-1.5 text-[11px]">
                    {[
                      ['Work', parsedResult.profile.work.length],
                      ['Education', parsedResult.profile.education.length],
                      ['Projects', parsedResult.profile.projects.length],
                      ['Skills', parsedResult.profile.skills.length],
                      ['Publications', parsedResult.profile.publications.length],
                      ['Grants', parsedResult.profile.grants.length],
                      ['Talks', parsedResult.profile.talks.length],
                      ['Awards', parsedResult.profile.awards.length],
                    ].map(([label, count]) => (
                      <span
                        key={String(label)}
                        className="rounded-full bg-stone-100 px-2.5 py-0.5 font-code text-stone-700"
                      >
                        {label}: <strong>{count}</strong>
                      </span>
                    ))}
                  </div>

                  {parsedResult.warnings.length > 0 && (
                    <div className="rounded-md border border-amber-200 bg-amber-50/70 p-3 space-y-1">
                      <div className="text-xs font-semibold text-amber-900 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                        Parser Notices
                      </div>
                      <ul className="list-disc pl-4 text-xs text-amber-800 space-y-0.5">
                        {parsedResult.warnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <details className="rounded-md border border-stone-200 bg-stone-50 p-2.5">
                    <summary className="cursor-pointer text-xs font-medium text-stone-700">
                      Inspect Structured JSON Output
                    </summary>
                    <pre className="mt-2 max-h-60 overflow-auto font-code text-[11px] text-stone-700">
                      {JSON.stringify(parsedResult.profile, null, 2)}
                    </pre>
                  </details>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================= 2. GUIDED BUILDER ================= */}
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
                      ? 'bg-slate-900 text-white'
                      : 'border border-stone-200 bg-white text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Conversation Transcript */}
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3 min-h-[260px]">
              {guidedTurns.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col gap-2 ${
                    turn.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      turn.role === 'user'
                        ? 'bg-slate-900 text-white'
                        : 'border border-stone-200 bg-stone-50 text-stone-800'
                    }`}
                  >
                    {turn.text}
                  </div>

                  {turn.patch && (
                    <div className="w-full max-w-[95%] rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-950">
                          <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                          Structured Profile Patch ({Object.keys(turn.patch).join(', ')})
                        </span>
                        {turn.patchApplied ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                            <Check className="h-3 w-3" /> Applied
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleApplyTurnPatch(turn.id, turn.patch!)}
                            className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                          >
                            <Check className="h-3 w-3" /> Apply Patch
                          </button>
                        )}
                      </div>
                      <pre className="max-h-44 overflow-auto rounded border border-indigo-100 bg-white p-2 font-code text-[11px] text-stone-700">
                        {JSON.stringify(turn.patch, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              ))}

              {guidedBusy && (
                <div className="inline-flex items-center gap-2 text-xs text-stone-500">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                  Structuring your notes &amp; preparing follow-up…
                </div>
              )}
            </div>

            {guidedError && (
              <div
                role="alert"
                className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
              >
                {guidedError}
              </div>
            )}

            <form onSubmit={(e) => void handleSendGuidedAnswer(e)} className="flex items-end gap-2">
              <textarea
                rows={3}
                value={guidedInput}
                onChange={(e) => setGuidedInput(e.target.value)}
                placeholder="Type your career notes, project metrics, or answers naturally…"
                className={INPUT_CLS + ' resize-none leading-relaxed'}
              />
              <button
                type="submit"
                disabled={guidedBusy || !guidedInput.trim()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" /> Send
              </button>
            </form>
          </div>
        )}

        {/* ================= 3. JD TAILORING (GROUNDED) ================= */}
        {subTab === 'tailor' && (
          <div className="space-y-4">
            <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
              <div>
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Target Job Description
                </h3>
                <p className="text-xs text-stone-500">
                  Every proposed rewrite cites provenance IDs from your master profile and is
                  automatically verified client-side for unsupported claims or metrics.
                </p>
              </div>
              <textarea
                rows={6}
                value={jdText}
                onChange={(e) => setJdText(e.target.value)}
                placeholder="Paste the full Job Description (role requirements, responsibilities, preferred skills)…"
                className={INPUT_CLS + ' leading-relaxed'}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-stone-500">
                  Grounded against {masterProfile.work.length} master roles &amp;{' '}
                  {masterProfile.skills.length} skill groups
                </span>
                <button
                  type="button"
                  disabled={tailorBusy || !jdText.trim()}
                  onClick={() => void handleRunTailoring()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  {tailorBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Target className="h-3.5 w-3.5" />
                  )}
                  {tailorBusy ? 'Generating Grounded Proposal…' : 'Tailor to Job Description'}
                </button>
              </div>

              {tailorError && (
                <div
                  role="alert"
                  className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  {tailorError}
                </div>
              )}
            </div>

            {tailorAppliedNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{tailorAppliedNotice}</span>
              </div>
            )}

            {proposal && (
              <div className="space-y-4">
                {/* Summary Bar */}
                <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-editorial text-base font-semibold text-stone-900">
                      Tailoring Proposal: {proposal.targetRole}
                    </h4>
                    <p className="text-xs text-stone-500">
                      Review every diff side-by-side and approve only the edits you want applied.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 font-medium text-emerald-800 ring-1 ring-emerald-200">
                      <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                      {tailoringStats.grounded} Grounded
                    </span>
                    {tailoringStats.flagged > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 font-medium text-amber-900 ring-1 ring-amber-300">
                        <AlertTriangle className="h-3 w-3 text-amber-600" />
                        {tailoringStats.flagged} Unsupported Claim — Verify
                      </span>
                    )}
                  </div>
                </div>

                {/* Missing Qualifications Honesty Panel */}
                {proposal.missingQualifications.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-4 space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-950">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                      Missing Qualifications (Flagged Honestly — Not Fabricated)
                    </div>
                    <p className="text-[11px] text-amber-900/90">
                      These requirements from the job description were not found in your master
                      profile and were intentionally omitted from rewrites:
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

                {/* Proposed Summary Side-by-Side Diff */}
                <div className="rounded-lg border border-stone-200 bg-white p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approveSummary}
                        onChange={(e) => setApproveSummary(e.target.checked)}
                        className="rounded border-stone-300 text-indigo-600"
                      />
                      <span className="text-xs font-semibold text-stone-900">
                        Approve Proposed Summary
                      </span>
                    </label>
                    {proposal.summaryGrounded ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Grounded
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900 ring-1 ring-amber-300">
                        <AlertTriangle className="h-3 w-3 text-amber-600" /> Unsupported Claim —
                        Verify
                      </span>
                    )}
                  </div>

                  {!proposal.summaryGrounded && proposal.summaryWarning && (
                    <div className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                      {proposal.summaryWarning}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="rounded-md border border-stone-200 bg-stone-50 p-3 space-y-1">
                      <div className="font-code text-[10px] uppercase text-stone-500">
                        Current Summary
                      </div>
                      <p className="text-xs leading-relaxed text-stone-700">
                        {activeProfile.basics.summary || '—'}
                      </p>
                    </div>
                    <div className="rounded-md border border-indigo-200 bg-indigo-50/30 p-3 space-y-1">
                      <div className="font-code text-[10px] uppercase text-indigo-700">
                        Proposed Tailored Summary
                      </div>
                      <p className="text-xs leading-relaxed text-stone-900">
                        {proposal.suggestedSummary}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Per-Role Work Rewrites with Provenance & Grounding Verification */}
                {proposal.workRewrites.map((rw) => {
                  const checked = Boolean(approvedWorkIds[rw.workId]);
                  const hasFlagged = rw.proposedHighlights.some((h) => !h.grounded);
                  return (
                    <div
                      key={rw.workId}
                      className={`rounded-lg border bg-white p-4 space-y-3 transition ${
                        checked ? 'border-indigo-300 ring-1 ring-indigo-500/10' : 'border-stone-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-2.5">
                        <label className="inline-flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setApprovedWorkIds((prev) => ({
                                ...prev,
                                [rw.workId]: e.target.checked,
                              }))
                            }
                            className="rounded border-stone-300 text-indigo-600"
                          />
                          <div>
                            <span className="text-xs font-semibold text-stone-900">
                              {rw.position} — {rw.company}
                            </span>
                            <span className="ml-2 font-code text-[10px] text-stone-400">
                              {rw.workId}
                            </span>
                          </div>
                        </label>
                        {hasFlagged ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-900 ring-1 ring-amber-300">
                            <AlertTriangle className="h-3 w-3 text-amber-600" />
                            Contains unverified claim
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                            All bullets grounded
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Original Highlights */}
                        <div className="rounded-md border border-stone-200 bg-stone-50 p-3 space-y-1.5">
                          <div className="font-code text-[10px] uppercase text-stone-500">
                            Original Bullets
                          </div>
                          <ul className="space-y-1.5 text-xs text-stone-600">
                            {rw.originalHighlights.map((orig, idx) => (
                              <li key={idx} className="leading-relaxed">
                                • {orig}
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Proposed Grounded Highlights */}
                        <div className="rounded-md border border-indigo-200/70 bg-indigo-50/20 p-3 space-y-2.5">
                          <div className="font-code text-[10px] uppercase text-indigo-700">
                            Proposed Rewrites &amp; Provenance
                          </div>
                          <ul className="space-y-2.5">
                            {rw.proposedHighlights.map((claim, idx) => (
                              <li
                                key={idx}
                                className={`rounded border p-2 space-y-1.5 text-xs ${
                                  claim.grounded
                                    ? 'border-stone-200 bg-white'
                                    : 'border-amber-300 bg-amber-50/60'
                                }`}
                              >
                                <p className="leading-relaxed text-stone-900">• {claim.text}</p>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {claim.grounded ? (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800 ring-1 ring-emerald-200">
                                      <CheckCircle2 className="h-2.5 w-2.5 text-emerald-600" />
                                      Grounded
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-950 ring-1 ring-amber-300">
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
                                  <p className="text-[11px] text-amber-900">{claim.warning}</p>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* Sticky Approval Footer */}
                <div className="rounded-lg border border-stone-200 bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs text-stone-600">
                    Approved:{' '}
                    <strong className="text-stone-900">
                      {approveSummary ? 'Summary + ' : ''}
                      {approvedWorkIdList.length} role{approvedWorkIdList.length === 1 ? '' : 's'}
                    </strong>
                  </div>
                  <button
                    type="button"
                    disabled={!approveSummary && approvedWorkIdList.length === 0}
                    onClick={handleApplyApprovedTailoring}
                    className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Apply Approved Changes
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default AiAssistantPanel;
