import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileCode2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal,
  X,
} from 'lucide-react';
import type {
  ApiTokenMetadata,
  ApiTokenScope,
  CreateApiTokenResponse,
} from '../../schemas/openapi';
import {
  createApiToken,
  listApiTokens,
  revokeApiToken,
} from '../../lib/apiTokensClient';

export interface ApiTokensPanelProps {
  isAuthenticated: boolean;
  onRequireSignIn: () => Promise<boolean>;
}

type ExpiryDays = 7 | 30 | 90 | 365;
type TokenStatus = 'active' | 'revoked' | 'expired';

interface ScopeOption {
  scope: ApiTokenScope;
  title: string;
  description: string;
  access: 'Read' | 'Write';
}

interface QuickstartSnippet {
  id: string;
  shortLabel: string;
  title: string;
  method: 'GET' | 'POST';
  endpoint: string;
  scope: ApiTokenScope;
  command: string;
}

const SCOPE_OPTIONS: readonly ScopeOption[] = [
  {
    scope: 'profiles:read',
    title: 'Read Branches & Exports',
    description: 'List resume branches, inspect commits and diffs, and export JSON Resume or BibTeX.',
    access: 'Read',
  },
  {
    scope: 'profiles:write',
    title: 'Write Branches & Imports',
    description: 'Create, update, fork, cherry-pick, or delete tailored branches and import structured data.',
    access: 'Write',
  },
  {
    scope: 'shares:read',
    title: 'Read Share Links',
    description: 'List issued share links and resolve server-redacted share payloads.',
    access: 'Read',
  },
  {
    scope: 'shares:write',
    title: 'Manage Share Links',
    description: 'Create expiring or blind-review share links and revoke active links immediately.',
    access: 'Write',
  },
  {
    scope: 'templates:write',
    title: 'Validate & Publish Templates',
    description: 'Validate and save sanitized custom LaTeX or Typst resume templates.',
    access: 'Write',
  },
];

const EXPIRY_OPTIONS: ReadonlyArray<{ days: ExpiryDays; label: string }> = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 90, label: '90 days' },
  { days: 365, label: '365 days' },
];

const DEFAULT_SCOPES: readonly ApiTokenScope[] = ['profiles:read', 'shares:read'];

function getTokenStatus(token: ApiTokenMetadata, nowMs: number): TokenStatus {
  if (token.revoked) return 'revoked';
  const expMs = Date.parse(token.expiresAt);
  if (!Number.isFinite(expMs) || expMs <= nowMs) return 'expired';
  return 'active';
}

