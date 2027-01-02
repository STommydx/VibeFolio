import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  EyeOff,
  Link2,
  Lock,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_SECTION_ORDER,
  type AudienceLevel,
  type ResumeBranch,
  type SectionKey,
  type SensitiveFieldKey,
  type ShareLink,
  type SharingCircle,
  type TemplateDefinition,
  type VisibilityPolicy,
  type VisibilityRule,
} from '../../types/career';
import { SECTION_HEADINGS } from '../../lib/locales';

export type ShareSubRoute = 'links' | 'visibility' | 'circles';

export interface VisibilitySharePanelProps {
  branches: ResumeBranch[];
  branch: ResumeBranch;
  onSelectBranch: (branchId: string) => void;
  activeSubRoute?: ShareSubRoute;
  activeSubView?: ShareSubRoute;
  onChangeSubRoute?: (sub: ShareSubRoute) => void;
  allTemplates: TemplateDefinition[];
  circles: SharingCircle[];
  shareLinks: ShareLink[];
  isAuthenticated: boolean;
  onUpdateVisibility: (policy: VisibilityPolicy) => void;
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onDeleteCircle: (circleId: string) => Promise<void>;
  onCreateShareLink: (link: ShareLink) => Promise<void>;
  onRevokeShareLink: (shareId: string) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onNavigate: (path: string) => void;
}

export interface QuickShareModalContentProps {
  branch: ResumeBranch;
  branches?: ResumeBranch[];
  allTemplates: TemplateDefinition[];
  circles: SharingCircle[];
  isAuthenticated: boolean;
  onCreateShareLink: (link: ShareLink) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onClose: () => void;
  onOpenVisibilitySettings?: () => void;
}

type ExpiryPreset = '24h' | '7d' | '30d' | 'custom';
type OverrideCategory = 'work' | 'education' | 'publications' | 'projects';

const AUDIENCE_OPTIONS: ReadonlyArray<{ value: AudienceLevel; label: string; description: string }> = [
  { value: 'public', label: 'Public', description: 'Any signed-in viewer' },
  { value: 'followers', label: 'Followers', description: 'Users who follow you' },
  { value: 'mutuals', label: 'Mutuals', description: 'Mutual followers only' },
  { value: 'circles', label: 'Circles', description: 'Selected sharing circles' },
  { value: 'private', label: 'Private', description: 'Owner only — always hidden' },
];

const SENSITIVE_FIELD_META: ReadonlyArray<{ key: SensitiveFieldKey; label: string }> = [
  { key: 'email', label: 'Email Address' },
  { key: 'phone', label: 'Phone Number' },
  { key: 'location.address', label: 'Street Address' },
  { key: 'location.postalCode', label: 'Postal / ZIP Code' },
  { key: 'url', label: 'Personal Website' },
  { key: 'photoUrl', label: 'Profile Photo' },
  { key: 'pronouns', label: 'Pronouns' },
  { key: 'education.score', label: 'GPA / Academic Score' },
  { key: 'work.compensation', label: 'Compensation / Salary' },
];

function audienceSelectTint(level: AudienceLevel | 'inherit'): string {
  switch (level) {
    case 'public':
      return 'border-emerald-200 bg-emerald-50/70 text-emerald-900';
    case 'followers':
      return 'border-stone-300 bg-stone-50 text-stone-800';
    case 'mutuals':
      return 'border-indigo-200 bg-indigo-50/70 text-[#3730A3]';
    case 'circles':
      return 'border-amber-200 bg-amber-50/70 text-amber-900';
    case 'private':
      return 'border-red-200 bg-red-50/70 text-red-900';
    case 'inherit':
      return 'border-stone-200 bg-stone-50 text-stone-700';
  }
}

function audienceBadgeClass(level: AudienceLevel): string {
  switch (level) {
    case 'public':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'followers':
      return 'bg-stone-100 text-stone-700 border-stone-200';
    case 'mutuals':
      return 'bg-indigo-50 text-[#3730A3] border-indigo-200';
    case 'circles':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'private':
      return 'bg-red-50 text-red-800 border-red-200';
  }
}

