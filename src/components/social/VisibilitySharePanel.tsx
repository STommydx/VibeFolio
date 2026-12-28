import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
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

export interface VisibilitySharePanelProps {
  branch: ResumeBranch;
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
}

type PanelTab = 'visibility' | 'circles' | 'links';
type ExpiryPreset = '24h' | '7d' | '30d' | 'custom';
type OverrideCategory = 'work' | 'education' | 'publications' | 'projects';

const AUDIENCE_OPTIONS: Array<{ value: AudienceLevel; label: string; description: string }> = [
  { value: 'public', label: 'Public', description: 'Any signed-in viewer' },
  { value: 'followers', label: 'Followers', description: 'Users who follow you' },
  { value: 'mutuals', label: 'Mutuals', description: 'Mutual followers only' },
  { value: 'circles', label: 'Circles', description: 'Selected sharing circles' },
  { value: 'private', label: 'Private', description: 'Owner only — always redacted' },
];

const SENSITIVE_FIELD_META: Array<{ key: SensitiveFieldKey; label: string; hint: string }> = [
  { key: 'email', label: 'Email Address', hint: 'basics.email' },
  { key: 'phone', label: 'Phone Number', hint: 'basics.phone' },
  { key: 'location.address', label: 'Street Address', hint: 'basics.location.address' },
  { key: 'location.postalCode', label: 'Postal / ZIP Code', hint: 'basics.location.postalCode' },
  { key: 'url', label: 'Personal Website URL', hint: 'basics.url' },
  { key: 'photoUrl', label: 'Profile Photo', hint: 'basics.photoUrl' },
  { key: 'pronouns', label: 'Pronouns', hint: 'basics.pronouns' },
  { key: 'education.score', label: 'GPA / Academic Score', hint: 'education[].score' },
  { key: 'work.compensation', label: 'Compensation / Salary', hint: 'work[].compensation' },
];

