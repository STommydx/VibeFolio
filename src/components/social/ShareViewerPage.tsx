import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  ExternalLink,
  EyeOff,
  FileText,
  Filter,
  Loader2,
  Lock,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_SECTION_ORDER,
  type CareerProfile,
  type CompileResult,
  type LocaleCode,
  type RedactedShareResponse,
  type ReviewComment,
  type SectionKey,
} from '../../types/career';
import { isEmbeddedIframe } from '../../lib/firebase';
import {
  fetchRedactedShare,
  postReviewComment,
  subscribeShareComments,
  toggleResolveComment,
} from '../../lib/firestoreService';
import {
  compileAnyTemplate,
  findTemplateById,
  renderPdfToCanvases,
} from '../../compilers/index';
import { getSectionHeading } from '../../lib/locales';

export interface ShareViewerPageProps {
  shareId: string;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  onBackToStudio: () => void;
}

type PreviewTab = 'document' | 'outline' | 'source';
type CommentFilter = 'all' | 'open' | 'resolved';

interface ItemAnchorOption {
  id: string;
  label: string;
}

function getSectionItems(profile: CareerProfile, section: SectionKey): ItemAnchorOption[] {
  switch (section) {
    case 'work':
      return (profile.work || []).map((w) => ({
        id: w.id,
        label: `${w.position} — ${w.company}`,
      }));
    case 'education':
      return (profile.education || []).map((e) => ({
        id: e.id,
        label: `${e.studyType} ${e.area} — ${e.institution}`,
      }));
    case 'publications':
      return (profile.publications || []).map((p) => ({
        id: p.id,
        label: `${p.title.slice(0, 60)}${p.title.length > 60 ? '…' : ''}`,
      }));
    case 'projects':
      return (profile.projects || []).map((p) => ({ id: p.id, label: p.name }));
    case 'grants':
      return (profile.grants || []).map((g) => ({ id: g.id, label: g.title }));
    case 'teaching':
      return (profile.teaching || []).map((t) => ({ id: t.id, label: `${t.course} (${t.term})` }));
    case 'talks':
      return (profile.talks || []).map((t) => ({ id: t.id, label: t.title }));
    case 'patents':
      return (profile.patents || []).map((p) => ({ id: p.id, label: `${p.patentNumber}: ${p.title}` }));
    case 'service':
      return (profile.service || []).map((s) => ({ id: s.id, label: `${s.role} — ${s.organization}` }));
    case 'advising':
      return (profile.advising || []).map((a) => ({ id: a.id, label: `${a.studentName} (${a.level})` }));
    case 'awards':
      return (profile.awards || []).map((a) => ({ id: a.id, label: a.title }));
    case 'certificates':
      return (profile.certificates || []).map((c) => ({ id: c.id, label: c.name }));
    case 'skills':
      return (profile.skills || []).map((s) => ({ id: s.id, label: s.name }));
    case 'volunteer':
      return (profile.volunteer || []).map((v) => ({ id: v.id, label: `${v.position} — ${v.organization}` }));
    case 'languages':
      return (profile.languages || []).map((l) => ({ id: l.id, label: l.language }));
    case 'interests':
      return (profile.interests || []).map((i) => ({ id: i.id, label: i.name }));
    case 'references':
      return (profile.references || []).map((r) => ({ id: r.id, label: r.name }));
    default:
      return [];
  }
}

