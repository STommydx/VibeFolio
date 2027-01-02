import React, { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  AIProviderConfig,
  AIProviderId,
  PublicProfileCard,
  ResumeBranch,
  SharingCircle,
  TemplateDefinition,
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
import { clearAllCompilerCaches, getCombinedCacheStats } from '../../compilers/index';
import { AtprotoBridgePanel } from './AtprotoBridgePanel';
import { ApiTokensPanel } from './ApiTokensPanel';

export type SettingsSection = 'ai' | 'integrations' | 'api';

export interface SettingsPageProps {
  activeSection: SettingsSection;
  onChangeSection: (section: SettingsSection) => void;
  user: User | null;
  myPublicCard?: PublicProfileCard;
  circles: SharingCircle[];
  activeBranch: ResumeBranch;
  customTemplates: TemplateDefinition[];
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
}

const PROVIDER_OPTIONS: ReadonlyArray<{ id: AIProviderId; label: string; hint: string }> = [
  { id: 'openai', label: 'OpenAI', hint: 'api.openai.com' },
  { id: 'anthropic', label: 'Anthropic', hint: 'api.anthropic.com' },
  { id: 'gemini', label: 'Google Gemini', hint: 'generativelanguage.googleapis.com' },
  { id: 'custom', label: 'Custom OpenAI-Compatible', hint: 'OpenRouter, Ollama, vLLM, etc.' },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function AiVaultAndCacheSection() {
  const existingSession = getSessionConfig();

  const [provider, setProvider] = useState<AIProviderId>(existingSession?.provider || 'openai');
  const [model, setModel] = useState<string>(
    existingSession?.model || DEFAULT_MODELS[existingSession?.provider || 'openai']
  );
  const [apiKey, setApiKey] = useState<string>(existingSession?.apiKey || '');
  const [baseUrl, setBaseUrl] = useState<string>(existingSession?.baseUrl || '');
  const [showKey, setShowKey] = useState(false);

  const [storageMode, setStorageMode] = useState<'session' | 'vault'>('session');
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [unlockPassphrase, setUnlockPassphrase] = useState('');

  const [activeConfig, setActiveConfig] = useState<AIProviderConfig | null>(() => getSessionConfig());
  const [vaultPresent, setVaultPresent] = useState<boolean>(() => hasEncryptedVault());
  const [busy, setBusy] = useState(false);
  const [confirmDeleteVault, setConfirmDeleteVault] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Local Compiler Cache state
  const [cacheStats, setCacheStats] = useState<{ entries: number; totalBytes: number } | null>(null);
  const [loadingCache, setLoadingCache] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);

  const refreshCacheStats = useCallback(async () => {
    setLoadingCache(true);
    try {
      const stats = await getCombinedCacheStats();
      setCacheStats({ entries: stats.entries, totalBytes: stats.totalBytes });
    } catch {
      setCacheStats({ entries: 0, totalBytes: 0 });
    } finally {
      setLoadingCache(false);
    }
  }, []);

  useEffect(() => {
    void refreshCacheStats();
  }, [refreshCacheStats]);

  function handleProviderChange(next: AIProviderId) {
    setProvider(next);
    setModel(DEFAULT_MODELS[next]);
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);

    const trimmedKey = apiKey.trim();
    const trimmedModel = model.trim() || DEFAULT_MODELS[provider];
    const trimmedBaseUrl = baseUrl.trim();

    if (provider !== 'custom' && !trimmedKey) {
      setNotice({ type: 'error', text: 'Enter your API key before saving.' });
      return;
    }
    if (provider === 'custom' && !trimmedBaseUrl) {
      setNotice({
        type: 'error',
        text: 'Provide a Base URL (e.g., https://openrouter.ai/api/v1) for a custom endpoint.',
      });
      return;
    }

    const config: AIProviderConfig = {
      provider,
      model: trimmedModel,
      apiKey: trimmedKey,
      ...(provider === 'custom' && trimmedBaseUrl ? { baseUrl: trimmedBaseUrl } : {}),
    };

    if (storageMode === 'session') {
      setSessionConfig(config);
      setActiveConfig(getSessionConfig());
      setNotice({
        type: 'success',
        text: `Connected ${provider} (${trimmedModel}) in session memory. It will clear automatically on reload.`,
      });
      return;
    }

    if (passphrase.length < 6) {
      setNotice({
        type: 'error',
        text: 'Use a passphrase of at least 6 characters to encrypt your local key vault.',
      });
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setNotice({ type: 'error', text: 'Passphrases do not match.' });
      return;
    }

    setBusy(true);
    try {
      await saveEncryptedConfig(config, passphrase);
      setActiveConfig(getSessionConfig());
      setVaultPresent(hasEncryptedVault());
      setPassphrase('');
      setConfirmPassphrase('');
      setNotice({
        type: 'success',
        text: 'API key encrypted with AES-GCM + PBKDF2 and loaded into your current session.',
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to encrypt and save key vault.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockVault(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!unlockPassphrase) {
      setNotice({ type: 'error', text: 'Enter your vault passphrase to unlock.' });
      return;
    }

    setBusy(true);
    try {
      const unlocked = await unlockEncryptedConfig(unlockPassphrase);
      setActiveConfig(unlocked);
      setProvider(unlocked.provider);
      setModel(unlocked.model);
      setApiKey(unlocked.apiKey);
      setBaseUrl(unlocked.baseUrl || '');
      setUnlockPassphrase('');
      setNotice({
        type: 'success',
        text: `Unlocked encrypted vault for ${unlocked.provider} (${unlocked.model}).`,
      });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Incorrect passphrase or unreadable vault.',
      });
    } finally {
      setBusy(false);
    }
  }

  function handleLockSession() {
    clearSessionConfig();
    setActiveConfig(null);
    setApiKey('');
    setNotice({
      type: 'success',
      text: 'Cleared active AI key from session memory.',
    });
  }

  function handleDeleteVault() {
    deleteEncryptedVault();
    clearSessionConfig();
    setVaultPresent(false);
    setActiveConfig(null);
    setApiKey('');
    setConfirmDeleteVault(false);
    setNotice({
      type: 'success',
      text: 'Deleted encrypted local AI vault and cleared session memory.',
    });
  }

  async function handleClearCache() {
    setClearingCache(true);
    setNotice(null);
    try {
      await clearAllCompilerCaches();
      await refreshCacheStats();
      setNotice({ type: 'success', text: 'Cleared local document preview cache.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to clear local preview cache.',
      });
    } finally {
      setClearingCache(false);
    }
  }

  const providerLabel = activeConfig
    ? PROVIDER_OPTIONS.find((p) => p.id === activeConfig.provider)?.label || activeConfig.provider
    : null;

  return (
    <div className="space-y-6 text-stone-900">
      <div className="space-y-1">
        <h2 className="font-editorial text-[1.375rem] leading-7 font-semibold tracking-[-0.015em] text-stone-900">
          AI Key Vault (BYOK)
        </h2>
        <p className="text-sm text-stone-600">
          Bring your own OpenAI, Anthropic, Google Gemini, or OpenAI-compatible key for JD tailoring, resume parsing, and coaching.
        </p>
      </div>

      {/* Privacy Trust Callout */}
      <div className="rounded-lg bg-stone-100/80 border border-stone-200 px-4 py-3 text-xs text-stone-700 flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <span>
          Your API keys stay strictly in your browser and are sent directly from your browser to your chosen AI provider — never to VibeFolio servers.
        </span>
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Status & Unlock Strip */}
      <div className="bg-white border border-stone-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                activeConfig
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : vaultPresent
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-stone-100 border-stone-200 text-stone-600'
              }`}
            >
              {activeConfig ? (
                <Unlock className="w-4 h-4" />
              ) : vaultPresent ? (
                <Lock className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
            </div>
            <div>
              <p className="text-sm font-semibold text-stone-900">
                {activeConfig
                  ? `Connected · ${providerLabel}`
                  : vaultPresent
                  ? 'Encrypted Local Vault Locked'
                  : 'No AI Provider Connected'}
              </p>
              <p className="text-xs text-stone-500">
                {activeConfig ? (
                  <>
                    Model: <code className="font-code text-stone-700">{activeConfig.model}</code>
                    {vaultPresent ? ' · Encrypted vault saved locally' : ' · Session memory only'}
                  </>
                ) : vaultPresent ? (
                  'Enter your passphrase below to unlock your saved key for this session.'
                ) : (
                  'Configure a provider below to enable AI tools in the Document Editor.'
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeConfig && (
              <button
                type="button"
                onClick={handleLockSession}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {vaultPresent ? 'Lock Session' : 'Clear Key'}
              </button>
            )}

            {vaultPresent && (
              confirmDeleteVault ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteVault(false)}
                    className="px-2.5 py-1.5 rounded-md border border-stone-200 bg-white text-stone-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteVault}
                    className="px-2.5 py-1.5 rounded-md bg-red-700 text-white hover:bg-red-800"
                  >
                    Confirm Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteVault(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-red-200 bg-white text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Vault
                </button>
              )
            )}
          </div>
        </div>

        {/* Unlock form when vault exists & session is locked */}
        {vaultPresent && !activeConfig && (
          <form
            onSubmit={handleUnlockVault}
            className="pt-3 border-t border-stone-200 flex flex-wrap items-center gap-2"
          >
            <input
              type="password"
              aria-label="Vault passphrase"
              value={unlockPassphrase}
              onChange={(e) => setUnlockPassphrase(e.target.value)}
              placeholder="Enter vault passphrase to unlock…"
              className="flex-1 min-w-[200px] text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            />
            <button
              type="submit"
              disabled={busy || !unlockPassphrase}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50 disabled:opacity-40"
            >
              <Unlock className="w-3.5 h-3.5" />
              {busy ? 'Unlocking…' : 'Unlock Vault'}
            </button>
          </form>
        )}
      </div>

      {/* Provider & Storage Configuration Form */}
      <form
        onSubmit={handleSaveConfig}
        className="bg-white border border-stone-200 rounded-lg p-5 space-y-4"
      >
        <h3 className="font-editorial text-base font-semibold text-stone-900">
          Provider Configuration
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              AI Provider
            </span>
            <select
              value={provider}
              onChange={(e) => handleProviderChange(e.target.value as AIProviderId)}
              className="w-full text-[13px] px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            >
              {PROVIDER_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} ({opt.hint})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              Model ID
            </span>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder={DEFAULT_MODELS[provider]}
              className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            />
          </label>
        </div>

        {provider === 'custom' && (
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              Base URL (OpenAI-Compatible)
            </span>
            <input
              type="url"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://openrouter.ai/api/v1"
              className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            />
          </label>
        )}

        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            API Key {provider === 'custom' && <span className="font-normal normal-case text-stone-500">(optional for local servers)</span>}
          </span>
          <div className="relative">
            <input
              type={showKey ? 'text' : 'password'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder={
                provider === 'openai'
                  ? 'sk-...'
                  : provider === 'anthropic'
                  ? 'sk-ant-...'
                  : provider === 'gemini'
                  ? 'AIza...'
                  : 'Bearer token'
              }
              className="w-full font-code text-xs pl-3 pr-10 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowKey((v) => !v)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-900 p-1"
            >
              {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </label>

        {/* Storage Mode Radios */}
        <div className="space-y-2 pt-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 block">
            Key Storage Mode
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
                storageMode === 'session'
                  ? 'bg-indigo-50 border-indigo-200'
                  : 'bg-white border-stone-200 hover:border-stone-300'
              }`}
            >
              <input
                type="radio"
                name="vault-storage-mode"
                checked={storageMode === 'session'}
                onChange={() => setStorageMode('session')}
                className="mt-0.5 accent-[#3730A3]"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-stone-900 block">
                  Session memory only (default)
                </span>
                <span className="text-[11px] text-stone-600 leading-snug block">
                  Held in memory for this tab only and cleared automatically when you reload.
                </span>
              </div>
            </label>

            <label
              className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
                storageMode === 'vault'
                  ? 'bg-indigo-50 border-indigo-200'
                  : 'bg-white border-stone-200 hover:border-stone-300'
              }`}
            >
              <input
                type="radio"
                name="vault-storage-mode"
                checked={storageMode === 'vault'}
                onChange={() => setStorageMode('vault')}
                className="mt-0.5 accent-[#3730A3]"
              />
              <div className="space-y-0.5">
                <span className="text-xs font-semibold text-stone-900 block">
                  Encrypted local vault
                </span>
                <span className="text-[11px] text-stone-600 leading-snug block">
                  Protected with WebCrypto AES-GCM + PBKDF2 passphrase in this browser.
                </span>
              </div>
            </label>
          </div>
        </div>

        {storageMode === 'vault' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700">Vault Passphrase</span>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-stone-700">Confirm Passphrase</span>
              <input
                type="password"
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                placeholder="Re-enter passphrase"
                className="w-full text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
              />
            </label>
          </div>
        )}

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40 transition"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {busy
              ? 'Encrypting…'
              : storageMode === 'vault'
              ? 'Encrypt & Save Local Vault'
              : 'Save to Session Memory'}
          </button>
        </div>
      </form>

      {/* Card 2: Browser Storage & Local Preview Cache */}
      <div className="bg-white border border-stone-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <HardDrive className="w-4 h-4 text-stone-600 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Browser Storage &amp; Local Preview Cache
              </h3>
              <p className="text-xs text-stone-600">
                Cached typesetting assets and rendered previews stored in your browser for faster PDF updates.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={loadingCache}
            onClick={() => void refreshCacheStats()}
            aria-label="Refresh cache statistics"
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            <RefreshCw className={`w-3 h-3 ${loadingCache ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-stone-100">
          <div className="text-xs text-stone-700 tabular-nums">
            {cacheStats ? (
              <span>
                <strong className="font-semibold text-stone-900">{cacheStats.entries}</strong> cached{' '}
                {cacheStats.entries === 1 ? 'item' : 'items'} ·{' '}
                <strong className="font-semibold text-stone-900">
                  {formatBytes(cacheStats.totalBytes)}
                </strong>{' '}
                used locally
              </span>
            ) : (
              <span className="text-stone-500">Checking local preview cache…</span>
            )}
          </div>

          <button
            type="button"
            disabled={clearingCache}
            onClick={() => void handleClearCache()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-300 disabled:opacity-40 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            {clearingCache ? 'Clearing…' : 'Clear Local Cache'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage({
  activeSection,
  onChangeSection,
  user,
  myPublicCard,
  circles,
  activeBranch,
  customTemplates,
  onSaveCircle,
  onUpdateMyProfile,
  onRequireSignIn,
}: SettingsPageProps) {
  const navItems: ReadonlyArray<{
    id: SettingsSection;
    label: string;
    icon: typeof Sparkles;
  }> = [
    { id: 'ai', label: 'AI Key Vault (BYOK)', icon: Sparkles },
    { id: 'integrations', label: 'Bluesky & ATProto', icon: AtSign },
    { id: 'api', label: 'Developer API & Tokens', icon: KeyRound },
  ];

  return (
    <div className="max-w-[1080px] mx-auto px-4 sm:px-6 py-8 text-stone-900">
      <div className="mb-6 space-y-1">
        <h1 className="font-editorial text-[1.75rem] leading-[2.125rem] font-semibold tracking-[-0.02em] text-stone-900">
          Settings
        </h1>
        <p className="text-sm text-stone-600">
          Manage browser AI credentials, local preview storage, social bridges, and developer tokens.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-[220px_1fr] gap-8 items-start">
        {/* Left Navigation Rail (Sticky on desktop, horizontal pills on mobile) */}
        <aside aria-label="Settings sections" className="md:sticky md:top-20">
          <nav className="flex md:flex-col gap-1 overflow-x-auto pb-1 md:pb-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onChangeSection(item.id)}
                  className={`inline-flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium rounded-md whitespace-nowrap transition text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 ${
                    active
                      ? 'bg-indigo-50 text-[#3730A3] border border-indigo-200'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Right Reading Column */}
        <div className="max-w-[720px] min-w-0">
          {activeSection === 'ai' && <AiVaultAndCacheSection />}

          {activeSection === 'integrations' && (
            <AtprotoBridgePanel
              user={user}
              myPublicCard={myPublicCard}
              circles={circles}
              activeBranch={activeBranch}
              customTemplates={customTemplates}
              onSaveCircle={onSaveCircle}
              onUpdateMyProfile={onUpdateMyProfile}
              onRequireSignIn={onRequireSignIn}
            />
          )}

          {activeSection === 'api' && (
            <ApiTokensPanel
              isAuthenticated={Boolean(user)}
              onRequireSignIn={onRequireSignIn}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