function audienceBadgeClass(level: AudienceLevel): string {
  switch (level) {
    case 'public':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'followers':
      return 'bg-sky-50 text-sky-800 border-sky-200';
    case 'mutuals':
      return 'bg-indigo-50 text-indigo-800 border-indigo-200';
    case 'circles':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'private':
      return 'bg-rose-50 text-rose-800 border-rose-200';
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
      <div className="flex items-center gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-1.5">
        <span>No circles defined yet.</span>
        {onJumpToCircles && (
          <button type="button" onClick={onJumpToCircles} className="underline font-medium hover:text-amber-950">
            Create a circle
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
    <div className="flex flex-wrap gap-1.5 mt-1.5">
      {circles.map((circle) => {
        const active = selectedIds.includes(circle.circleId);
        return (
          <button
            key={circle.circleId}
            type="button"
            onClick={() => toggle(circle.circleId)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded-full border transition ${
              active
                ? 'bg-stone-900 text-white border-stone-900'
                : 'bg-white text-stone-700 border-stone-200 hover:border-stone-400'
            }`}
          >
            {active && <Check className="w-2.5 h-2.5" />}
            <span>{circle.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function VisibilitySharePanel({
  branch,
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
}: VisibilitySharePanelProps) {
  const [tab, setTab] = useState<PanelTab>('visibility');
  const [overrideCategory, setOverrideCategory] = useState<OverrideCategory>('work');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [statusNotice, setStatusNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Circle editor state
  const [editingCircleId, setEditingCircleId] = useState<string | null>(null);
  const [circleName, setCircleName] = useState('');
  const [circleEmailsText, setCircleEmailsText] = useState('');
  const [circleUidsText, setCircleUidsText] = useState('');
  const [circleDidsText, setCircleDidsText] = useState('');
  const [savingCircle, setSavingCircle] = useState(false);

  // Share link generator state
  const [linkLabel, setLinkLabel] = useState(`${branch.name} — Review Packet`);
  const [linkTemplateId, setLinkTemplateId] = useState(branch.templateId);
  const [linkAudience, setLinkAudience] = useState<AudienceLevel>('public');
  const [linkCircleIds, setLinkCircleIds] = useState<string[]>([]);
  const [expiryPreset, setExpiryPreset] = useState<ExpiryPreset>('7d');
  const [customExpiry, setCustomExpiry] = useState(() => {
    const d = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 16);
  });
  const [blindReview, setBlindReview] = useState(false);
  const [maskOrganizations, setMaskOrganizations] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    setLinkTemplateId(branch.templateId);
  }, [branch.templateId]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const policy = branch.visibility;

  function sectionItemCount(key: SectionKey): number {
    if (key === 'basics') return 1;
    const arr = branch.data[key];
    return Array.isArray(arr) ? arr.length : 0;
  }

  function updateDefaultLevel(level: AudienceLevel) {
    onUpdateVisibility({
      ...policy,
      defaultLevel: level,
    });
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

  // --- Circles handlers ---
  function startNewCircle() {
    setEditingCircleId(null);
    setCircleName('');
    setCircleEmailsText('');
    setCircleUidsText('');
    setCircleDidsText('');
  }

  function startEditCircle(c: SharingCircle) {
    setEditingCircleId(c.circleId);
    setCircleName(c.name);
    setCircleEmailsText((c.memberEmails || []).join('\n'));
    setCircleUidsText((c.memberUids || []).join('\n'));
    setCircleDidsText((c.memberAtprotoDids || []).join('\n'));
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
      startNewCircle();
      setStatusNotice({ type: 'success', text: `Saved circle "${circle.name}".` });
    } catch (err) {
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
      if (editingCircleId === circleId) startNewCircle();
      setStatusNotice({ type: 'success', text: 'Sharing circle removed.' });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to delete circle.',
      });
    }
  }

  // --- Share Link handlers ---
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

  async function handleCreateShareLink(e: React.FormEvent) {
    e.preventDefault();
    setStatusNotice(null);

    if (linkAudience === 'circles' && linkCircleIds.length === 0) {
      setStatusNotice({ type: 'error', text: 'Select at least one allowed circle for a Circles-tier share link.' });
      return;
    }

    const ok = await onRequireSignIn();
    if (!ok) return;

    setCreatingLink(true);
    try {
      const shareId = generateShareId();
      const newLink: ShareLink = {
        shareId,
        ownerId: branch.ownerId,
        branchId: branch.branchId,
        templateId: linkTemplateId || branch.templateId,
        label: linkLabel.trim() || `${branch.name} Share`,
        audienceTier: linkAudience,
        allowedCircleIds: linkAudience === 'circles' ? linkCircleIds : [],
        blindReview,
        maskOrganizations,
        revoked: false,
        expiresAt: computeExpiryIso(),
        createdAt: new Date().toISOString(),
      };
      await onCreateShareLink(newLink);
      setStatusNotice({ type: 'success', text: `Created protected share link "${newLink.label}".` });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to generate share link.',
      });
    } finally {
      setCreatingLink(false);
    }
  }

  async function handleRevokeLink(shareId: string) {
    setStatusNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;
    try {
      await onRevokeShareLink(shareId);
      setStatusNotice({ type: 'success', text: 'Share link revoked immediately.' });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to revoke share link.',
      });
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
    <div className="flex flex-col h-full bg-stone-50 text-stone-900">
      {/* Header */}
      <div className="bg-white border-b border-stone-200 px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-editorial text-lg font-semibold text-stone-900 tracking-tight">
                Privacy, Circles &amp; Share Links
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                <ShieldCheck className="w-3 h-3 text-emerald-700" />
                Server-Enforced Privacy
              </span>
            </div>
            <p className="text-xs text-stone-500 mt-0.5">
              Branch: <span className="font-code text-stone-800">{branch.name}</span> — redacted fields are stripped server-side before delivery.
            </p>
          </div>

          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('visibility')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                tab === 'visibility'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              Visibility Matrix
            </button>
            <button
              type="button"
              onClick={() => setTab('circles')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                tab === 'circles'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Circles ({circles.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('links')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                tab === 'links'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              Share Links ({activeLinkCount})
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {!isAuthenticated && (
          <div className="bg-white border border-stone-200 rounded-lg px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-stone-700">
              <Lock className="w-3.5 h-3.5 text-stone-500" />
              <span>You can configure visibility rules locally. Sign in with Google to save circles and issue live share links.</span>
            </div>
            <button
              type="button"
              onClick={() => void onRequireSignIn()}
              className="px-2.5 py-1 rounded bg-stone-900 text-white font-medium hover:bg-stone-800 transition"
            >
              Sign in with Google
            </button>
          </div>
        )}

        {statusNotice && (
          <div
            role="alert"
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
              statusNotice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {statusNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{statusNotice.text}</span>
          </div>
        )}

        {/* ================= TAB 1: VISIBILITY MATRIX ================= */}
        {tab === 'visibility' && (
          <div className="space-y-4">
            {/* Default Branch Level */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-sm font-semibold text-stone-900">
                    Default Branch Audience
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Applies to all sections and entries unless overridden below.
                  </p>
                </div>
                <select
                  aria-label="Default branch visibility level"
                  value={policy.defaultLevel}
                  onChange={(e) => updateDefaultLevel(e.target.value as AudienceLevel)}
                  className="text-xs font-medium bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1.5 text-stone-900"
                >
                  {AUDIENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} — {opt.description}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Sensitive-Field Visibility */}
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/60">
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  Sensitive-Field Redaction Rules
                </h3>
                <p className="text-[11px] text-stone-500">
                  Granular server-enforced controls for contact details, GPA, and private compensation.
                </p>
              </div>
              <div className="divide-y divide-stone-100">
                {SENSITIVE_FIELD_META.map((field) => {
                  const rule: VisibilityRule = policy.sensitiveFields?.[field.key] || {
                    level: policy.defaultLevel,
                  };
                  return (
                    <div key={field.key} className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-medium text-stone-900">{field.label}</span>
                          <span className="font-code text-[10px] text-stone-400 ml-2">{field.hint}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] uppercase font-medium px-1.5 py-0.5 rounded border ${audienceBadgeClass(
                              rule.level
                            )}`}
                          >
                            {rule.level}
                          </span>
                          <select
                            aria-label={`Visibility for ${field.label}`}
                            value={rule.level}
                            onChange={(e) =>
                              updateSensitiveFieldRule(field.key, e.target.value as AudienceLevel)
                            }
                            className="text-xs bg-stone-50 border border-stone-200 rounded px-2 py-1 text-stone-800"
                          >
                            {AUDIENCE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {rule.level === 'circles' && (
                        <CircleMultiSelect
                          circles={circles}
                          selectedIds={rule.circleIds || []}
                          onChange={(ids) => updateSensitiveFieldRule(field.key, 'circles', ids)}
                          onJumpToCircles={() => setTab('circles')}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Section-Level Visibility */}
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/60">
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  Section-Level Visibility
                </h3>
                <p className="text-[11px] text-stone-500">
                  Control which career and academic sections are exposed to each audience tier.
                </p>
              </div>
              <div className="divide-y divide-stone-100">
                {DEFAULT_SECTION_ORDER.map((sec) => {
                  const explicitRule = policy.sections?.[sec];
                  const effectiveLevel: AudienceLevel = explicitRule?.level ?? policy.defaultLevel;
                  const count = sectionItemCount(sec);

                  return (
                    <div key={sec} className="px-4 py-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-xs font-medium text-stone-900">
                            {SECTION_HEADINGS.en[sec]}
                          </span>
                          <span className="font-code text-[10px] text-stone-400">
                            {sec === 'basics' ? 'profile' : `${count} item${count === 1 ? '' : 's'}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[10px] uppercase font-medium px-1.5 py-0.5 rounded border ${audienceBadgeClass(
                              effectiveLevel
                            )}`}
                          >
                            {explicitRule ? effectiveLevel : `Default (${effectiveLevel})`}
                          </span>
                          <select
                            aria-label={`Section visibility for ${SECTION_HEADINGS.en[sec]}`}
                            value={explicitRule ? explicitRule.level : 'inherit'}
                            onChange={(e) =>
                              updateSectionRule(
                                sec,
                                e.target.value as AudienceLevel | 'inherit'
                              )
                            }
                            className="text-xs bg-stone-50 border border-stone-200 rounded px-2 py-1 text-stone-800"
                          >
                            <option value="inherit">Inherit ({policy.defaultLevel})</option>
                            {AUDIENCE_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {explicitRule?.level === 'circles' && (
                        <CircleMultiSelect
                          circles={circles}
                          selectedIds={explicitRule.circleIds || []}
                          onChange={(ids) => updateSectionRule(sec, 'circles', ids)}
                          onJumpToCircles={() => setTab('circles')}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Item-Level Overrides */}
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/60 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-sm font-semibold text-stone-900">
                    Item-Level Visibility Overrides
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Hide or restrict individual roles, degrees, publications, or stealth projects.
                  </p>
                </div>
                <div className="inline-flex rounded border border-stone-200 bg-white p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'work', label: `Work (${branch.data.work.length})` },
                      { id: 'education', label: `Education (${branch.data.education.length})` },
                      { id: 'publications', label: `Publications (${branch.data.publications.length})` },
                      { id: 'projects', label: `Projects (${branch.data.projects.length})` },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setOverrideCategory(cat.id)}
                      className={`px-2 py-1 rounded font-medium transition ${
                        overrideCategory === cat.id
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              {overrideItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-500">
                  No entries in {SECTION_HEADINGS.en[overrideCategory]} yet.
                </div>
              ) : (
                <div className="divide-y divide-stone-100">
                  {overrideItems.map((item) => {
                    const rule = policy.items?.[item.id];
                    return (
                      <div key={item.id} className="px-4 py-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-stone-900 truncate">{item.title}</p>
                            {item.subtitle && (
                              <p className="text-[11px] text-stone-500 truncate">{item.subtitle}</p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {rule && (
                              <span
                                className={`text-[10px] uppercase font-medium px-1.5 py-0.5 rounded border ${audienceBadgeClass(
                                  rule.level
                                )}`}
                              >
                                {rule.level}
                              </span>
                            )}
                            <select
                              aria-label={`Item visibility for ${item.title}`}
                              value={rule ? rule.level : 'inherit'}
                              onChange={(e) =>
                                updateItemRule(
                                  item.id,
                                  e.target.value as AudienceLevel | 'inherit'
                                )
                              }
                              className="text-xs bg-stone-50 border border-stone-200 rounded px-2 py-1 text-stone-800"
                            >
                              <option value="inherit">Inherit Section</option>
                              {AUDIENCE_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        {rule?.level === 'circles' && (
                          <CircleMultiSelect
                            circles={circles}
                            selectedIds={rule.circleIds || []}
                            onChange={(ids) => updateItemRule(item.id, 'circles', ids)}
                            onJumpToCircles={() => setTab('circles')}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 2: CUSTOM CIRCLES ================= */}
        {tab === 'circles' && (
          <div className="space-y-4">
            <form onSubmit={handleSaveCircle} className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  {editingCircleId ? 'Edit Sharing Circle' : 'Create Custom Sharing Circle'}
                </h3>
                {editingCircleId && (
                  <button
                    type="button"
                    onClick={startNewCircle}
                    className="text-xs text-stone-600 underline hover:text-stone-900"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-stone-700">Circle Name</span>
                <input
                  type="text"
                  value={circleName}
                  onChange={(e) => setCircleName(e.target.value)}
                  placeholder="e.g., Mentors, Hiring Committee, Lab Mates"
                  className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Member Emails</span>
                  <textarea
                    rows={3}
                    value={circleEmailsText}
                    onChange={(e) => setCircleEmailsText(e.target.value)}
                    placeholder="reviewer@example.com&#10;mentor@university.edu"
                    className="w-full font-code text-[11px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Member User IDs</span>
                  <textarea
                    rows={3}
                    value={circleUidsText}
                    onChange={(e) => setCircleUidsText(e.target.value)}
                    placeholder="Comma or newline separated UIDs"
                    className="w-full font-code text-[11px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">ATProto DIDs</span>
                  <textarea
                    rows={3}
                    value={circleDidsText}
                    onChange={(e) => setCircleDidsText(e.target.value)}
                    placeholder="did:plc:example123..."
                    className="w-full font-code text-[11px] px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[11px] text-stone-500">
                  Separate multiple identifiers with commas or new lines.
                </span>
                <button
                  type="submit"
                  disabled={savingCircle}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {savingCircle ? 'Saving...' : editingCircleId ? 'Update Circle' : 'Save Circle'}
                </button>
              </div>
            </form>

            {/* Saved Circles List */}
            <div className="space-y-2.5">
              {circles.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-lg p-6 text-center text-xs text-stone-500">
                  No sharing circles yet. Create a circle above or import Bluesky Mutuals from the Community &amp; ATProto tab.
                </div>
              ) : (
                circles.map((circle) => (
                  <div
                    key={circle.circleId}
                    className="bg-white border border-stone-200 rounded-lg p-3.5 flex flex-wrap items-start justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="font-editorial text-sm font-semibold text-stone-900">
                          {circle.name}
                        </h4>
                        <span className="font-code text-[10px] uppercase px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600">
                          {circle.source}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-3 text-[11px] text-stone-500">
                        <span>{circle.memberEmails?.length || 0} email(s)</span>
                        <span>{circle.memberUids?.length || 0} user ID(s)</span>
                        <span>{circle.memberAtprotoDids?.length || 0} ATProto DID(s)</span>
                      </div>
                      {circle.memberEmails && circle.memberEmails.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-1">
                          {circle.memberEmails.slice(0, 5).map((email) => (
                            <span
                              key={email}
                              className="font-code text-[10px] px-1.5 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-700"
                            >
                              {email}
                            </span>
                          ))}
                          {circle.memberEmails.length > 5 && (
                            <span className="text-[10px] text-stone-400">
                              +{circle.memberEmails.length - 5} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditCircle(circle)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                      >
                        <Edit3 className="w-3 h-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCircle(circle.circleId)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded border border-stone-200 bg-white text-rose-700 hover:bg-rose-50 hover:border-rose-200"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* ================= TAB 3: SHARE LINKS & BLIND REVIEW ================= */}
        {tab === 'links' && (
          <div className="space-y-4">
            {/* Share Link Generator */}
            <form onSubmit={handleCreateShareLink} className="bg-white border border-stone-200 rounded-lg p-4 space-y-3.5">
              <div>
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  Generate Protected Share Link
                </h3>
                <p className="text-[11px] text-stone-500">
                  Reviewers sign in with Google before viewing the server-redacted resume or posting live review comments.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Share Label</span>
                  <input
                    type="text"
                    value={linkLabel}
                    onChange={(e) => setLinkLabel(e.target.value)}
                    placeholder="e.g., Faculty Committee Blind Review"
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Render Template</span>
                  <select
                    value={linkTemplateId}
                    onChange={(e) => setLinkTemplateId(e.target.value)}
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  >
                    {allTemplates.map((tpl) => (
                      <option key={tpl.id} value={tpl.id}>
                        {tpl.name} ({tpl.engine.toUpperCase()})
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Audience Tier</span>
                  <select
                    value={linkAudience}
                    onChange={(e) => setLinkAudience(e.target.value as AudienceLevel)}
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  >
                    {AUDIENCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} — {opt.description}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="text-xs font-medium text-stone-700 block">Link Expiration</span>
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
                        onClick={() => setExpiryPreset(p.id)}
                        className={`py-1.5 text-xs font-medium rounded border transition ${
                          expiryPreset === p.id
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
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
                  <span className="text-xs font-medium text-stone-700">Custom Expiration Date &amp; Time</span>
                  <input
                    type="datetime-local"
                    value={customExpiry}
                    onChange={(e) => setCustomExpiry(e.target.value)}
                    className="text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                  />
                </label>
              )}

              {linkAudience === 'circles' && (
                <div className="rounded-md bg-stone-50 border border-stone-200 p-2.5">
                  <span className="text-xs font-medium text-stone-700 block">Allowed Circles</span>
                  <CircleMultiSelect
                    circles={circles}
                    selectedIds={linkCircleIds}
                    onChange={setLinkCircleIds}
                    onJumpToCircles={() => setTab('circles')}
                  />
                </div>
              )}

              {/* Blind Review Toggles */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition ${
                    blindReview
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-800 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={blindReview}
                    onChange={(e) => setBlindReview(e.target.checked)}
                    className="mt-0.5 accent-white"
                  />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <EyeOff className="w-3.5 h-3.5" />
                      Blind Review Anonymization
                    </div>
                    <p className={`text-[11px] leading-snug ${blindReview ? 'text-stone-300' : 'text-stone-500'}`}>
                      Replaces name with [Candidate] and strips email, phone, handles, photo, and graduation years.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-md border cursor-pointer transition ${
                    maskOrganizations
                      ? 'bg-stone-900 text-white border-stone-900'
                      : 'bg-stone-50 text-stone-800 border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={maskOrganizations}
                    onChange={(e) => setMaskOrganizations(e.target.checked)}
                    className="mt-0.5 accent-white"
                  />
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      <Shield className="w-3.5 h-3.5" />
                      Mask Employers &amp; Universities
                    </div>
                    <p className={`text-[11px] leading-snug ${maskOrganizations ? 'text-stone-300' : 'text-stone-500'}`}>
                      Deterministically replaces company and school names with [Organization A], [Institution 1].
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex items-center justify-end pt-1">
                <button
                  type="submit"
                  disabled={creatingLink}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40 transition"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {creatingLink ? 'Generating Link...' : 'Create Share Link'}
                </button>
              </div>
            </form>

            {/* Existing Share Links */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  Issued Share Links ({shareLinks.length})
                </h3>
                <span className="text-[11px] text-stone-500">
                  {activeLinkCount} active
                </span>
              </div>

              {shareLinks.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-lg p-6 text-center text-xs text-stone-500">
                  No share links created yet. Generate one above to invite reviewers.
                </div>
              ) : (
                shareLinks.map((link) => {
                  const countdown = formatExpiryCountdown(link.expiresAt, nowMs);
                  const isRevoked = link.revoked;
                  const isActive = !isRevoked && !countdown.expired;
                  const tplName = allTemplates.find((t) => t.id === link.templateId)?.name || link.templateId;
                  const fullUrl =
                    typeof window !== 'undefined'
                      ? `${window.location.origin}/s/${link.shareId}`
                      : `/s/${link.shareId}`;

                  return (
                    <div
                      key={link.shareId}
                      className={`bg-white border rounded-lg p-3.5 space-y-2.5 ${
                        isActive ? 'border-stone-200' : 'border-stone-200/80 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-editorial text-sm font-semibold text-stone-900">
                              {link.label}
                            </span>
                            {isRevoked ? (
                              <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
                                Revoked
                              </span>
                            ) : countdown.expired ? (
                              <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                                Expired
                              </span>
                            ) : (
                              <span className="text-[10px] font-medium uppercase px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                Active
                              </span>
                            )}
                            <span
                              className={`text-[10px] uppercase font-medium px-1.5 py-0.5 rounded border ${audienceBadgeClass(
                                link.audienceTier
                              )}`}
                            >
                              {link.audienceTier}
                            </span>
                            {link.blindReview && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-stone-900 text-white">
                                <EyeOff className="w-2.5 h-2.5" />
                                Blind Review
                              </span>
                            )}
                            {link.maskOrganizations && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-300">
                                Orgs Masked
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-stone-500">
                            <span>Branch: <code className="font-code text-stone-700">{link.branchId}</code></span>
                            <span>Template: {tplName}</span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {countdown.text}
                            </span>
                          </div>
                        </div>

                        {isActive && (
                          <button
                            type="button"
                            onClick={() => void handleRevokeLink(link.shareId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 transition shrink-0"
                          >
                            <Ban className="w-3 h-3" />
                            Revoke
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1.5">
                        <code className="font-code text-[11px] text-stone-700 flex-1 truncate">
                          {fullUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyShareUrl(link.shareId)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 shrink-0"
                        >
                          {copiedId === link.shareId ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              Copy URL
                            </>
                          )}
                        </button>
                        <a
                          href={`/s/${encodeURIComponent(link.shareId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded bg-white border border-stone-200 text-stone-700 hover:bg-stone-100 shrink-0"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Open
                        </a>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default VisibilitySharePanel;