function classifyShareError(message: string): {
  kind: 'expired' | 'revoked' | 'denied' | 'not-found' | 'generic';
  title: string;
  detail: string;
} {
  const lower = message.toLowerCase();
  if (lower.includes('expired') || lower.includes('410')) {
    return {
      kind: 'expired',
      title: 'Share Link Expired',
      detail: 'This resume link has passed its scheduled expiration date and is no longer accessible.',
    };
  }
  if (lower.includes('revoked')) {
    return {
      kind: 'revoked',
      title: 'Share Link Revoked',
      detail: 'The resume owner has revoked access to this review link.',
    };
  }
  if (
    lower.includes('403') ||
    lower.includes('denied') ||
    lower.includes('circle') ||
    lower.includes('audience') ||
    lower.includes('forbidden')
  ) {
    return {
      kind: 'denied',
      title: 'Access Restricted',
      detail: message || 'Your account does not meet the audience or sharing circle requirement for this link.',
    };
  }
  if (lower.includes('404') || lower.includes('not found')) {
    return {
      kind: 'not-found',
      title: 'Share Link Not Found',
      detail: 'This share URL does not exist or may have been removed.',
    };
  }
  return {
    kind: 'generic',
    title: 'Unable to Load Protected Share',
    detail: message || 'An unexpected error occurred while loading this shared resume.',
  };
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function FullOutlineView({
  profile,
  locale,
  visibleSections,
}: {
  profile: CareerProfile;
  locale: LocaleCode;
  visibleSections: SectionKey[];
}) {
  const visibleSet = useMemo(() => new Set(visibleSections), [visibleSections]);

  return (
    <div className="bg-white border border-stone-200 rounded-lg shadow-[0_2px_12px_rgba(28,25,23,0.06)] p-6 sm:p-8 space-y-6 max-w-3xl mx-auto">
      {/* Basics Header */}
      <div className="border-b border-stone-200 pb-5 space-y-1.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="font-editorial text-2xl font-semibold text-stone-900">
            {profile.basics.name}
          </h2>
          {profile.basics.nativeName && (
            <span className="text-base text-stone-600">{profile.basics.nativeName}</span>
          )}
          {profile.basics.pronouns && (
            <span className="text-xs text-stone-500">({profile.basics.pronouns})</span>
          )}
        </div>
        {profile.basics.label && <p className="text-sm text-stone-700">{profile.basics.label}</p>}

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-600 pt-1">
          {profile.basics.email && <span>{profile.basics.email}</span>}
          {profile.basics.phone && <span>{profile.basics.phone}</span>}
          {profile.basics.url && <span>{profile.basics.url}</span>}
          {(profile.basics.location?.city || profile.basics.location?.region) && (
            <span>
              {[
                profile.basics.location.address,
                profile.basics.location.city,
                profile.basics.location.region,
                profile.basics.location.postalCode,
                profile.basics.location.countryCode,
              ]
                .filter(Boolean)
                .join(', ')}
            </span>
          )}
        </div>

        {profile.basics.profiles.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {profile.basics.profiles.map((soc) => (
              <span
                key={soc.id}
                className="font-code text-[11px] px-2 py-0.5 rounded bg-stone-100 text-stone-700"
              >
                {soc.network}: {soc.username || soc.url}
              </span>
            ))}
          </div>
        )}

        {profile.basics.summary && (
          <p className="text-xs text-stone-700 leading-relaxed pt-2">{profile.basics.summary}</p>
        )}
      </div>

      {/* Experience */}
      {visibleSet.has('work') && profile.work.length > 0 && (
        <section className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'work')}
          </h3>
          {profile.work.map((w) => (
            <div key={w.id} className="space-y-1 border-l-2 border-stone-200 pl-3.5">
              <div className="flex flex-wrap justify-between gap-2 text-xs">
                <span className="font-semibold text-stone-900">
                  {w.position} — {w.company}
                  {w.location ? ` (${w.location})` : ''}
                </span>
                <span className="font-code text-stone-500 shrink-0 tabular-nums">
                  {w.startDate} – {w.endDate || 'Present'}
                </span>
              </div>
              {w.summary && <p className="text-xs text-stone-600">{w.summary}</p>}
              {w.highlights.length > 0 && (
                <ul className="list-disc pl-4 text-xs text-stone-700 space-y-0.5">
                  {w.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Education */}
      {visibleSet.has('education') && profile.education.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'education')}
          </h3>
          {profile.education.map((edu) => (
            <div key={edu.id} className="space-y-0.5 text-xs">
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <span className="font-semibold text-stone-900">{edu.institution}</span> —{' '}
                  <span className="text-stone-700">
                    {edu.studyType} {edu.area}
                  </span>
                  {edu.score && <span className="text-stone-600 ml-1.5">({edu.score})</span>}
                </div>
                <span className="font-code text-stone-500 shrink-0 tabular-nums">
                  {edu.startDate} – {edu.endDate || ''}
                </span>
              </div>
              {edu.thesis && <p className="text-stone-600">Thesis: {edu.thesis}</p>}
              {edu.advisor && <p className="text-stone-600">Advisor: {edu.advisor}</p>}
              {edu.honors && edu.honors.length > 0 && (
                <p className="text-stone-600">Honors: {edu.honors.join(', ')}</p>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Skills */}
      {visibleSet.has('skills') && profile.skills.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'skills')}
          </h3>
          <div className="space-y-1.5 text-xs">
            {profile.skills.map((s) => (
              <div key={s.id}>
                <span className="font-semibold text-stone-900">{s.name}:</span>{' '}
                <span className="text-stone-700">{s.keywords.join(', ')}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Projects */}
      {visibleSet.has('projects') && profile.projects.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'projects')}
          </h3>
          {profile.projects.map((proj) => (
            <div key={proj.id} className="text-xs space-y-0.5">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold text-stone-900">{proj.name}</span>
                {(proj.startDate || proj.endDate) && (
                  <span className="font-code text-stone-500 tabular-nums">
                    {proj.startDate || ''}
                    {proj.endDate ? ` – ${proj.endDate}` : ''}
                  </span>
                )}
              </div>
              {proj.description && <p className="text-stone-700">{proj.description}</p>}
              {proj.highlights.length > 0 && (
                <ul className="list-disc pl-4 text-stone-700 space-y-0.5">
                  {proj.highlights.map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Publications */}
      {visibleSet.has('publications') && profile.publications.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'publications')}
          </h3>
          {profile.publications.map((pub) => (
            <div key={pub.id} className="text-xs space-y-0.5">
              <p className="font-medium text-stone-900">{pub.title}</p>
              <p className="text-stone-600">
                {pub.authors.join(', ')} · {pub.venue} ({pub.date})
                {pub.doi ? ` · DOI: ${pub.doi}` : ''}
              </p>
              {pub.summary && <p className="text-stone-600">{pub.summary}</p>}
            </div>
          ))}
        </section>
      )}

      {/* Grants */}
      {visibleSet.has('grants') && profile.grants.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'grants')}
          </h3>
          {profile.grants.map((g) => (
            <div key={g.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{g.title}</span> — {g.funder} ({g.role})
                {g.amount ? ` · ${g.amount}` : ''}
              </div>
              <span className="font-code text-stone-500 tabular-nums">
                {g.startDate}
                {g.endDate ? ` – ${g.endDate}` : ''}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Teaching */}
      {visibleSet.has('teaching') && profile.teaching.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'teaching')}
          </h3>
          {profile.teaching.map((t) => (
            <div key={t.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{t.course}</span> — {t.institution} ({t.role})
              </div>
              <span className="font-code text-stone-500">{t.term}</span>
            </div>
          ))}
        </section>
      )}

      {/* Talks */}
      {visibleSet.has('talks') && profile.talks.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'talks')}
          </h3>
          {profile.talks.map((t) => (
            <div key={t.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{t.title}</span> — {t.event}
                {t.location ? `, ${t.location}` : ''}
              </div>
              <span className="font-code text-stone-500 tabular-nums">{t.date}</span>
            </div>
          ))}
        </section>
      )}

      {/* Patents */}
      {visibleSet.has('patents') && profile.patents.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'patents')}
          </h3>
          {profile.patents.map((p) => (
            <div key={p.id} className="text-xs">
              <span className="font-semibold text-stone-900">{p.title}</span>{' '}
              <span className="font-code text-stone-600">({p.patentNumber}, {p.status})</span>
            </div>
          ))}
        </section>
      )}

      {/* Advising */}
      {visibleSet.has('advising') && profile.advising.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'advising')}
          </h3>
          {profile.advising.map((a) => (
            <div key={a.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{a.studentName}</span> ({a.level}, {a.institution})
                {a.currentPlacement ? ` → ${a.currentPlacement}` : ''}
              </div>
              <span className="font-code text-stone-500 tabular-nums">
                {a.startDate}
                {a.endDate ? ` – ${a.endDate}` : ''}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Academic & Community Service */}
      {visibleSet.has('service') && profile.service.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'service')}
          </h3>
          {profile.service.map((s) => (
            <div key={s.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{s.role}</span> — {s.organization}
                {s.venue ? ` (${s.venue})` : ''}
              </div>
              <span className="font-code text-stone-500 tabular-nums">
                {s.startDate}
                {s.endDate ? ` – ${s.endDate}` : ''}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Awards */}
      {visibleSet.has('awards') && profile.awards.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'awards')}
          </h3>
          {profile.awards.map((a) => (
            <div key={a.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{a.title}</span> — {a.awarder}
              </div>
              <span className="font-code text-stone-500 tabular-nums">{a.date}</span>
            </div>
          ))}
        </section>
      )}

      {/* Certificates */}
      {visibleSet.has('certificates') && profile.certificates.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'certificates')}
          </h3>
          {profile.certificates.map((c) => (
            <div key={c.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{c.name}</span> — {c.issuer}
              </div>
              <span className="font-code text-stone-500 tabular-nums">{c.date}</span>
            </div>
          ))}
        </section>
      )}

      {/* Volunteer */}
      {visibleSet.has('volunteer') && profile.volunteer.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'volunteer')}
          </h3>
          {profile.volunteer.map((v) => (
            <div key={v.id} className="flex flex-wrap justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-stone-900">{v.position}</span> — {v.organization}
              </div>
              <span className="font-code text-stone-500 tabular-nums">
                {v.startDate} – {v.endDate || 'Present'}
              </span>
            </div>
          ))}
        </section>
      )}

      {/* Languages */}
      {visibleSet.has('languages') && profile.languages.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'languages')}
          </h3>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-stone-700">
            {profile.languages.map((l) => (
              <span key={l.id}>
                <strong className="font-semibold text-stone-900">{l.language}</strong> ({l.fluency})
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Interests */}
      {visibleSet.has('interests') && profile.interests.length > 0 && (
        <section className="space-y-1.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'interests')}
          </h3>
          <div className="space-y-1 text-xs text-stone-700">
            {profile.interests.map((i) => (
              <div key={i.id}>
                <strong className="font-semibold text-stone-900">{i.name}</strong>
                {i.keywords.length > 0 ? `: ${i.keywords.join(', ')}` : ''}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* References */}
      {visibleSet.has('references') && profile.references.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-stone-600">
            {getSectionHeading(locale, 'references')}
          </h3>
          {profile.references.map((r) => (
            <div key={r.id} className="text-xs space-y-0.5">
              <p className="font-semibold text-stone-900">
                {r.name}
                {r.affiliation ? ` — ${r.affiliation}` : ''}
                {r.email ? ` (${r.email})` : ''}
              </p>
              {r.reference && <p className="text-stone-600">{r.reference}</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

export function ShareViewerPage({
  shareId,
  user,
  authLoading,
  onSignIn,
  onBackToStudio,
}: ShareViewerPageProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const embedded = useMemo(() => isEmbeddedIframe(), []);

  // Share payload state
  const [loadingShare, setLoadingShare] = useState(false);
  const [shareData, setShareData] = useState<RedactedShareResponse | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Compiled preview state
  const [compiling, setCompiling] = useState(false);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [pdfPageDataUrls, setPdfPageDataUrls] = useState<string[]>([]);
  const [previewTab, setPreviewTab] = useState<PreviewTab>('document');
  const [zoom, setZoom] = useState(1);

  // Popovers & Collapsible Comments Rail
  const [privacyPopoverOpen, setPrivacyPopoverOpen] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const privacyRef = useRef<HTMLDivElement | null>(null);
  const overflowRef = useRef<HTMLDivElement | null>(null);

  // Live Review Comments state
  const [comments, setComments] = useState<ReviewComment[]>([]);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [commentFilter, setCommentFilter] = useState<CommentFilter>('all');
  const [sectionFilter, setSectionFilter] = useState<'all' | SectionKey>('all');
  const [anchorSection, setAnchorSection] = useState<SectionKey>('work');
  const [anchorItemId, setAnchorItemId] = useState<string>('');
  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  // Dismiss popovers on outside click or Esc
  useEffect(() => {
    if (!privacyPopoverOpen && !overflowMenuOpen) return;
    function onDocClick(e: MouseEvent) {
      const target = e.target as Node;
      if (privacyPopoverOpen && privacyRef.current && !privacyRef.current.contains(target)) {
        setPrivacyPopoverOpen(false);
      }
      if (overflowMenuOpen && overflowRef.current && !overflowRef.current.contains(target)) {
        setOverflowMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPrivacyPopoverOpen(false);
        setOverflowMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [privacyPopoverOpen, overflowMenuOpen]);

  // STRICT Q10 GATE: Only fetch `/api/shares/:shareId` after authLoading is false AND user is authenticated.
  useEffect(() => {
    if (authLoading || !user) {
      setShareData(null);
      setShareError(null);
      return;
    }

    let cancelled = false;
    setLoadingShare(true);
    setShareError(null);

    fetchRedactedShare(shareId)
      .then((res) => {
        if (cancelled) return;
        setShareData(res);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setShareData(null);
        setShareError(err instanceof Error ? err.message : 'Failed to load shared resume.');
      })
      .finally(() => {
        if (!cancelled) setLoadingShare(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shareId, user, authLoading, reloadNonce]);

  // Compile redacted profile once loaded
  useEffect(() => {
    if (!shareData) {
      setCompileResult(null);
      setPdfPageDataUrls([]);
      return;
    }

    let cancelled = false;
    setCompiling(true);
    const tpl = findTemplateById(shareData.templateId);

    compileAnyTemplate(tpl, shareData.profile, shareData.designTokens, shareData.locale)
      .then(async (result) => {
        if (cancelled) return;
        setCompileResult(result);

        if (result.pdfBytes && result.pdfBytes.byteLength > 0) {
          try {
            const rendered = await renderPdfToCanvases(result.pdfBytes, { scale: 1.5 });
            if (!cancelled) {
              setPdfPageDataUrls(rendered.map((p) => p.dataUrl || '').filter(Boolean));
            }
          } catch {
            if (!cancelled) setPdfPageDataUrls([]);
          }
        } else {
          setPdfPageDataUrls([]);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setCompileResult({
          ok: false,
          engine: tpl.engine,
          sourceCode: '',
          durationMs: 0,
          cacheHit: false,
          warnings: [],
          error: err instanceof Error ? err.message : 'Failed to render shared resume.',
        });
      })
      .finally(() => {
        if (!cancelled) setCompiling(false);
      });

    return () => {
      cancelled = true;
    };
  }, [shareData]);

  // Subscribe to live review comments ONLY after shareData succeeds
  useEffect(() => {
    if (!user || !shareData) {
      setComments([]);
      return;
    }

    setCommentsError(null);
    const unsubscribe = subscribeShareComments(
      shareId,
      (list) => {
        setComments(list);
      },
      (err) => {
        setCommentsError(err.message || 'Live comments temporarily unavailable.');
      }
    );

    return () => unsubscribe();
  }, [shareId, user, shareData]);

  const visibleSections = useMemo<SectionKey[]>(() => {
    if (!shareData) return [];
    const hidden = new Set(shareData.redactionSummary?.hiddenSections || []);
    return DEFAULT_SECTION_ORDER.filter((sec) => !hidden.has(sec));
  }, [shareData]);

  useEffect(() => {
    const firstVisible = visibleSections[0];
    if (firstVisible && !visibleSections.includes(anchorSection)) {
      setAnchorSection(firstVisible);
      setAnchorItemId('');
    }
  }, [visibleSections, anchorSection]);

  const anchorItemOptions = useMemo(() => {
    if (!shareData) return [];
    return getSectionItems(shareData.profile, anchorSection);
  }, [shareData, anchorSection]);

  const itemLabelLookup = useMemo(() => {
    const map = new Map<string, string>();
    if (!shareData) return map;
    for (const sec of DEFAULT_SECTION_ORDER) {
      for (const opt of getSectionItems(shareData.profile, sec)) {
        map.set(opt.id, opt.label);
      }
    }
    return map;
  }, [shareData]);

  const filteredComments = useMemo(() => {
    return comments.filter((c) => {
      if (commentFilter === 'open' && c.resolved) return false;
      if (commentFilter === 'resolved' && !c.resolved) return false;
      if (sectionFilter !== 'all' && c.sectionKey !== sectionFilter) return false;
      return true;
    });
  }, [comments, commentFilter, sectionFilter]);

  async function handleSignInClick() {
    setSignInError(null);
    setSigningIn(true);
    try {
      await onSignIn();
    } catch (err: unknown) {
      setSignInError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In popup was blocked or cancelled. Try opening this link directly in your browser.'
      );
    } finally {
      setSigningIn(false);
    }
  }

  async function handlePostComment(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !shareData) return;
    const body = commentBody.trim();
    if (!body) return;

    setPostingComment(true);
    setCommentsError(null);
    try {
      const commentId = `cmt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const comment: ReviewComment = {
        commentId,
        shareId: shareData.shareId,
        ownerId: shareData.ownerId,
        authorUid: user.uid,
        authorName: user.displayName || user.email || 'Reviewer',
        authorPhotoURL: user.photoURL || undefined,
        sectionKey: anchorSection,
        itemId: anchorItemId || undefined,
        body,
        resolved: false,
        createdAt: new Date().toISOString(),
      };
      await postReviewComment(comment);
      setCommentBody('');
    } catch (err: unknown) {
      setCommentsError(err instanceof Error ? err.message : 'Unable to post review comment.');
    } finally {
      setPostingComment(false);
    }
  }

  async function handleToggleResolve(comment: ReviewComment) {
    if (!user || !shareData || user.uid !== shareData.ownerId) return;
    setResolvingId(comment.commentId);
    try {
      await toggleResolveComment(comment.commentId, !comment.resolved);
    } catch (err: unknown) {
      setCommentsError(err instanceof Error ? err.message : 'Failed to update comment status.');
    } finally {
      setResolvingId(null);
    }
  }

  function handleDownloadPdf() {
    if (!shareData) return;
    if (compileResult?.pdfBytes && compileResult.pdfBytes.byteLength > 0) {
      const blob = new Blob([new Uint8Array(compileResult.pdfBytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const slug = (shareData.label || 'resume-share').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.download = `${slug}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return;
    }
    if (typeof window !== 'undefined') {
      window.print();
    }
  }

  // ==================== 1. AUTH LOADING ====================
  if (authLoading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200 rounded-xl px-8 py-7 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#3730A3] animate-spin" />
          <span className="text-sm text-stone-700">Checking your sign-in session…</span>
        </div>
      </div>
    );
  }

  // ==================== 2. MANDATORY GOOGLE SIGN-IN GATE (Q10) ====================
  if (!user) {
    const standaloneUrl = typeof window !== 'undefined' ? window.location.href : `/s/${shareId}`;
    return (
      <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
        <header className="h-14 bg-white border-b border-stone-200 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-md bg-stone-900 text-stone-50 font-editorial text-sm font-semibold inline-flex items-center justify-center">
              V
            </span>
            <span className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
              VibeFolio
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Open Studio
          </button>
        </header>

        <main id="main-content" className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-[440px] bg-white border border-stone-200 rounded-xl p-7 space-y-5">
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-800">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="font-editorial text-2xl font-semibold text-stone-900 tracking-[-0.02em]">
                Protected Resume Share
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                Sign in with your Google account to verify access permissions, read the redacted document, and leave review comments.
              </p>
            </div>

            {signInError && (
              <div
                role="alert"
                className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-900 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                <span>{signInError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignInClick()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-50 transition"
              >
                {signingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                {signingIn ? 'Opening Google Sign-In…' : 'Sign in with Google'}
              </button>

              {(embedded || Boolean(signInError)) && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-stone-300 bg-white text-stone-800 hover:bg-stone-50 transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open in Browser to Sign In
                </a>
              )}
            </div>

            <p className="text-xs text-stone-500 text-center">
              No resume details are loaded until your account is verified.
            </p>
          </div>
        </main>
      </div>
    );
  }

  // ==================== 3. LOADING OR REJECTED SHARE ====================
  if (loadingShare) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200 rounded-xl px-8 py-7 flex items-center gap-3">
          <Loader2 className="w-5 h-5 text-[#3730A3] animate-spin" />
          <span className="text-sm text-stone-700">Verifying permissions &amp; preparing document…</span>
        </div>
      </div>
    );
  }

  if (shareError || !shareData) {
    const info = classifyShareError(shareError || '');
    return (
      <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
        <header className="h-14 bg-white border-b border-stone-200 px-4 sm:px-6 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-md bg-stone-900 text-stone-50 font-editorial text-sm font-semibold inline-flex items-center justify-center">
              V
            </span>
            <span className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
              VibeFolio
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Open Studio
          </button>
        </header>

        <main id="main-content" className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-[440px] bg-white border border-stone-200 rounded-xl p-7 space-y-4">
            <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-editorial text-xl font-semibold text-stone-900">{info.title}</h1>
              <p className="text-sm text-stone-600 leading-relaxed">{info.detail}</p>
            </div>
            <div className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-md px-3 py-2">
              Signed in as <span className="font-medium text-stone-900">{user.email || user.displayName}</span>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-800 hover:bg-stone-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
              <button
                type="button"
                onClick={onBackToStudio}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Open Studio
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ==================== 4. DISTRACTION-FREE READING ROOM ====================
  const isOwner = user.uid === shareData.ownerId;
  const openCommentsCount = comments.filter((c) => !c.resolved).length;
  const activeTemplate = findTemplateById(shareData.templateId);
  const { redactionSummary } = shareData;

  return (
    <div className="min-h-screen bg-[#F2F1EE] text-stone-900 flex flex-col">
      {/* Minimal Sticky 56px Top Bar */}
      <header className="h-14 bg-white/95 backdrop-blur border-b border-stone-200 px-3 sm:px-5 flex items-center justify-between gap-2 sticky top-0 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToStudio}
            title="Return to VibeFolio Studio"
            className="w-7 h-7 rounded-md bg-stone-900 text-stone-50 font-editorial text-sm font-semibold inline-flex items-center justify-center shrink-0 hover:bg-stone-800 transition"
          >
            V
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-editorial text-base font-semibold text-stone-900 truncate">
                {shareData.label}
              </h1>
              {shareData.blindReview && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
                  <EyeOff className="w-3 h-3" />
                  Blind Review
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 truncate hidden sm:block">
              {shareData.blindReview ? '[Candidate]' : shareData.ownerDisplayName} · Expires{' '}
              {new Date(shareData.expiresAt).toLocaleDateString()}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Privacy Applied Popover */}
          <div ref={privacyRef} className="relative">
            <button
              type="button"
              aria-expanded={privacyPopoverOpen}
              onClick={() => {
                setPrivacyPopoverOpen((v) => !v);
                setOverflowMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 transition"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
              <span className="hidden md:inline">Privacy Applied</span>
            </button>

            {privacyPopoverOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl bg-white border border-stone-200 shadow-xl p-4 space-y-3 z-40 text-xs">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                  <span className="font-semibold text-stone-900">Server-Protected Share</span>
                </div>
                <p className="text-stone-600 leading-relaxed">
                  Hidden fields and restricted entries were removed before sending this document.
                </p>
                <div className="divide-y divide-stone-100 border-t border-stone-200 pt-2 space-y-1.5">
                  <div className="flex justify-between pt-1">
                    <span className="text-stone-600">Hidden sections</span>
                    <strong className="text-stone-900 tabular-nums">
                      {redactionSummary.hiddenSections.length}
                    </strong>
                  </div>
                  <div className="flex justify-between pt-1.5">
                    <span className="text-stone-600">Hidden entries</span>
                    <strong className="text-stone-900 tabular-nums">
                      {redactionSummary.hiddenItemCount}
                    </strong>
                  </div>
                  {shareData.blindReview && (
                    <div className="flex justify-between pt-1.5">
                      <span className="text-stone-600">Anonymization</span>
                      <strong className="text-amber-800">Blind Review</strong>
                    </div>
                  )}
                  {shareData.maskOrganizations && (
                    <div className="flex justify-between pt-1.5">
                      <span className="text-stone-600">Organizations</span>
                      <strong className="text-stone-900">Masked</strong>
                    </div>
                  )}
                  {redactionSummary.redactedFields.length > 0 && (
                    <div className="pt-2">
                      <span className="text-stone-600 block mb-1">Redacted fields:</span>
                      <p className="font-code text-[11px] text-stone-800">
                        {redactionSummary.redactedFields.join(', ')}
                      </p>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-stone-500 pt-1 border-t border-stone-100">
                  Viewing as {user.displayName || user.email}
                  {isOwner ? ' (Owner)' : ''}
                </p>
              </div>
            )}
          </div>

          {/* Always-Available Download PDF */}
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50 transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Download PDF</span>
          </button>

          {/* Collapsible Comments Rail Toggle */}
          <button
            type="button"
            aria-expanded={commentsOpen}
            aria-controls="share-comments-rail"
            onClick={() => setCommentsOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium rounded-md border transition ${
              commentsOpen
                ? 'bg-indigo-50 text-[#3730A3] border-indigo-200'
                : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-50'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Comments</span>
            <span className="font-code text-[11px] tabular-nums">({comments.length})</span>
          </button>

          {/* Overflow Menu (Structured Outline, Source, Open Studio) */}
          <div ref={overflowRef} className="relative">
            <button
              type="button"
              aria-label="Document view options"
              aria-expanded={overflowMenuOpen}
              onClick={() => {
                setOverflowMenuOpen((v) => !v);
                setPrivacyPopoverOpen(false);
              }}
              className="p-1.5 rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 transition"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {overflowMenuOpen && (
              <div className="absolute right-0 mt-2 w-52 rounded-xl bg-white border border-stone-200 shadow-xl py-1.5 z-40 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewTab('document');
                    setOverflowMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-stone-50 ${
                    previewTab === 'document' ? 'font-semibold text-[#3730A3]' : 'text-stone-700'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Document Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewTab('outline');
                    setOverflowMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-stone-50 ${
                    previewTab === 'outline' ? 'font-semibold text-[#3730A3]' : 'text-stone-700'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  Structured Outline
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewTab('source');
                    setOverflowMenuOpen(false);
                  }}
                  className={`w-full px-3.5 py-2 text-left flex items-center gap-2 hover:bg-stone-50 ${
                    previewTab === 'source' ? 'font-semibold text-[#3730A3]' : 'text-stone-700'
                  }`}
                >
                  <Code2 className="w-3.5 h-3.5" />
                  View Source ({activeTemplate.engine === 'typst' ? '.typ' : '.tex'})
                </button>
                <div className="my-1 border-t border-stone-100" />
                <button
                  type="button"
                  onClick={() => {
                    setOverflowMenuOpen(false);
                    onBackToStudio();
                  }}
                  className="w-full px-3.5 py-2 text-left flex items-center gap-2 text-stone-700 hover:bg-stone-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Open VibeFolio Studio
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Reader + Collapsible Right Comments Rail */}
      <div className="flex-1 flex min-h-0 relative">
        <main id="main-content" className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-6">
          {/* Explicit Back to Document bar whenever viewing Structured Outline or Source */}
          {previewTab !== 'document' && (
            <div className="max-w-3xl mx-auto mb-4 flex items-center justify-between gap-2 bg-white border border-stone-200 rounded-lg px-4 py-2.5">
              <button
                type="button"
                onClick={() => setPreviewTab('document')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3730A3] hover:text-[#312E81]"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Document
              </button>
              <span className="text-xs text-stone-500">
                {previewTab === 'outline' ? 'Structured Outline' : `${activeTemplate.engine.toUpperCase()} Source`}
              </span>
            </div>
          )}

          {previewTab === 'document' && (
            <div className="space-y-4">
              {/* Calm Zoom & Status Controls */}
              <div className="max-w-[820px] mx-auto flex items-center justify-between gap-2 text-xs text-stone-600">
                <div>
                  {compiling && (
                    <span className="inline-flex items-center gap-1.5 text-stone-700">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#3730A3]" />
                      Preparing document…
                    </span>
                  )}
                </div>

                <div className="inline-flex items-center gap-1 bg-white border border-stone-200 rounded-md px-1.5 py-0.5">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                    className="p-1 text-stone-600 hover:text-stone-900"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-code text-xs w-11 text-center text-stone-700 tabular-nums">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
                    className="p-1 text-stone-600 hover:text-stone-900"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {compileResult && !compileResult.ok && (
                <div
                  role="alert"
                  className="max-w-[820px] mx-auto bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-900 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Unable to render PDF preview</p>
                    <p className="mt-0.5">{compileResult.error}</p>
                  </div>
                </div>
              )}

              {pdfPageDataUrls.length > 0 ? (
                <div className="space-y-5 flex flex-col items-center">
                  {pdfPageDataUrls.map((url, idx) => (
                    <div
                      key={idx}
                      className="bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded overflow-hidden"
                      style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: '820px' }}
                    >
                      <img
                        src={url}
                        alt={`Shared resume page ${idx + 1}`}
                        className="w-full h-auto block"
                      />
                    </div>
                  ))}
                </div>
              ) : compileResult?.svgPages && compileResult.svgPages.length > 0 ? (
                <div className="space-y-5 flex flex-col items-center">
                  {compileResult.svgPages.map((svg, idx) => (
                    <div
                      key={idx}
                      className="bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded p-3 overflow-x-auto"
                      style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: '820px' }}
                      dangerouslySetInnerHTML={{ __html: svg }}
                    />
                  ))}
                </div>
              ) : !compiling ? (
                <div className="max-w-lg mx-auto bg-white border border-stone-200 rounded-lg p-8 text-center space-y-3">
                  <p className="text-xs text-stone-600">
                    Document preview is unavailable in this browser. You can still read the full structured outline.
                  </p>
                  <button
                    type="button"
                    onClick={() => setPreviewTab('outline')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50"
                  >
                    Open Structured Outline
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {previewTab === 'outline' && (
            <FullOutlineView
              profile={shareData.profile}
              locale={shareData.locale}
              visibleSections={visibleSections}
            />
          )}

          {previewTab === 'source' && (
            <div className="max-w-3xl mx-auto bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 bg-stone-100 border-b border-stone-200 text-xs font-code text-stone-700">
                Generated {activeTemplate.engine.toUpperCase()} Source
              </div>
              <pre className="p-4 font-code text-xs leading-relaxed text-stone-800 overflow-x-auto max-h-[75vh]">
                {compileResult?.sourceCode || '// Source unavailable'}
              </pre>
            </div>
          )}
        </main>

        {/* Collapsible Right-Hand Comments Rail (340px on desktop, overlay sheet on mobile) */}
        {commentsOpen && (
          <>
            <div
              className="fixed inset-0 top-14 bg-stone-900/30 z-30 lg:hidden"
              onClick={() => setCommentsOpen(false)}
              aria-hidden="true"
            />
            <aside
              id="share-comments-rail"
              aria-label="Review comments"
              className="fixed right-0 top-14 bottom-0 z-40 w-full max-w-[360px] lg:static lg:w-[340px] lg:shrink-0 bg-white border-l border-stone-200 flex flex-col"
            >
              <div className="px-4 py-3.5 border-b border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <h2 className="font-editorial text-base font-semibold text-stone-900">
                      Comments
                    </h2>
                    <span className="font-code text-[11px] px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700 tabular-nums">
                      {openCommentsCount} open
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCommentsOpen(false)}
                    aria-label="Close comments rail"
                    className="p-1 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
                    {(['all', 'open', 'resolved'] as CommentFilter[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCommentFilter(f)}
                        className={`px-2 py-0.5 rounded capitalize font-medium ${
                          commentFilter === f
                            ? 'bg-white text-stone-900 shadow-xs'
                            : 'text-stone-600 hover:text-stone-900'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex items-center gap-1 text-xs">
                    <Filter className="w-3 h-3 text-stone-500" />
                    <select
                      aria-label="Filter comments by section"
                      value={sectionFilter}
                      onChange={(e) => setSectionFilter(e.target.value as 'all' | SectionKey)}
                      className="bg-stone-50 border border-stone-200 rounded-md px-2 py-0.5 text-stone-700 text-xs"
                    >
                      <option value="all">All sections</option>
                      {visibleSections.map((sec) => (
                        <option key={sec} value={sec}>
                          {getSectionHeading(shareData.locale, sec)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Comment Thread List */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-stone-50/70">
                {commentsError && (
                  <div
                    role="alert"
                    className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900"
                  >
                    {commentsError}
                  </div>
                )}

                {filteredComments.length === 0 ? (
                  <div className="bg-white border border-stone-200 rounded-lg p-6 text-center space-y-1">
                    <p className="text-xs font-medium text-stone-800">No review comments yet.</p>
                    <p className="text-xs text-stone-500">
                      Anchor feedback to any visible section or entry below.
                    </p>
                  </div>
                ) : (
                  filteredComments.map((comment) => {
                    const anchoredItemLabel = comment.itemId
                      ? itemLabelLookup.get(comment.itemId)
                      : undefined;
                    return (
                      <div
                        key={comment.commentId}
                        className={`bg-white border rounded-lg p-3.5 space-y-2 ${
                          comment.resolved ? 'border-stone-200 opacity-75' : 'border-stone-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {comment.authorPhotoURL ? (
                              <img
                                src={comment.authorPhotoURL}
                                alt={comment.authorName}
                                className="w-6 h-6 rounded-full border border-stone-200 shrink-0"
                              />
                            ) : (
                              <div className="w-6 h-6 rounded-full bg-stone-200 text-stone-700 text-[10px] font-semibold flex items-center justify-center shrink-0">
                                {comment.authorName.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold text-stone-900 truncate">
                                {comment.authorName}
                              </p>
                              <p className="text-[11px] text-stone-500 inline-flex items-center gap-1">
                                <Clock className="w-2.5 h-2.5" />
                                {formatTimestamp(comment.createdAt)}
                              </p>
                            </div>
                          </div>

                          {comment.resolved && (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                              <CheckCircle2 className="w-3 h-3" />
                              Resolved
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-code text-[11px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                            § {getSectionHeading(shareData.locale, comment.sectionKey)}
                          </span>
                          {anchoredItemLabel && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-600 truncate max-w-[200px]">
                              {anchoredItemLabel}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-stone-800 leading-relaxed whitespace-pre-wrap">
                          {comment.body}
                        </p>

                        {isOwner && (
                          <div className="pt-2 border-t border-stone-100 flex justify-end">
                            <button
                              type="button"
                              disabled={resolvingId === comment.commentId}
                              onClick={() => void handleToggleResolve(comment)}
                              className="text-xs font-medium text-stone-600 hover:text-stone-900 underline disabled:opacity-40"
                            >
                              {comment.resolved ? 'Reopen thread' : 'Mark resolved'}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Comment Composer */}
              <form
                onSubmit={handlePostComment}
                className="p-4 border-t border-stone-200 bg-white space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                      Section
                    </span>
                    <select
                      value={anchorSection}
                      onChange={(e) => {
                        setAnchorSection(e.target.value as SectionKey);
                        setAnchorItemId('');
                      }}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-md px-2 py-1.5 text-stone-800"
                    >
                      {visibleSections.map((sec) => (
                        <option key={sec} value={sec}>
                          {getSectionHeading(shareData.locale, sec)}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                      Entry (Optional)
                    </span>
                    <select
                      value={anchorItemId}
                      onChange={(e) => setAnchorItemId(e.target.value)}
                      disabled={anchorItemOptions.length === 0}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-md px-2 py-1.5 text-stone-800 disabled:opacity-40"
                    >
                      <option value="">Whole section</option>
                      {anchorItemOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <textarea
                  rows={3}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a constructive review note…"
                  className="w-full text-xs p-2.5 rounded-md border border-stone-200 bg-stone-50 text-stone-900 placeholder:text-stone-400 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none resize-none"
                />

                <div className="flex items-center justify-end">
                  <button
                    type="submit"
                    disabled={postingComment || !commentBody.trim()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40 transition"
                  >
                    <Send className="w-3 h-3" />
                    {postingComment ? 'Posting…' : 'Post'}
                  </button>
                </div>
              </form>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

export default ShareViewerPage;