function parseListInput(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function generateShareId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 20);
  }
  return `sh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatExpiryCountdown(expiresAtIso: string, nowMs: number): { text: string; expired: boolean } {
  const expMs = new Date(expiresAtIso).getTime();
  if (Number.isNaN(expMs)) return { text: 'Invalid expiry', expired: true };
  const diff = expMs - nowMs;
  if (diff <= 0) return { text: 'Expired', expired: true };

  const totalMinutes = Math.floor(diff / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return { text: `${days}d ${hours}h left`, expired: false };
  if (hours > 0) return { text: `${hours}h ${minutes}m left`, expired: false };
  return { text: `${Math.max(1, minutes)}m left`, expired: false };
}

function CircleMultiSelect({
  circles,
  selectedIds,
  onChange,
  onJumpToCircles,
}: {
  circles: SharingCircle[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  onJumpToCircles?: () => void;
}) {
  if (circles.length === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2">
        <span>No sharing circles created yet.</span>
        {onJumpToCircles && (
          <button
            type="button"
            onClick={onJumpToCircles}
            className="underline font-medium hover:text-amber-950"
          >
            Create a circle →
          </button>
        )}
      </div>
    );
  }

  function toggle(id: string) {
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  }

  return (
    <div className="flex flex-wrap gap-1.5 mt-2" role="group" aria-label="Select sharing circles">
      {circles.map((circle) => {
        const active = selectedIds.includes(circle.circleId);
        return (
          <button
            key={circle.circleId}
            type="button"
            aria-pressed={active}
            onClick={() => toggle(circle.circleId)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-full border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 ${
              active
                ? 'bg-indigo-50 text-[#3730A3] border-indigo-200 font-medium'
                : 'bg-white text-stone-700 border-stone-200 hover:border-stone-300'
            }`}
          >
            {active && <Check className="w-3 h-3" />}
            <span>{circle.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Reusable Quick Share form mounted inside Editor `Share` modal, Hub `Quick Share` modal,
 * and `/shares` `+ New Share Link` modal.
 */
export function QuickShareModalContent({
  branch,
  branches,
  allTemplates,
  circles,
  isAuthenticated,
  onCreateShareLink,
  onRequireSignIn,
  onClose,
  onOpenVisibilitySettings,
}: QuickShareModalContentProps) {
  const [targetBranchId, setTargetBranchId] = useState(branch.branchId);
  const selectedBranch = useMemo(
    () => (branches && branches.length > 0 ? branches.find((b) => b.branchId === targetBranchId) ?? branch : branch),
    [branches, targetBranchId, branch]
  );

  const [label, setLabel] = useState(`${branch.name} — Review Link`);
  const [templateId, setTemplateId] = useState<string>(''); // '' means use branch template
  const [audienceTier, setAudienceTier] = useState<AudienceLevel>('public');
  const [allowedCircleIds, setAllowedCircleIds] = useState<string[]>([]);
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('7d');
  const [customExpiry, setCustomExpiry] = useState(() => {
    const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [blindReview, setBlindReview] = useState(false);
  const [maskOrganizations, setMaskOrganizations] = useState(false);

  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<ShareLink | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTargetBranchId(branch.branchId);
    setLabel(`${branch.name} — Review Link`);
    setTemplateId('');
  }, [branch.branchId, branch.name]);

  const branchTemplateName = useMemo(() => {
    const found = allTemplates.find((t) => t.id === selectedBranch.templateId);
    return found ? found.name : selectedBranch.templateId;
  }, [allTemplates, selectedBranch.templateId]);

  function computeExpiryIso(): string {
    const now = Date.now();
    if (expiryPreset === '24h') return new Date(now + 24 * 60 * 60 * 1000).toISOString();
    if (expiryPreset === '7d') return new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
    if (expiryPreset === '30d') return new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
    const parsed = new Date(customExpiry);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= now) {
      return new Date(now + 24 * 60 * 60 * 1000).toISOString();
    }
    return parsed.toISOString();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (audienceTier === 'circles' && allowedCircleIds.length === 0) {
      setErrorMsg('Select at least one sharing circle for a Circles-only share link.');
      return;
    }

    const ok = await onRequireSignIn();
    if (!ok) return;

    setCreating(true);
    try {
      const shareId = generateShareId();
      const newLink: ShareLink = {
        shareId,
        ownerId: selectedBranch.ownerId,
        branchId: selectedBranch.branchId,
        templateId: templateId || selectedBranch.templateId,
        label: label.trim() || `${selectedBranch.name} Share`,
        audienceTier,
        allowedCircleIds: audienceTier === 'circles' ? allowedCircleIds : [],
        blindReview,
        maskOrganizations,
        revoked: false,
        expiresAt: computeExpiryIso(),
        createdAt: new Date().toISOString(),
      };
      await onCreateShareLink(newLink);
      setCreatedLink(newLink);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create share link.');
    } finally {
      setCreating(false);
    }
  }

  function handleCopyCreated() {
    if (!createdLink) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/s/${createdLink.shareId}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (createdLink) {
    const shareUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/s/${createdLink.shareId}`
        : `/s/${createdLink.shareId}`;

    return (
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-2.5">
          <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <h3 className="text-sm font-semibold text-emerald-950">Protected Share Link Created</h3>
            <p className="text-xs text-emerald-900 leading-relaxed">
              Reviewers sign in with Google before viewing the server-redacted resume or posting anchored feedback.
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 block">
            Share URL
          </span>
          <div className="flex items-center gap-2 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">
            <code className="font-code text-xs text-stone-900 flex-1 truncate select-all">
              {shareUrl}
            </code>
            <button
              type="button"
              onClick={handleCopyCreated}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] transition shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Link'}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className={`px-2 py-0.5 rounded-full border font-medium capitalize ${audienceBadgeClass(createdLink.audienceTier)}`}>
            {createdLink.audienceTier}
          </span>
          {createdLink.blindReview && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-medium">
              <EyeOff className="w-3 h-3" />
              Blind Review
            </span>
          )}
          {createdLink.maskOrganizations && (
            <span className="px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200 font-medium">
              Employers &amp; Universities Masked
            </span>
          )}
        </div>

        <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3 text-xs">
            <a
              href={`/s/${encodeURIComponent(createdLink.shareId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-stone-700 hover:text-stone-900 underline"
            >
              Open Preview
              <ExternalLink className="w-3 h-3" />
            </a>
            {onOpenVisibilitySettings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenVisibilitySettings();
                }}
                className="font-medium text-stone-600 hover:text-stone-900 underline"
              >
                Manage Visibility Rules →
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCreatedLink(null)}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            >
              Create Another
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 bg-stone-100 text-stone-900 hover:bg-stone-200"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {!isAuthenticated && (
        <div className="rounded-lg bg-stone-50 border border-stone-200 px-3.5 py-2.5 text-xs text-stone-700 flex items-center gap-2">
          <Lock className="w-3.5 h-3.5 text-stone-500 shrink-0" />
          <span>Sign in with Google will be requested when you create this protected share link.</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-900 flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Target Branch */}
      {branches && branches.length > 1 ? (
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            Resume Branch
          </span>
          <select
            value={targetBranchId}
            onChange={(e) => {
              const nextId = e.target.value;
              setTargetBranchId(nextId);
              const found = branches.find((b) => b.branchId === nextId);
              if (found) {
                setLabel(`${found.name} — Review Link`);
              }
            }}
            className="w-full text-[13px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
          >
            {branches.map((b) => (
              <option key={b.branchId} value={b.branchId}>
                {b.name} ({b.branchId})
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="flex items-center justify-between text-xs bg-stone-50 border border-stone-200 rounded-md px-3 py-2">
          <span className="text-stone-600">Target resume</span>
          <span className="font-medium text-stone-900">
            {selectedBranch.name}{' '}
            <code className="font-code text-[11px] text-stone-500">({selectedBranch.branchId})</code>
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            Share Label
          </span>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g., Faculty Committee Blind Review"
            className="w-full text-[13px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            Template Override
          </span>
          <select
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            className="w-full text-[13px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
          >
            <option value="">Use branch template ({branchTemplateName})</option>
            {allTemplates.map((tpl) => (
              <option key={tpl.id} value={tpl.id}>
                {tpl.name} ({tpl.engine === 'typst' ? 'Typst' : 'LaTeX'})
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            Audience Access
          </span>
          <select
            value={audienceTier}
            onChange={(e) => setAudienceTier(e.target.value as AudienceLevel)}
            className="w-full text-[13px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
          >
            {AUDIENCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label} — {opt.description}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 block">
            Expiration
          </span>
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { id: '24h', label: '24h' },
                { id: '7d', label: '7d' },
                { id: '30d', label: '30d' },
                { id: 'custom', label: 'Custom' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={expiryPreset === p.id}
                onClick={() => setExpiryPreset(p.id)}
                className={`py-1.5 text-xs font-medium rounded-md border transition ${
                  expiryPreset === p.id
                    ? 'bg-indigo-50 text-[#3730A3] border-indigo-200'
                    : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {expiryPreset === 'custom' && (
        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            Custom Expiration Date &amp; Time
          </span>
          <input
            type="datetime-local"
            value={customExpiry}
            onChange={(e) => setCustomExpiry(e.target.value)}
            className="w-full sm:w-auto text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#3730A3]"
          />
        </label>
      )}

      {audienceTier === 'circles' && (
        <div className="rounded-lg bg-stone-50 border border-stone-200 p-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 block">
            Allowed Sharing Circles
          </span>
          <CircleMultiSelect
            circles={circles}
            selectedIds={allowedCircleIds}
            onChange={setAllowedCircleIds}
          />
        </div>
      )}

      {/* Both Anonymization Toggles Preserved */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <label
          className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
            blindReview
              ? 'bg-amber-50 border-amber-300 text-amber-950'
              : 'bg-white border-stone-200 text-stone-800 hover:border-stone-300'
          }`}
        >
          <input
            type="checkbox"
            checked={blindReview}
            onChange={(e) => setBlindReview(e.target.checked)}
            className="mt-0.5 accent-[#3730A3]"
          />
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <EyeOff className="w-3.5 h-3.5" />
              Blind Review Anonymization
            </div>
            <p className="text-[11px] text-stone-600 leading-snug">
              Replaces name with [Candidate] and strips contact details, handles, photo, and graduation years.
            </p>
          </div>
        </label>

        <label
          className={`flex items-start gap-2.5 p-3 rounded-lg border cursor-pointer transition ${
            maskOrganizations
              ? 'bg-indigo-50 border-indigo-200 text-stone-900'
              : 'bg-white border-stone-200 text-stone-800 hover:border-stone-300'
          }`}
        >
          <input
            type="checkbox"
            checked={maskOrganizations}
            onChange={(e) => setMaskOrganizations(e.target.checked)}
            className="mt-0.5 accent-[#3730A3]"
          />
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              <Shield className="w-3.5 h-3.5" />
              Mask Employers &amp; Universities
            </div>
            <p className="text-[11px] text-stone-600 leading-snug">
              Deterministically replaces company and school names with [Organization A], [Institution 1].
            </p>
          </div>
        </label>
      </div>

      <div className="pt-3 border-t border-stone-200 flex flex-wrap items-center justify-between gap-2">
        {onOpenVisibilitySettings ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenVisibilitySettings();
            }}
            className="text-xs font-medium text-stone-600 hover:text-stone-900 underline"
          >
            Manage Visibility Rules →
          </button>
        ) : (
          <span className="text-xs text-stone-500">Server-enforced redaction applies automatically.</span>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={creating}
            className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40 transition"
          >
            <Link2 className="w-3.5 h-3.5" />
            {creating ? 'Creating…' : 'Create Share Link'}
          </button>
        </div>
      </div>
    </form>
  );
}

export function VisibilitySharePanel({
  branches,
  branch,
  onSelectBranch,
  activeSubRoute,
  activeSubView,
  onChangeSubRoute,
  allTemplates,
  circles,
  shareLinks,
  isAuthenticated,
  onUpdateVisibility,
  onSaveCircle,
  onDeleteCircle,
  onCreateShareLink,
  onRevokeShareLink,
  onRequireSignIn,
  onNavigate,
}: VisibilitySharePanelProps) {
  const currentSub: ShareSubRoute = activeSubRoute ?? activeSubView ?? 'links';

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  // Quick Share Modal state
  const [shareModalOpen, setShareModalOpen] = useState(false);

  // Visibility Matrix accordions (only #1 open by default!)
  const [openAccordion, setOpenAccordion] = useState<{
    sensitive: boolean;
    sections: boolean;
    items: boolean;
  }>({ sensitive: true, sections: false, items: false });
  const [showEmptySections, setShowEmptySections] = useState(false);
  const [overrideCategory, setOverrideCategory] = useState<OverrideCategory>('work');

  // Circle Modal state
  const [circleModalOpen, setCircleModalOpen] = useState(false);
  const [editingCircleId, setEditingCircleId] = useState<string | null>(null);
  const [circleName, setCircleName] = useState('');
  const [circleEmailsText, setCircleEmailsText] = useState('');
  const [circleUidsText, setCircleUidsText] = useState('');
  const [circleDidsText, setCircleDidsText] = useState('');
  const [showAdvancedIds, setShowAdvancedIds] = useState(false);
  const [savingCircle, setSavingCircle] = useState(false);
  const [confirmDeleteCircleId, setConfirmDeleteCircleId] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Esc key closes local modals
  useEffect(() => {
    if (!shareModalOpen && !circleModalOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (circleModalOpen) setCircleModalOpen(false);
        else if (shareModalOpen) setShareModalOpen(false);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shareModalOpen, circleModalOpen]);

  function switchSubRoute(sub: ShareSubRoute) {
    if (onChangeSubRoute) {
      onChangeSubRoute(sub);
    } else {
      onNavigate(sub === 'links' ? '/shares' : `/shares/${sub}`);
    }
  }

  const policy = branch.visibility;

  function sectionItemCount(key: SectionKey): number {
    if (key === 'basics') return 1;
    const arr = branch.data[key];
    return Array.isArray(arr) ? arr.length : 0;
  }

  function updateDefaultLevel(level: AudienceLevel) {
    onUpdateVisibility({ ...policy, defaultLevel: level });
  }

  function updateSectionRule(sec: SectionKey, level: AudienceLevel | 'inherit', circleIds?: string[]) {
    const nextSections = { ...(policy.sections || {}) };
    if (level === 'inherit') {
      delete nextSections[sec];
    } else {
      nextSections[sec] = {
        level,
        circleIds: level === 'circles' ? circleIds ?? nextSections[sec]?.circleIds ?? [] : undefined,
      };
    }
    onUpdateVisibility({ ...policy, sections: nextSections });
  }

  function updateSensitiveFieldRule(field: SensitiveFieldKey, level: AudienceLevel, circleIds?: string[]) {
    const nextFields = { ...(policy.sensitiveFields || {}) };
    nextFields[field] = {
      level,
      circleIds: level === 'circles' ? circleIds ?? nextFields[field]?.circleIds ?? [] : undefined,
    };
    onUpdateVisibility({ ...policy, sensitiveFields: nextFields });
  }

  function updateItemRule(itemId: string, level: AudienceLevel | 'inherit', circleIds?: string[]) {
    const nextItems = { ...(policy.items || {}) };
    if (level === 'inherit') {
      delete nextItems[itemId];
    } else {
      nextItems[itemId] = {
        level,
        circleIds: level === 'circles' ? circleIds ?? nextItems[itemId]?.circleIds ?? [] : undefined,
      };
    }
    onUpdateVisibility({ ...policy, items: nextItems });
  }

  const orderedSectionRows = useMemo(() => {
    const populated: SectionKey[] = [];
    const empty: SectionKey[] = [];
    for (const sec of DEFAULT_SECTION_ORDER) {
      if (sec === 'basics' || sectionItemCount(sec) > 0) populated.push(sec);
      else empty.push(sec);
    }
    return showEmptySections ? [...populated, ...empty] : populated;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branch.data, showEmptySections]);

  const overrideItems = useMemo(() => {
    switch (overrideCategory) {
      case 'work':
        return (branch.data.work || []).map((w) => ({
          id: w.id,
          title: w.position || 'Untitled Role',
          subtitle: `${w.company}${w.startDate ? ` · ${w.startDate}` : ''}`,
        }));
      case 'education':
        return (branch.data.education || []).map((e) => ({
          id: e.id,
          title: `${e.studyType || 'Degree'}${e.area ? ` in ${e.area}` : ''}`,
          subtitle: `${e.institution}${e.startDate ? ` · ${e.startDate}` : ''}`,
        }));
      case 'publications':
        return (branch.data.publications || []).map((p) => ({
          id: p.id,
          title: p.title || 'Untitled Publication',
          subtitle: `${p.venue}${p.date ? ` · ${p.date}` : ''}`,
        }));
      case 'projects':
        return (branch.data.projects || []).map((p) => ({
          id: p.id,
          title: p.name || 'Untitled Project',
          subtitle: p.entity || p.description?.slice(0, 64) || '',
        }));
    }
  }, [branch.data, overrideCategory]);

  // --- Circle Modal handlers ---
  function openCreateCircleModal() {
    setEditingCircleId(null);
    setCircleName('');
    setCircleEmailsText('');
    setCircleUidsText('');
    setCircleDidsText('');
    setShowAdvancedIds(false);
    setCircleModalOpen(true);
  }

  function openEditCircleModal(c: SharingCircle) {
    setEditingCircleId(c.circleId);
    setCircleName(c.name);
    setCircleEmailsText((c.memberEmails || []).join('\n'));
    setCircleUidsText((c.memberUids || []).join('\n'));
    setCircleDidsText((c.memberAtprotoDids || []).join('\n'));
    setShowAdvancedIds(
      Boolean((c.memberUids && c.memberUids.length > 0) || (c.memberAtprotoDids && c.memberAtprotoDids.length > 0))
    );
    setCircleModalOpen(true);
  }

  async function handleSaveCircle(e: React.FormEvent) {
    e.preventDefault();
    setStatusNotice(null);
    const trimmed = circleName.trim();
    if (!trimmed) {
      setStatusNotice({ type: 'error', text: 'Enter a name for the sharing circle.' });
      return;
    }

    const ok = await onRequireSignIn();
    if (!ok) return;

    setSavingCircle(true);
    try {
      const existing = circles.find((c) => c.circleId === editingCircleId);
      const circle: SharingCircle = {
        circleId:
          editingCircleId ||
          `circle_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ownerId: branch.ownerId,
        name: trimmed,
        source: existing?.source || 'manual',
        memberEmails: parseListInput(circleEmailsText),
        memberUids: parseListInput(circleUidsText),
        memberAtprotoDids: parseListInput(circleDidsText),
        updatedAt: new Date().toISOString(),
      };
      await onSaveCircle(circle);
      setCircleModalOpen(false);
      setStatusNotice({ type: 'success', text: `Saved sharing circle "${circle.name}".` });
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save sharing circle.',
      });
    } finally {
      setSavingCircle(false);
    }
  }

  async function handleDeleteCircle(circleId: string) {
    setStatusNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;
    try {
      await onDeleteCircle(circleId);
      setConfirmDeleteCircleId(null);
      setStatusNotice({ type: 'success', text: 'Sharing circle deleted.' });
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete circle.',
      });
    }
  }

  async function handleRevokeLink(shareId: string) {
    setStatusNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;
    setRevokingId(shareId);
    try {
      await onRevokeShareLink(shareId);
      setConfirmRevokeId(null);
      setStatusNotice({ type: 'success', text: 'Share link revoked immediately.' });
    } catch (err: unknown) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to revoke share link.',
      });
    } finally {
      setRevokingId(null);
    }
  }

  function copyShareUrl(shareId: string) {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const url = `${origin}/s/${shareId}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopiedId(shareId);
    window.setTimeout(() => setCopiedId((curr) => (curr === shareId ? null : curr)), 2000);
  }

  const activeLinkCount = shareLinks.filter(
    (l) => !l.revoked && new Date(l.expiresAt).getTime() > nowMs
  ).length;

  return (
    <div className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 space-y-6 text-stone-900">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-editorial text-[1.75rem] leading-[2.125rem] font-semibold tracking-[-0.02em] text-stone-900">
            Sharing &amp; Privacy
          </h1>
          <p className="text-sm text-stone-600">
            Manage protected review links, field-level visibility rules, and sharing circles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {branches.length > 0 && (
            <label className="inline-flex items-center gap-2 text-xs bg-white border border-stone-200 rounded-md px-2.5 py-1.5 text-stone-600">
              <span>Policy for:</span>
              <select
                aria-label="Select resume branch for visibility policy"
                value={branch.branchId}
                onChange={(e) => onSelectBranch(e.target.value)}
                className="font-medium text-stone-900 bg-transparent focus:outline-none"
              >
                {branches.map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={() => setShareModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 focus-visible:ring-offset-1"
          >
            <Plus className="w-4 h-4" />
            New Share Link
          </button>
        </div>
      </div>

      {/* Horizontal Underline Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Sharing and privacy sections"
        className="border-b border-stone-200 flex items-center gap-6 overflow-x-auto"
      >
        {(
          [
            { id: 'links', label: 'Share Links', count: activeLinkCount, icon: Link2 },
            { id: 'visibility', label: 'Visibility Matrix', count: undefined, icon: Shield },
            { id: 'circles', label: 'Circles', count: circles.length, icon: Users },
          ] as const
        ).map((tabItem) => {
          const Icon = tabItem.icon;
          const active = currentSub === tabItem.id;
          return (
            <button
              key={tabItem.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => switchSubRoute(tabItem.id)}
              className={`inline-flex items-center gap-2 pb-3 pt-1 text-[13px] font-medium border-b-2 transition whitespace-nowrap -mb-px ${
                active
                  ? 'border-[#3730A3] text-[#3730A3]'
                  : 'border-transparent text-stone-600 hover:text-stone-900 hover:border-stone-300'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tabItem.label}</span>
              {tabItem.count !== undefined && (
                <span className="font-code text-[11px] px-1.5 py-0.5 rounded-full bg-stone-100 text-stone-700 tabular-nums">
                  {tabItem.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Unauthenticated Callout */}
      {!isAuthenticated && (
        <div className="bg-white border border-stone-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-stone-700">
            <Lock className="w-4 h-4 text-stone-500 shrink-0" />
            <span>
              You can configure visibility rules locally. Sign in with Google to save circles and issue live share links.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onRequireSignIn()}
            className="px-3 py-1.5 rounded-md border border-stone-300 bg-white text-stone-900 font-medium hover:bg-stone-50 transition"
          >
            Sign in with Google
          </button>
        </div>
      )}

      {/* Status Notice */}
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
          <div className="flex items-center gap-2">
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
            aria-label="Dismiss notice"
            className="p-0.5 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ================= SUB-VIEW 1: SHARE LINKS (/shares) ================= */}
      {currentSub === 'links' && (
        <div className="space-y-4">
          {shareLinks.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-lg p-10 text-center space-y-3">
              <div className="w-10 h-10 mx-auto rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-600">
                <Link2 className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="font-editorial text-lg font-semibold text-stone-900">
                  No share links issued yet
                </h2>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Create an expiring, audience-scoped, or blind-review link. Private fields are automatically removed on the server before any reviewer opens the document.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Create your first share link
              </button>
            </div>
          ) : (
            <div className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-200 overflow-hidden">
              {shareLinks.map((link) => {
                const countdown = formatExpiryCountdown(link.expiresAt, nowMs);
                const isRevoked = link.revoked;
                const isActive = !isRevoked && !countdown.expired;
                const tplName = allTemplates.find((t) => t.id === link.templateId)?.name || link.templateId;
                const fullUrl =
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/s/${link.shareId}`
                    : `/s/${link.shareId}`;
                const isConfirmingRevoke = confirmRevokeId === link.shareId;

                return (
                  <div
                    key={link.shareId}
                    className={`p-4 space-y-3 ${isActive ? 'bg-white' : 'bg-stone-50/60 opacity-80'}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-editorial text-base font-semibold text-stone-900">
                            {link.label}
                          </h3>
                          {isRevoked ? (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                              Revoked
                            </span>
                          ) : countdown.expired ? (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              Expired
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Active
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-medium capitalize px-2 py-0.5 rounded-full border ${audienceBadgeClass(
                              link.audienceTier
                            )}`}
                          >
                            {link.audienceTier}
                          </span>
                          {link.blindReview && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              <EyeOff className="w-3 h-3" />
                              Blind Review
                            </span>
                          )}
                          {link.maskOrganizations && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                              Orgs Masked
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-600">
                          <span>
                            Branch: <code className="font-code text-stone-800">{link.branchId}</code>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>Template: {tplName}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-stone-500" />
                            {countdown.text}
                          </span>
                        </div>
                      </div>

                      {isActive && (
                        isConfirmingRevoke ? (
                          <div className="flex items-center gap-1.5 shrink-0 text-xs">
                            <button
                              type="button"
                              onClick={() => setConfirmRevokeId(null)}
                              className="px-2.5 py-1.5 rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={revokingId === link.shareId}
                              onClick={() => void handleRevokeLink(link.shareId)}
                              className="px-2.5 py-1.5 rounded-md bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                            >
                              {revokingId === link.shareId ? 'Revoking…' : 'Confirm Revoke'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRevokeId(link.shareId)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-red-200 bg-white text-red-700 hover:bg-red-50 transition shrink-0"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            Revoke
                          </button>
                        )
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 bg-stone-50 border border-stone-200 rounded-md px-3 py-2">
                      <code className="font-code text-xs text-stone-700 flex-1 min-w-0 truncate">
                        {fullUrl}
                      </code>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => copyShareUrl(link.shareId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-stone-200 text-stone-700 hover:bg-stone-100"
                        >
                          {copiedId === link.shareId ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-700" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copy URL
                            </>
                          )}
                        </button>
                        <a
                          href={`/s/${encodeURIComponent(link.shareId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-white border border-stone-200 text-stone-700 hover:bg-stone-100"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open
                        </a>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= SUB-VIEW 2: VISIBILITY MATRIX (/shares/visibility) ================= */}
      {currentSub === 'visibility' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-xs text-stone-600">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>
              Private fields and restricted entries are stripped on the server before any shared resume is sent.
            </span>
          </div>

          {/* Default Branch Audience */}
          <div className="bg-white border border-stone-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-editorial text-base font-semibold text-stone-900">
                Default Branch Audience
              </h2>
              <p className="text-xs text-stone-600">
                Applies to all sections and entries in <strong className="font-medium text-stone-800">{branch.name}</strong> unless overridden below.
              </p>
            </div>
            <select
              aria-label="Default branch visibility level"
              value={policy.defaultLevel}
              onChange={(e) => updateDefaultLevel(e.target.value as AudienceLevel)}
              className={`text-xs font-medium border rounded-md px-3 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 ${audienceSelectTint(
                policy.defaultLevel
              )}`}
            >
              {AUDIENCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.description}
                </option>
              ))}
            </select>
          </div>

          {/* Accordion 1: Sensitive Fields (Open by default) */}
          <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordion.sensitive}
              aria-controls="visibility-sensitive-fields"
              onClick={() =>
                setOpenAccordion((prev) => ({ ...prev, sensitive: !prev.sensitive }))
              }
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-stone-50 transition"
            >
              <div>
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Contact &amp; Sensitive Fields ({SENSITIVE_FIELD_META.length})
                </h3>
                <p className="text-xs text-stone-500">
                  Email, phone, street address, GPA, compensation, and personal identifiers.
                </p>
              </div>
              {openAccordion.sensitive ? (
                <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
              )}
            </button>

            {openAccordion.sensitive && (
              <div id="visibility-sensitive-fields" className="divide-y divide-stone-200 border-t border-stone-200">
                {SENSITIVE_FIELD_META.map((field) => {
                  const rule: VisibilityRule = policy.sensitiveFields?.[field.key] || {
                    level: policy.defaultLevel,
                  };
                  return (
                    <div key={field.key} className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[13px] font-medium text-stone-900">{field.label}</span>
                        <select
                          aria-label={`Visibility for ${field.label}`}
                          value={rule.level}
                          onChange={(e) =>
                            updateSensitiveFieldRule(field.key, e.target.value as AudienceLevel)
                          }
                          className={`text-xs font-medium border rounded-md px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 ${audienceSelectTint(
                            rule.level
                          )}`}
                        >
                          {AUDIENCE_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {rule.level === 'circles' && (
                        <CircleMultiSelect
                          circles={circles}
                          selectedIds={rule.circleIds || []}
                          onChange={(ids) => updateSensitiveFieldRule(field.key, 'circles', ids)}
                          onJumpToCircles={() => switchSubRoute('circles')}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Accordion 2: Resume Sections */}
          <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordion.sections}
              aria-controls="visibility-sections"
              onClick={() =>
                setOpenAccordion((prev) => ({ ...prev, sections: !prev.sections }))
              }
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-stone-50 transition"
            >
              <div>
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Resume Sections ({DEFAULT_SECTION_ORDER.length})
                </h3>
                <p className="text-xs text-stone-500">
                  Override visibility for entire sections such as References, Grants, or Publications.
                </p>
              </div>
              {openAccordion.sections ? (
                <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
              )}
            </button>

            {openAccordion.sections && (
              <div id="visibility-sections" className="border-t border-stone-200">
                <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between text-xs">
                  <span className="text-stone-600">Showing populated sections first</span>
                  <label className="inline-flex items-center gap-1.5 text-stone-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showEmptySections}
                      onChange={(e) => setShowEmptySections(e.target.checked)}
                      className="rounded border-stone-300 accent-[#3730A3]"
                    />
                    <span>Show empty sections</span>
                  </label>
                </div>

                <div className="divide-y divide-stone-200">
                  {orderedSectionRows.map((sec) => {
                    const explicitRule = policy.sections?.[sec];
                    const count = sectionItemCount(sec);
                    const selectVal = explicitRule ? explicitRule.level : 'inherit';

                    return (
                      <div key={sec} className="px-4 py-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[13px] font-medium text-stone-900">
                              {SECTION_HEADINGS.en[sec]}
                            </span>
                            <span className="text-xs text-stone-500 tabular-nums">
                              {sec === 'basics' ? 'Profile summary' : `${count} ${count === 1 ? 'entry' : 'entries'}`}
                            </span>
                          </div>
                          <select
                            aria-label={`Section visibility for ${SECTION_HEADINGS.en[sec]}`}
                            value={selectVal}
                            onChange={(e) =>
                              updateSectionRule(sec, e.target.value as AudienceLevel | 'inherit')
                            }
                            className={`text-xs font-medium border rounded-md px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 ${audienceSelectTint(
                              selectVal
                            )}`}
                          >
                            <option value="inherit">Inherit ({policy.defaultLevel})</option>
                            {AUDIENCE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {explicitRule?.level === 'circles' && (
                          <CircleMultiSelect
                            circles={circles}
                            selectedIds={explicitRule.circleIds || []}
                            onChange={(ids) => updateSectionRule(sec, 'circles', ids)}
                            onJumpToCircles={() => switchSubRoute('circles')}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Accordion 3: Individual Entry Overrides */}
          <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
            <button
              type="button"
              aria-expanded={openAccordion.items}
              aria-controls="visibility-item-overrides"
              onClick={() =>
                setOpenAccordion((prev) => ({ ...prev, items: !prev.items }))
              }
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-stone-50 transition"
            >
              <div>
                <h3 className="font-editorial text-base font-semibold text-stone-900">
                  Individual Entry Overrides
                </h3>
                <p className="text-xs text-stone-500">
                  Hide or restrict specific roles, degrees, publications, or stealth projects.
                </p>
              </div>
              {openAccordion.items ? (
                <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
              ) : (
                <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
              )}
            </button>

            {openAccordion.items && (
              <div id="visibility-item-overrides" className="border-t border-stone-200">
                <div className="px-4 py-2.5 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'work', label: `Experience (${branch.data.work.length})` },
                      { id: 'education', label: `Education (${branch.data.education.length})` },
                      { id: 'publications', label: `Publications (${branch.data.publications.length})` },
                      { id: 'projects', label: `Projects (${branch.data.projects.length})` },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setOverrideCategory(cat.id)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md border transition tabular-nums ${
                        overrideCategory === cat.id
                          ? 'bg-indigo-50 text-[#3730A3] border-indigo-200'
                          : 'bg-white text-stone-600 border-stone-200 hover:text-stone-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {overrideItems.length === 0 ? (
                  <div className="p-6 text-center text-xs text-stone-500">
                    No entries in {SECTION_HEADINGS.en[overrideCategory]} yet.
                  </div>
                ) : (
                  <div className="divide-y divide-stone-200">
                    {overrideItems.map((item) => {
                      const rule = policy.items?.[item.id];
                      const selectVal = rule ? rule.level : 'inherit';
                      return (
                        <div key={item.id} className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-[13px] font-medium text-stone-900 truncate">{item.title}</p>
                              {item.subtitle && (
                                <p className="text-xs text-stone-500 truncate">{item.subtitle}</p>
                              )}
                            </div>
                            <select
                              aria-label={`Item visibility for ${item.title}`}
                              value={selectVal}
                              onChange={(e) =>
                                updateItemRule(item.id, e.target.value as AudienceLevel | 'inherit')
                              }
                              className={`text-xs font-medium border rounded-md px-2.5 py-1.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 ${audienceSelectTint(
                                selectVal
                              )}`}
                            >
                              <option value="inherit">Inherit Section</option>
                              {AUDIENCE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          {rule?.level === 'circles' && (
                            <CircleMultiSelect
                              circles={circles}
                              selectedIds={rule.circleIds || []}
                              onChange={(ids) => updateItemRule(item.id, 'circles', ids)}
                              onJumpToCircles={() => switchSubRoute('circles')}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= SUB-VIEW 3: SHARING CIRCLES (/shares/circles) ================= */}
      {currentSub === 'circles' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-stone-600">
              Group trusted reviewers (e.g., Mentors, Hiring Committee, Lab Mates) to unlock specific fields or links.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('/settings/integrations')}
                className="text-xs font-medium text-stone-600 hover:text-stone-900 underline"
              >
                Sync Bluesky Mutuals →
              </button>
              <button
                type="button"
                onClick={openCreateCircleModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50"
              >
                <Plus className="w-3.5 h-3.5" />
                New Circle
              </button>
            </div>
          </div>

          {circles.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-lg p-10 text-center space-y-3">
              <div className="w-10 h-10 mx-auto rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-600">
                <Users className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h2 className="font-editorial text-lg font-semibold text-stone-900">
                  No sharing circles yet
                </h2>
                <p className="text-xs text-stone-600">
                  Create a circle with reviewer emails or import your Bluesky Mutuals from Integrations.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateCircleModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Create First Circle
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {circles.map((circle) => {
                const emailCount = circle.memberEmails?.length || 0;
                const uidCount = circle.memberUids?.length || 0;
                const didCount = circle.memberAtprotoDids?.length || 0;
                const totalMembers = emailCount + uidCount + didCount;
                const isConfirmingDel = confirmDeleteCircleId === circle.circleId;

                return (
                  <article
                    key={circle.circleId}
                    className="bg-white border border-stone-200 rounded-lg p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <h3 className="font-editorial text-base font-semibold text-stone-900 truncate">
                            {circle.name}
                          </h3>
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                            {circle.source === 'bluesky-mutuals' ? 'Bluesky Sync' : 'Manual'}
                          </span>
                        </div>
                        <span className="text-xs text-stone-500 tabular-nums shrink-0">
                          {totalMembers} {totalMembers === 1 ? 'member' : 'members'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {(circle.memberEmails || []).slice(0, 4).map((email) => (
                          <span
                            key={email}
                            className="font-code text-[11px] px-2 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-700"
                          >
                            {email}
                          </span>
                        ))}
                        {(circle.memberUids || []).slice(0, 2).map((uid) => (
                          <span
                            key={uid}
                            className="font-code text-[11px] px-2 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-600"
                          >
                            uid:{uid.slice(0, 10)}…
                          </span>
                        ))}
                        {(circle.memberAtprotoDids || []).slice(0, 2).map((did) => (
                          <span
                            key={did}
                            className="font-code text-[11px] px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-[#3730A3]"
                          >
                            {did.slice(0, 18)}…
                          </span>
                        ))}
                        {totalMembers > 6 && (
                          <span className="text-[11px] text-stone-500 self-center">
                            +{totalMembers - 6} more
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-stone-100 flex items-center justify-end gap-2">
                      {isConfirmingDel ? (
                        <div className="flex items-center gap-1.5 text-xs">
                          <span className="text-red-700 font-medium">Delete circle?</span>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCircleId(null)}
                            className="px-2.5 py-1 rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteCircle(circle.circleId)}
                            className="px-2.5 py-1 rounded-md bg-red-700 text-white hover:bg-red-800"
                          >
                            Confirm
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditCircleModal(circle)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCircleId(circle.circleId)}
                            aria-label={`Delete ${circle.name}`}
                            className="inline-flex items-center p-1.5 text-xs rounded-md border border-stone-200 bg-white text-red-700 hover:bg-red-50 hover:border-red-200"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= QUICK SHARE MODAL ================= */}
      {shareModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shares-quick-share-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShareModalOpen(false);
          }}
        >
          <div className="w-full max-w-[540px] max-h-[90vh] overflow-y-auto bg-white rounded-xl border border-stone-200 shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
              <div>
                <h2
                  id="shares-quick-share-title"
                  className="font-editorial text-lg font-semibold text-stone-900"
                >
                  New Protected Share Link
                </h2>
                <p className="text-xs text-stone-500">
                  Issue an expiring, audience-scoped, or blind-review link.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5">
              <QuickShareModalContent
                branch={branch}
                branches={branches}
                allTemplates={allTemplates}
                circles={circles}
                isAuthenticated={isAuthenticated}
                onCreateShareLink={onCreateShareLink}
                onRequireSignIn={onRequireSignIn}
                onClose={() => setShareModalOpen(false)}
                onOpenVisibilitySettings={() => switchSubRoute('visibility')}
              />
            </div>
          </div>
        </div>
      )}

      {/* ================= CREATE / EDIT CIRCLE MODAL ================= */}
      {circleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="circle-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCircleModalOpen(false);
          }}
        >
          <div className="w-full max-w-[520px] max-h-[90vh] overflow-y-auto bg-white rounded-xl border border-stone-200 shadow-2xl">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
              <h2
                id="circle-modal-title"
                className="font-editorial text-lg font-semibold text-stone-900"
              >
                {editingCircleId ? 'Edit Sharing Circle' : 'New Sharing Circle'}
              </h2>
              <button
                type="button"
                onClick={() => setCircleModalOpen(false)}
                aria-label="Close circle modal"
                className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCircle} className="p-5 space-y-4">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                  Circle Name
                </span>
                <input
                  type="text"
                  value={circleName}
                  onChange={(e) => setCircleName(e.target.value)}
                  placeholder="e.g., Mentors, Hiring Committee, Lab Mates"
                  className="w-full text-[13px] px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                  Member Emails
                </span>
                <textarea
                  rows={3}
                  value={circleEmailsText}
                  onChange={(e) => setCircleEmailsText(e.target.value)}
                  placeholder={'reviewer@example.com\nmentor@university.edu'}
                  className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                />
                <span className="text-[11px] text-stone-500">
                  Separate multiple emails with commas or new lines.
                </span>
              </label>

              {/* Collapsible Advanced Identifiers (User IDs & Bluesky DIDs) */}
              <div className="pt-1 border-t border-stone-200">
                <button
                  type="button"
                  aria-expanded={showAdvancedIds}
                  aria-controls="circle-advanced-ids"
                  onClick={() => setShowAdvancedIds((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900"
                >
                  {showAdvancedIds ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  Advanced identifiers (User IDs &amp; Bluesky DIDs)
                </button>

                {showAdvancedIds && (
                  <div id="circle-advanced-ids" className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-stone-700">Member User IDs</span>
                      <textarea
                        rows={3}
                        value={circleUidsText}
                        onChange={(e) => setCircleUidsText(e.target.value)}
                        placeholder="Comma or newline separated"
                        className="w-full font-code text-[11px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-stone-700">ATProto / Bluesky DIDs</span>
                      <textarea
                        rows={3}
                        value={circleDidsText}
                        onChange={(e) => setCircleDidsText(e.target.value)}
                        placeholder="did:plc:example123..."
                        className="w-full font-code text-[11px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                      />
                    </label>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-stone-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCircleModalOpen(false)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCircle}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40"
                >
                  {savingCircle ? 'Saving…' : editingCircleId ? 'Update Circle' : 'Save Circle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default VisibilitySharePanel;