function formatDateShort(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function formatDateTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return new Date(ms).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatExpiryCountdown(expiresAtIso: string, nowMs: number): string {
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return 'Invalid date';
  const diff = expMs - nowMs;
  if (diff <= 0) return 'Expired';
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h left`;
  return `${Math.max(1, totalMinutes)}m left`;
}

function getOrigin(): string {
  if (typeof window !== 'undefined' && window.location.origin) {
    return window.location.origin;
  }
  return 'https://vibefolio.cloud.run';
}

export function ApiTokensPanel({
  isAuthenticated,
  onRequireSignIn,
}: ApiTokensPanelProps) {
  const [tokens, setTokens] = useState<ApiTokenMetadata[]>([]);
  const [loadingTokens, setLoadingTokens] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [minting, setMinting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Generate Token Modal state
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [label, setLabel] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<ApiTokenScope[]>([...DEFAULT_SCOPES]);
  const [expiresInDays, setExpiresInDays] = useState<ExpiryDays>(90);

  // Newly minted token (plaintext displayed once)
  const [mintedToken, setMintedToken] = useState<CreateApiTokenResponse | null>(null);

  // Collapsible Quickstart accordion + active tab
  const [quickstartOpen, setQuickstartOpen] = useState(false);
  const [activeSnippetId, setActiveSnippetId] = useState('list-branches');

  // Copy feedback key
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadTokens = useCallback(async () => {
    setLoadingTokens(true);
    try {
      const list = await listApiTokens();
      setTokens(list);
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to load Personal Access Tokens.',
      });
    } finally {
      setLoadingTokens(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      setTokens([]);
      setMintedToken(null);
      setStatusNotice(null);
      return;
    }

    let cancelled = false;
    setLoadingTokens(true);
    listApiTokens()
      .then((list) => {
        if (!cancelled) {
          setTokens(list);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setStatusNotice({
            type: 'error',
            text: err instanceof Error ? err.message : 'Failed to load Personal Access Tokens.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingTokens(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!generateModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setGenerateModalOpen(false);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [generateModalOpen]);

  const copyToClipboard = useCallback((key: string, value: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(value).catch(() => {});
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  }, []);

  function toggleScope(scope: ApiTokenScope) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? prev.filter((item) => item !== scope) : [...prev, scope]
    );
  }

  async function handleSignIn() {
    setStatusNotice(null);
    setSigningIn(true);
    try {
      await onRequireSignIn();
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Sign-in did not complete.',
      });
    } finally {
      setSigningIn(false);
    }
  }

  async function handleMintToken(e: React.FormEvent) {
    e.preventDefault();
    setStatusNotice(null);

    const trimmedLabel = label.trim();
    if (!trimmedLabel) {
      setStatusNotice({ type: 'error', text: 'Enter a descriptive label for this token.' });
      return;
    }
    if (selectedScopes.length === 0) {
      setStatusNotice({ type: 'error', text: 'Select at least one API scope.' });
      return;
    }

    const ok = await onRequireSignIn();
    if (!ok) return;

    setMinting(true);
    try {
      const created = await createApiToken({
        label: trimmedLabel,
        scopes: selectedScopes,
        expiresInDays,
      });
      setMintedToken(created);
      setTokens((prev) => [created.token, ...prev.filter((t) => t.tokenId !== created.token.tokenId)]);
      setLabel('');
      setSelectedScopes([...DEFAULT_SCOPES]);
      setExpiresInDays(90);
      setNowMs(Date.now());
      setGenerateModalOpen(false);
      setStatusNotice({
        type: 'success',
        text: `Generated Personal Access Token "${created.token.label}".`,
      });
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to generate Personal Access Token.',
      });
    } finally {
      setMinting(false);
    }
  }

  async function handleRevoke(token: ApiTokenMetadata) {
    setStatusNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;

    setRevokingId(token.tokenId);
    try {
      await revokeApiToken(token.tokenId);
      setTokens((prev) =>
        prev.map((item) =>
          item.tokenId === token.tokenId ? { ...item, revoked: true } : item
        )
      );
      setConfirmRevokeId(null);
      if (mintedToken?.token.tokenId === token.tokenId) {
        setMintedToken(null);
      }
      setStatusNotice({
        type: 'success',
        text: `Revoked token "${token.label}". Requests using it are rejected immediately.`,
      });
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to revoke Personal Access Token.',
      });
    } finally {
      setRevokingId(null);
    }
  }

  const sortedTokens = useMemo(() => {
    const rank = (status: TokenStatus): number => {
      if (status === 'active') return 0;
      if (status === 'expired') return 1;
      return 2;
    };
    return [...tokens].sort((a, b) => {
      const statusDiff = rank(getTokenStatus(a, nowMs)) - rank(getTokenStatus(b, nowMs));
      if (statusDiff !== 0) return statusDiff;
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
  }, [tokens, nowMs]);

  const activeTokenCount = useMemo(
    () => tokens.filter((t) => getTokenStatus(t, nowMs) === 'active').length,
    [tokens, nowMs]
  );

  const quickstartSnippets = useMemo<readonly QuickstartSnippet[]>(() => {
    const origin = getOrigin();
    const tokenPlaceholder = 'vf_pat_YOUR_TOKEN';
    return [
      {
        id: 'list-branches',
        shortLabel: 'List Branches',
        title: 'List resume branches',
        method: 'GET',
        endpoint: '/api/v1/branches',
        scope: 'profiles:read',
        command: `curl -sS "${origin}/api/v1/branches" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}"`,
      },
      {
        id: 'export-json-resume',
        shortLabel: 'Export JSON',
        title: 'Export JSON Resume v1.0.0',
        method: 'GET',
        endpoint: '/api/v1/branches/main/export/json-resume',
        scope: 'profiles:read',
        command: `curl -sS "${origin}/api/v1/branches/main/export/json-resume" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}"`,
      },
      {
        id: 'create-blind-share',
        shortLabel: 'Blind Share',
        title: 'Create blind-review share link',
        method: 'POST',
        endpoint: '/api/v1/shares',
        scope: 'shares:write',
        command: `curl -sS -X POST "${origin}/api/v1/shares" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"branchId":"main","label":"Committee Blind Review","audienceTier":"public","blindReview":true,"maskOrganizations":true,"expiresInDays":7}'`,
      },
      {
        id: 'import-bibtex',
        shortLabel: 'Import BibTeX',
        title: 'Import BibTeX publications',
        method: 'POST',
        endpoint: '/api/v1/branches/main/import/bibtex',
        scope: 'profiles:write',
        command: `curl -sS -X POST "${origin}/api/v1/branches/main/import/bibtex" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"bibtex":"@inproceedings{doe2026vibefolio, title={Structured Career Versioning}, author={Doe, Jane}, booktitle={CHI}, year={2026}}","mode":"append","commitMessage":"Sync publications via CLI"}'`,
      },
    ];
  }, []);

  const currentSnippet =
    quickstartSnippets.find((s) => s.id === activeSnippetId) ?? quickstartSnippets[0];

  return (
    <div className="space-y-6 text-stone-900">
      {/* Header + Single OpenAPI Link Pair + Single Primary CTA */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-editorial text-[1.375rem] leading-7 font-semibold tracking-[-0.015em] text-stone-900">
            Developer API &amp; Tokens
          </h2>
          <p className="text-sm text-stone-600">
            Issue scoped, revocable <code className="font-code text-xs text-stone-800">vf_pat_*</code> tokens for scripts and CI against{' '}
            <code className="font-code text-xs text-stone-800">/api/v1/*</code>.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <a
              href="/api/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-stone-700 hover:text-[#3730A3] underline"
            >
              <BookOpen className="w-3.5 h-3.5" />
              OpenAPI 3.1 Docs
              <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="/api/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-stone-600 hover:text-[#3730A3] underline"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              OpenAPI Spec (JSON)
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>

        {isAuthenticated && (
          <button
            type="button"
            onClick={() => setGenerateModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 focus-visible:ring-offset-1"
          >
            <Plus className="w-4 h-4" />
            Generate Token
          </button>
        )}
      </div>

      {statusNotice && (
        <div
          role={statusNotice.type === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
            statusNotice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:bg-black/5 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!isAuthenticated ? (
        <div className="bg-white border border-stone-200 rounded-lg p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4 text-stone-700" />
            </div>
            <div className="space-y-1">
              <h3 className="font-editorial text-base font-semibold text-stone-900">
                Sign in to manage Personal Access Tokens
              </h3>
              <p className="text-xs text-stone-600 leading-relaxed">
                Automate resume exports, BibTeX imports, or expiring blind-review links with least-privilege scoped tokens stored as SHA-256 hashes.
              </p>
            </div>
          </div>

          <div className="divide-y divide-stone-200 border border-stone-200 rounded-lg overflow-hidden">
            {SCOPE_OPTIONS.map((item) => (
              <div key={item.scope} className="px-3.5 py-2.5 flex items-start justify-between gap-3 bg-stone-50/40">
                <div className="space-y-0.5">
                  <code className="font-code text-xs font-semibold text-stone-900">{item.scope}</code>
                  <p className="text-xs text-stone-600">{item.description}</p>
                </div>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-stone-200 text-stone-600 shrink-0">
                  {item.access}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-1">
            <button
              type="button"
              disabled={signingIn}
              onClick={() => void handleSignIn()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-50 transition"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {signingIn ? 'Signing in…' : 'Sign in with Google'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* One-Time Plaintext Token Reveal Alert */}
          {mintedToken && (
            <div
              role="alert"
              className="rounded-lg border-2 border-amber-300 bg-amber-50 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-editorial text-base font-semibold text-stone-900">
                        Token Created: {mintedToken.token.label}
                      </h3>
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">
                        Shown Once
                      </span>
                    </div>
                    <p className="text-xs text-amber-950">
                      Copy this token now — only its SHA-256 hash is retained and it will never be displayed again.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMintedToken(null)}
                  aria-label="Dismiss token banner"
                  className="p-1 rounded border border-amber-300 bg-white/80 text-stone-700 hover:bg-white shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 bg-white border border-amber-300 rounded-md px-3 py-2">
                <code className="font-code text-xs text-stone-900 flex-1 min-w-0 break-all select-all">
                  {mintedToken.plaintextToken}
                </code>
                <button
                  type="button"
                  onClick={() => copyToClipboard('minted-token', mintedToken.plaintextToken)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition shrink-0 ${
                    copiedKey === 'minted-token'
                      ? 'bg-emerald-700 text-white border-emerald-800'
                      : 'bg-stone-900 text-white border-stone-900 hover:bg-stone-800'
                  }`}
                >
                  {copiedKey === 'minted-token' ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy Token
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-amber-900">
                <span>Expires {formatDateShort(mintedToken.token.expiresAt)}</span>
                <span aria-hidden="true">·</span>
                <div className="flex flex-wrap gap-1">
                  {mintedToken.token.scopes.map((scope) => (
                    <code
                      key={scope}
                      className="font-code text-[11px] px-1.5 py-0.5 rounded bg-white border border-amber-200 text-stone-800"
                    >
                      {scope}
                    </code>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Active & Revoked Tokens List — FIRST Above the Fold */}
          <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Personal Access Tokens ({tokens.length})
                </h3>
                <span className="text-xs text-stone-500 tabular-nums">{activeTokenCount} active</span>
              </div>
              <button
                type="button"
                disabled={loadingTokens}
                onClick={() => void loadTokens()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-40"
              >
                <RefreshCw className={`w-3 h-3 ${loadingTokens ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {loadingTokens && tokens.length === 0 ? (
              <div className="p-8 text-center text-xs text-stone-500">
                Loading Personal Access Tokens…
              </div>
            ) : sortedTokens.length === 0 ? (
              <div className="p-8 text-center space-y-2.5">
                <p className="text-sm font-medium text-stone-800">No tokens generated yet</p>
                <p className="text-xs text-stone-500">
                  Generate a scoped token to export resumes or manage share links from your scripts or CI.
                </p>
                <button
                  type="button"
                  onClick={() => setGenerateModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Generate your first token
                </button>
              </div>
            ) : (
              <div className="divide-y divide-stone-200">
                {sortedTokens.map((token) => {
                  const status = getTokenStatus(token, nowMs);
                  const isActive = status === 'active';
                  const isRevoking = revokingId === token.tokenId;
                  const isConfirming = confirmRevokeId === token.tokenId;

                  return (
                    <div
                      key={token.tokenId}
                      className={`p-4 space-y-2.5 ${isActive ? 'bg-white' : 'bg-stone-50/50 opacity-80'}`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-editorial text-[15px] font-semibold text-stone-900">
                              {token.label}
                            </span>
                            {status === 'revoked' ? (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                                Revoked
                              </span>
                            ) : status === 'expired' ? (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                Expired
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                Active
                              </span>
                            )}
                            <code className="font-code text-xs px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                              {token.tokenPrefix}
                            </code>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600 tabular-nums">
                            <span>Created {formatDateShort(token.createdAt)}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-stone-500" />
                              Expires {formatDateShort(token.expiresAt)}
                              {isActive && ` (${formatExpiryCountdown(token.expiresAt, nowMs)})`}
                            </span>
                            {token.lastUsedAt && (
                              <span>Last used {formatDateTime(token.lastUsedAt)}</span>
                            )}
                          </div>
                        </div>

                        {isActive && (
                          isConfirming ? (
                            <div className="flex items-center gap-1.5 text-xs shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmRevokeId(null)}
                                className="px-2.5 py-1 rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isRevoking}
                                onClick={() => void handleRevoke(token)}
                                className="px-2.5 py-1 rounded-md bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                              >
                                {isRevoking ? 'Revoking…' : 'Confirm Revoke'}
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(token.tokenId)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-red-200 bg-white text-red-700 hover:bg-red-50 transition shrink-0"
                            >
                              <Ban className="w-3.5 h-3.5" />
                              Revoke
                            </button>
                          )
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {token.scopes.map((scope) => (
                          <code
                            key={scope}
                            className="font-code text-[11px] px-2 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-700"
                          >
                            {scope}
                          </code>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Collapsible API Quickstart & cURL Examples Accordion */}
          <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <button
              type="button"
              aria-expanded={quickstartOpen}
              aria-controls="api-quickstart-accordion"
              onClick={() => setQuickstartOpen((v) => !v)}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-stone-50 transition"
            >
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-stone-600" />
                <div>
                  <h3 className="font-editorial text-base font-semibold text-stone-900">
                    API Quickstart &amp; cURL Examples
                  </h3>
                  <p className="text-xs text-stone-500">
                    Ready-to-run examples for listing branches, exporting JSON Resume, sharing, and BibTeX imports.
                  </p>
                </div>
              </div>
              {quickstartOpen ? (
                <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
              )}
            </button>

            {quickstartOpen && currentSnippet && (
              <div id="api-quickstart-accordion" className="border-t border-stone-200 p-4 space-y-3">
                <div
                  role="tablist"
                  aria-label="API example snippets"
                  className="flex flex-wrap gap-1.5"
                >
                  {quickstartSnippets.map((snippet) => {
                    const active = snippet.id === currentSnippet.id;
                    return (
                      <button
                        key={snippet.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveSnippetId(snippet.id)}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md border transition ${
                          active
                            ? 'bg-indigo-50 text-[#3730A3] border-indigo-200'
                            : 'bg-white text-stone-600 border-stone-200 hover:text-stone-900'
                        }`}
                      >
                        {snippet.shortLabel}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`font-code text-[11px] font-semibold px-1.5 py-0.5 rounded border ${
                          currentSnippet.method === 'POST'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        }`}
                      >
                        {currentSnippet.method}
                      </span>
                      <code className="font-code text-xs text-stone-700">
                        {currentSnippet.endpoint}
                      </code>
                      <code className="font-code text-[11px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600">
                        {currentSnippet.scope}
                      </code>
                    </div>

                    <button
                      type="button"
                      onClick={() => copyToClipboard(currentSnippet.id, currentSnippet.command)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                    >
                      {copiedKey === currentSnippet.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy curl
                        </>
                      )}
                    </button>
                  </div>

                  <pre className="font-code text-xs leading-relaxed bg-stone-900 text-stone-100 rounded-lg p-3.5 overflow-x-auto max-w-full">
                    <code>{currentSnippet.command}</code>
                  </pre>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* ================= GENERATE TOKEN MODAL ================= */}
      {generateModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="generate-token-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGenerateModalOpen(false);
          }}
        >
          <div className="w-full max-w-[540px] max-h-[90vh] overflow-y-auto bg-white rounded-xl border border-stone-200 shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
              <div>
                <h2
                  id="generate-token-modal-title"
                  className="font-editorial text-lg font-semibold text-stone-900"
                >
                  Generate Personal Access Token
                </h2>
                <p className="text-xs text-stone-500">
                  Grant only the least-privilege scopes required by your script.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGenerateModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleMintToken} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                    Token Label
                  </span>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    maxLength={100}
                    placeholder="e.g., CI Resume Sync"
                    className="w-full text-[13px] px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                  />
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 block">
                    Expiration
                  </span>
                  <div className="grid grid-cols-4 gap-1">
                    {EXPIRY_OPTIONS.map((opt) => (
                      <button
                        key={opt.days}
                        type="button"
                        aria-pressed={expiresInDays === opt.days}
                        onClick={() => setExpiresInDays(opt.days)}
                        className={`py-2 px-1 text-xs font-medium rounded-md border transition text-center ${
                          expiresInDays === opt.days
                            ? 'bg-indigo-50 text-[#3730A3] border-indigo-200'
                            : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                        }`}
                      >
                        {opt.days}d
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                    Scopes ({selectedScopes.length} of {SCOPE_OPTIONS.length})
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedScopes(['profiles:read', 'shares:read'])}
                      className="text-stone-600 hover:text-stone-900 underline"
                    >
                      Read-only
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedScopes(SCOPE_OPTIONS.map((s) => s.scope))}
                      className="text-stone-600 hover:text-stone-900 underline"
                    >
                      Select all
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-stone-200 border border-stone-200 rounded-lg overflow-hidden">
                  {SCOPE_OPTIONS.map((opt) => {
                    const checked = selectedScopes.includes(opt.scope);
                    return (
                      <label
                        key={opt.scope}
                        className={`flex items-start gap-2.5 p-3 cursor-pointer transition ${
                          checked ? 'bg-indigo-50/40' : 'bg-white hover:bg-stone-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScope(opt.scope)}
                          className="mt-0.5 accent-[#3730A3]"
                        />
                        <div className="space-y-0.5 min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <code className="font-code text-xs font-semibold text-stone-900">
                              {opt.scope}
                            </code>
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full border ${
                                opt.access === 'Write'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {opt.access}
                            </span>
                          </div>
                          <p className="text-xs text-stone-600 leading-snug">{opt.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setGenerateModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={minting || selectedScopes.length === 0 || label.trim().length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {minting ? 'Generating…' : 'Generate Token'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default ApiTokensPanel;
