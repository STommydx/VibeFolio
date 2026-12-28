import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Check,
  CheckCircle2,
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

const EXPIRY_OPTIONS: ReadonlyArray<{ days: ExpiryDays; label: string; hint: string }> = [
  { days: 7, label: '7 days', hint: 'Short-lived CI' },
  { days: 30, label: '30 days', hint: 'Monthly' },
  { days: 90, label: '90 days', hint: 'Default' },
  { days: 365, label: '365 days', hint: '1 year max' },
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
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Mint token form state
  const [label, setLabel] = useState('');
  const [selectedScopes, setSelectedScopes] = useState<ApiTokenScope[]>([...DEFAULT_SCOPES]);
  const [expiresInDays, setExpiresInDays] = useState<ExpiryDays>(90);

  // Newly minted token (plaintext displayed once)
  const [mintedToken, setMintedToken] = useState<CreateApiTokenResponse | null>(null);

  // Copy feedback key
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadTokens = useCallback(async () => {
    setLoadingTokens(true);
    try {
      const list = await listApiTokens();
      setTokens(list);
    } catch (err) {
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
    } catch (err) {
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
      setStatusNotice({
        type: 'success',
        text: `Minted Personal Access Token "${created.token.label}".`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to mint Personal Access Token.',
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
      if (mintedToken?.token.tokenId === token.tokenId) {
        setMintedToken(null);
      }
      setStatusNotice({
        type: 'success',
        text: `Revoked token "${token.label}". Any requests using it will be rejected immediately.`,
      });
    } catch (err) {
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
        title: 'List resume branches',
        method: 'GET',
        endpoint: '/api/v1/branches',
        scope: 'profiles:read',
        command: `curl -sS "${origin}/api/v1/branches" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}"`,
      },
      {
        id: 'export-json-resume',
        title: 'Export JSON Resume v1.0.0',
        method: 'GET',
        endpoint: '/api/v1/branches/main/export/json-resume',
        scope: 'profiles:read',
        command: `curl -sS "${origin}/api/v1/branches/main/export/json-resume" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}"`,
      },
      {
        id: 'create-blind-share',
        title: 'Create blind-review share link',
        method: 'POST',
        endpoint: '/api/v1/shares',
        scope: 'shares:write',
        command: `curl -sS -X POST "${origin}/api/v1/shares" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"branchId":"main","label":"Committee Blind Review","audienceTier":"public","blindReview":true,"maskOrganizations":true,"expiresInDays":7}'`,
      },
      {
        id: 'import-bibtex',
        title: 'Import BibTeX publications',
        method: 'POST',
        endpoint: '/api/v1/branches/main/import/bibtex',
        scope: 'profiles:write',
        command: `curl -sS -X POST "${origin}/api/v1/branches/main/import/bibtex" \\\n  -H "Authorization: Bearer ${tokenPlaceholder}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"bibtex":"@inproceedings{doe2026vibefolio, title={Structured Career Versioning}, author={Doe, Jane}, booktitle={CHI}, year={2026}}","mode":"append","commitMessage":"Sync publications via CLI"}'`,
      },
    ];
  }, []);

  return (
    <div className="flex flex-col h-full bg-stone-50 text-stone-900">
      {/* Header */}
      <div className="bg-white border-b border-stone-200 px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-editorial text-lg font-semibold text-stone-900 tracking-tight">
                Developer API &amp; Personal Access Tokens
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                <ShieldCheck className="w-3 h-3 text-emerald-700" />
                SHA-256 Hashed
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Issue scoped, revocable <code className="font-code text-stone-700">vf_pat_...</code> credentials for CI pipelines, scripts, and CLI sync against <code className="font-code text-stone-700">/api/v1/*</code>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href="/api/docs"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-800 hover:bg-stone-50 transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-stone-600" />
              OpenAPI 3.1 Docs
              <ExternalLink className="w-3 h-3 text-stone-400" />
            </a>
            <a
              href="/api/openapi.json"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 transition"
            >
              <FileCode2 className="w-3.5 h-3.5 text-stone-500" />
              OpenAPI 3.1 Spec
              <ExternalLink className="w-3 h-3 text-stone-400" />
            </a>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {statusNotice && (
          <div
            role="alert"
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 ${
              statusNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {statusNotice.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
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
          /* ================= UNAUTHENTICATED PROMPT CARD ================= */
          <div className="bg-white border border-stone-200 rounded-lg p-6 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5 text-stone-700" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Programmatic Access with Personal Access Tokens
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed max-w-2xl">
                  Automate resume versioning, export JSON Resume and BibTeX in CI, or generate expiring blind-review links via <code className="font-code text-stone-800">/api/v1/*</code>. Tokens are minted exclusively through interactive Sign in with Google, scoped to least-privilege permissions, stored as SHA-256 hashes, and revocable with a single click.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {SCOPE_OPTIONS.map((item) => (
                <div
                  key={item.scope}
                  className="rounded-md border border-stone-200 bg-stone-50/70 px-3 py-2 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-code text-[11px] font-semibold text-stone-900">
                      {item.scope}
                    </code>
                    <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-white border border-stone-200 text-stone-600">
                      {item.access}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-snug">{item.description}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1 border-t border-stone-100">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 transition"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {signingIn ? 'Signing in...' : 'Sign in with Google to Manage API Tokens'}
              </button>

              <a
                href="/api/docs"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-800 hover:bg-stone-50 transition"
              >
                <BookOpen className="w-3.5 h-3.5 text-stone-600" />
                Interactive API Docs
                <ExternalLink className="w-3 h-3 text-stone-400" />
              </a>

              <a
                href="/api/openapi.json"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 transition"
              >
                <FileCode2 className="w-3.5 h-3.5 text-stone-500" />
                OpenAPI 3.1 Spec
                <ExternalLink className="w-3 h-3 text-stone-400" />
              </a>
            </div>
          </div>
        ) : (
          /* ================= AUTHENTICATED WORKSPACE ================= */
          <>
            {/* One-Time Plaintext Token Banner */}
            {mintedToken && (
              <div
                role="status"
                className="rounded-lg border-2 border-amber-300 bg-amber-50/90 p-4 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-editorial text-sm font-semibold text-stone-900">
                          New Personal Access Token Ready: {mintedToken.token.label}
                        </h3>
                        <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                          Shown Once
                        </span>
                      </div>
                      <p className="text-xs text-amber-950 font-medium">
                        Copy this token now — it is stored as a SHA-256 hash and will never be displayed again.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMintedToken(null)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-amber-300 bg-white/80 text-stone-700 hover:bg-white transition shrink-0"
                  >
                    <X className="w-3 h-3" />
                    Dismiss
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 bg-white border border-amber-300 rounded-md px-3 py-2">
                  <code className="font-code text-xs text-stone-900 flex-1 min-w-0 break-all select-all">
                    {mintedToken.plaintextToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyToClipboard('minted-token', mintedToken.plaintextToken)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded border transition shrink-0 ${
                      copiedKey === 'minted-token'
                        ? 'bg-emerald-600 text-white border-emerald-700'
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

                <div className="flex flex-wrap items-center gap-2 text-[11px] text-amber-900">
                  <span>Expires {formatDateShort(mintedToken.token.expiresAt)}</span>
                  <span aria-hidden="true">·</span>
                  <div className="flex flex-wrap gap-1">
                    {mintedToken.token.scopes.map((scope) => (
                      <code
                        key={scope}
                        className="font-code text-[10px] px-1.5 py-0.5 rounded bg-white/80 border border-amber-200 text-stone-800"
                      >
                        {scope}
                      </code>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Mint New Token Form */}
            <form
              onSubmit={handleMintToken}
              className="bg-white border border-stone-200 rounded-lg p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-sm font-semibold text-stone-900">
                    Mint New Token
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Grant only the scopes required by your script or automation. Tokens cannot mint or revoke other tokens.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Token Label</span>
                  <input
                    type="text"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    maxLength={100}
                    placeholder="e.g., CI Resume Sync or Local CLI"
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <div className="space-y-1">
                  <span className="text-xs font-medium text-stone-700 block">Expiration</span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {EXPIRY_OPTIONS.map((opt) => (
                      <button
                        key={opt.days}
                        type="button"
                        onClick={() => setExpiresInDays(opt.days)}
                        className={`py-1.5 px-2 text-xs font-medium rounded-md border transition text-center ${
                          expiresInDays === opt.days
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Scopes Checkboxes */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-stone-700">
                    Scopes ({selectedScopes.length} of {SCOPE_OPTIONS.length} selected)
                  </span>
                  <div className="flex items-center gap-2 text-[11px]">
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SCOPE_OPTIONS.map((opt) => {
                    const checked = selectedScopes.includes(opt.scope);
                    return (
                      <label
                        key={opt.scope}
                        className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition ${
                          checked
                            ? 'bg-stone-50 border-stone-400'
                            : 'bg-white border-stone-200 hover:border-stone-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScope(opt.scope)}
                          className="mt-0.5 accent-stone-900"
                        />
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <code className="font-code text-[11px] font-semibold text-stone-900">
                              {opt.scope}
                            </code>
                            <span
                              className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                opt.access === 'Write'
                                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                                  : 'bg-stone-100 text-stone-600 border-stone-200'
                              }`}
                            >
                              {opt.access}
                            </span>
                          </div>
                          <p className="text-[11px] text-stone-500 leading-snug">
                            {opt.description}
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-stone-100">
                <span className="text-[11px] text-stone-500">
                  Plaintext is shown once at mint time and stored server-side as a SHA-256 hash.
                </span>
                <button
                  type="submit"
                  disabled={minting || selectedScopes.length === 0 || label.trim().length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40 transition shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {minting ? 'Minting Token...' : 'Mint Token'}
                </button>
              </div>
            </form>

            {/* Active & Revoked Tokens List */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-editorial text-sm font-semibold text-stone-900">
                    Active &amp; Revoked Tokens ({tokens.length})
                  </h3>
                  <span className="text-[11px] text-stone-500">{activeTokenCount} active</span>
                </div>
                <button
                  type="button"
                  disabled={loadingTokens}
                  onClick={() => void loadTokens()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-40 transition"
                >
                  <RefreshCw className={`w-3 h-3 ${loadingTokens ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {loadingTokens && tokens.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-lg p-6 text-center text-xs text-stone-500">
                  Loading Personal Access Tokens...
                </div>
              ) : sortedTokens.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-lg p-6 text-center text-xs text-stone-500">
                  No Personal Access Tokens minted yet. Use the form above to issue your first scoped token.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {sortedTokens.map((token) => {
                    const status = getTokenStatus(token, nowMs);
                    const isActive = status === 'active';
                    const isRevoking = revokingId === token.tokenId;

                    return (
                      <div
                        key={token.tokenId}
                        className={`bg-white border rounded-lg p-3.5 space-y-2.5 ${
                          isActive ? 'border-stone-200' : 'border-stone-200/80 opacity-75'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1 min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-editorial text-sm font-semibold text-stone-900">
                                {token.label}
                              </span>
                              {status === 'revoked' ? (
                                <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                  Revoked
                                </span>
                              ) : status === 'expired' ? (
                                <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                  Expired
                                </span>
                              ) : (
                                <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  Active
                                </span>
                              )}
                              <code className="font-code text-[11px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                                {token.tokenPrefix}
                              </code>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
                              <span>Created {formatDateShort(token.createdAt)}</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                Expires {formatDateShort(token.expiresAt)}
                                {isActive && ` (${formatExpiryCountdown(token.expiresAt, nowMs)})`}
                              </span>
                              {token.lastUsedAt && (
                                <span>Last used {formatDateTime(token.lastUsedAt)}</span>
                              )}
                            </div>
                          </div>

                          {isActive && (
                            <button
                              type="button"
                              disabled={isRevoking}
                              onClick={() => void handleRevoke(token)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 disabled:opacity-40 transition shrink-0"
                            >
                              <Ban className="w-3 h-3" />
                              {isRevoking ? 'Revoking...' : 'Revoke'}
                            </button>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {token.scopes.map((scope) => (
                            <code
                              key={scope}
                              className="font-code text-[10px] px-1.5 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-700"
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

            {/* Programmatic Quickstart (curl snippets) */}
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/70 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Terminal className="w-4 h-4 text-stone-700" />
                    <h3 className="font-editorial text-sm font-semibold text-stone-900">
                      Programmatic Quickstart
                    </h3>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Replace <code className="font-code text-stone-700">vf_pat_YOUR_TOKEN</code> with a minted token to call <code className="font-code text-stone-700">/api/v1/*</code> directly.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <a
                    href="/api/docs"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-stone-200 bg-white text-stone-800 hover:bg-stone-100 transition"
                  >
                    <BookOpen className="w-3 h-3" />
                    Interactive API Docs
                    <ExternalLink className="w-2.5 h-2.5 text-stone-400" />
                  </a>
                  <a
                    href="/api/openapi.json"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-100 transition"
                  >
                    <FileCode2 className="w-3 h-3" />
                    OpenAPI 3.1 Spec
                    <ExternalLink className="w-2.5 h-2.5 text-stone-400" />
                  </a>
                </div>
              </div>

              <div className="divide-y divide-stone-100">
                {quickstartSnippets.map((snippet) => {
                  const isCopied = copiedKey === snippet.id;
                  return (
                    <div key={snippet.id} className="p-3.5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-stone-900">
                            {snippet.title}
                          </span>
                          <span
                            className={`font-code text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                              snippet.method === 'POST'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {snippet.method}
                          </span>
                          <code className="font-code text-[10px] text-stone-500">
                            {snippet.endpoint}
                          </code>
                          <code className="font-code text-[10px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600">
                            {snippet.scope}
                          </code>
                        </div>

                        <button
                          type="button"
                          onClick={() => copyToClipboard(snippet.id, snippet.command)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 transition shrink-0"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy curl
                            </>
                          )}
                        </button>
                      </div>

                      <pre className="font-code text-[11px] leading-relaxed bg-stone-950 text-stone-100 rounded-md p-3 overflow-x-auto border border-stone-800">
                        <code>{snippet.command}</code>
                      </pre>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default ApiTokensPanel;
