import React, { useEffect, useMemo, useState } from 'react';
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
  RefreshCw,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  DEFAULT_SECTION_ORDER,
  type CareerProfile,
  type CompileResult,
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
  if (lower.includes('403') || lower.includes('denied') || lower.includes('circle') || lower.includes('audience') || lower.includes('forbidden')) {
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
      detail: 'This share URL does not exist or may have been deleted.',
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
      .catch((err) => {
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
      .catch((err) => {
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

  // Subscribe to live review comments ONLY after shareData succeeds (viewer grant registered)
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
    } catch (err) {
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
    } catch (err) {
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
    } catch (err) {
      setCommentsError(err instanceof Error ? err.message : 'Failed to update comment status.');
    } finally {
      setResolvingId(null);
    }
  }

  function handleDownloadPdf() {
    if (!compileResult?.pdfBytes || !shareData) return;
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
  }

  // ==================== 1. AUTH LOADING ====================
  if (authLoading) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-6">
        <div className="bg-white border border-stone-200 rounded-xl px-8 py-7 flex items-center gap-3 shadow-xs">
          <Loader2 className="w-5 h-5 text-stone-700 animate-spin" />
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
        <header className="bg-white border-b border-stone-200 px-6 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
              VibeFolio
            </span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-600">
              Protected Share Review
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

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-stone-200 rounded-xl p-7 shadow-xs space-y-5">
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-800">
                <Lock className="w-5 h-5" />
              </div>
              <h1 className="font-editorial text-2xl font-semibold text-stone-900 tracking-tight">
                Sign in with Google to View This Resume
              </h1>
              <p className="text-sm text-stone-600 leading-relaxed">
                This shared resume is protected by <strong className="text-stone-800">Server-Enforced Privacy</strong>.
                Sign in with your Google account to verify audience access, view the redacted document, and leave live review comments.
              </p>
            </div>

            <div className="rounded-lg bg-stone-50 border border-stone-200 px-3.5 py-2.5 text-xs text-stone-600 flex items-center justify-between">
              <span>Share Reference</span>
              <code className="font-code text-stone-800">{shareId}</code>
            </div>

            {signInError && (
              <div
                role="alert"
                className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{signInError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleSignInClick()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-50 transition"
              >
                {signingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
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

            <p className="text-[11px] text-stone-500 text-center">
              No resume data is fetched until your identity is verified.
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
        <div className="bg-white border border-stone-200 rounded-xl px-8 py-7 flex items-center gap-3 shadow-xs">
          <Loader2 className="w-5 h-5 text-stone-700 animate-spin" />
          <div className="text-sm text-stone-700">
            Verifying permissions &amp; applying server-enforced redaction…
          </div>
        </div>
      </div>
    );
  }

  if (shareError || !shareData) {
    const info = classifyShareError(shareError || '');
    return (
      <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
        <header className="bg-white border-b border-stone-200 px-6 py-3.5 flex items-center justify-between">
          <span className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
            VibeFolio
          </span>
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Studio
          </button>
        </header>

        <main className="flex-1 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-stone-200 rounded-xl p-7 shadow-xs space-y-4">
            <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-700">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h1 className="font-editorial text-xl font-semibold text-stone-900">{info.title}</h1>
              <p className="text-sm text-stone-600 leading-relaxed">{info.detail}</p>
            </div>
            <div className="text-xs text-stone-500 bg-stone-50 border border-stone-200 rounded-md px-3 py-2">
              Signed in as <span className="font-medium text-stone-800">{user.email || user.displayName}</span>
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Studio
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // ==================== 4. AUTHORIZED REDACTED SHARE VIEWER + LIVE COMMENTS ====================
  const isOwner = user.uid === shareData.ownerId;
  const openCommentsCount = comments.filter((c) => !c.resolved).length;
  const activeTemplate = findTemplateById(shareData.templateId);
  const { redactionSummary } = shareData;

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white border-b border-stone-200 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToStudio}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Studio
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="font-editorial text-base sm:text-lg font-semibold text-stone-900 truncate">
                {shareData.label}
              </h1>
              {shareData.blindReview && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-stone-900 text-white shrink-0">
                  <EyeOff className="w-3 h-3" />
                  Blind Review
                </span>
              )}
            </div>
            <p className="text-[11px] text-stone-500 truncate">
              {shareData.blindReview ? 'Anonymous Candidate' : shareData.ownerDisplayName} ·{' '}
              {activeTemplate.name} ({activeTemplate.engine.toUpperCase()}) · Expires{' '}
              {new Date(shareData.expiresAt).toLocaleDateString()}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setPreviewTab('document')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium ${
                previewTab === 'document' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('outline')}
              className={`px-2.5 py-1 rounded font-medium ${
                previewTab === 'outline' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600'
              }`}
            >
              Structured
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('source')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded font-medium ${
                previewTab === 'source' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Source
            </button>
          </div>

          {compileResult?.pdfBytes && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
          )}
        </div>
      </header>

      {/* Privacy & Redaction Summary Banner */}
      <div className="bg-stone-100/90 border-b border-stone-200 px-4 sm:px-6 py-2.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-semibold text-stone-900">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              Server-Enforced Privacy Active
            </span>
            {shareData.blindReview && (
              <span className="px-2 py-0.5 rounded bg-stone-900 text-white text-[11px] font-medium">
                Identity Anonymized
              </span>
            )}
            {shareData.maskOrganizations && (
              <span className="px-2 py-0.5 rounded bg-white border border-stone-300 text-stone-800 text-[11px] font-medium">
                Employers &amp; Schools Masked
              </span>
            )}
            <span className="text-stone-600">
              Hidden sections: <strong className="text-stone-900">{redactionSummary.hiddenSections.length}</strong>
            </span>
            <span className="text-stone-400">·</span>
            <span className="text-stone-600">
              Hidden entries: <strong className="text-stone-900">{redactionSummary.hiddenItemCount}</strong>
            </span>
            {redactionSummary.redactedFields.length > 0 && (
              <>
                <span className="text-stone-400">·</span>
                <span className="text-stone-600">
                  Redacted fields:{' '}
                  <span className="font-code text-[11px] text-stone-800">
                    {redactionSummary.redactedFields.join(', ')}
                  </span>
                </span>
              </>
            )}
          </div>
          <span className="text-[11px] text-stone-500">
            Viewing as {user.displayName || user.email}
            {isOwner ? ' (Owner)' : ''}
          </span>
        </div>
      </div>

      {/* Main Split Workspace: Document Preview + Live Review Comments Sidebar */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Left: Compiled Resume Preview */}
        <section className="lg:col-span-8 p-4 sm:p-6 overflow-y-auto border-b lg:border-b-0 lg:border-r border-stone-200">
          {previewTab === 'document' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <div className="flex items-center gap-2">
                  {compiling ? (
                    <span className="inline-flex items-center gap-1.5 text-stone-700">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Compiling redacted resume…
                    </span>
                  ) : compileResult?.ok ? (
                    <span>
                      Rendered via <code className="font-code text-stone-700">{compileResult.subEngine || compileResult.engine}</code>{' '}
                      in {compileResult.durationMs}ms
                    </span>
                  ) : null}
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
                  <span className="font-code text-[11px] w-10 text-center text-stone-700">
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
                  className="bg-rose-50 border border-rose-200 rounded-lg p-4 text-xs text-rose-900 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Compilation Warning</p>
                    <p className="mt-0.5">{compileResult.error}</p>
                  </div>
                </div>
              )}

              {pdfPageDataUrls.length > 0 ? (
                <div className="space-y-4 flex flex-col items-center">
                  {pdfPageDataUrls.map((url, idx) => (
                    <div
                      key={idx}
                      className="bg-white border border-stone-200 shadow-sm rounded overflow-hidden transition-transform origin-top"
                      style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: '860px' }}
                    >
                      <img
                        src={url}
                        alt={`Redacted resume page ${idx + 1}`}
                        className="w-full h-auto block"
                      />
                    </div>
                  ))}
                </div>
              ) : compileResult?.svgPages && compileResult.svgPages.length > 0 ? (
                <div className="space-y-4 flex flex-col items-center">
                  {compileResult.svgPages.map((svg, idx) => (
                    <div
                      key={idx}
                      className="bg-white border border-stone-200 shadow-sm rounded p-3 overflow-x-auto"
                      style={{ width: `${Math.round(zoom * 100)}%`, maxWidth: '860px' }}
                      dangerouslySetInnerHTML={{ __html: svg }}
                    />
                  ))}
                </div>
              ) : !compiling ? (
                <div className="bg-white border border-stone-200 rounded-lg p-6 text-center text-xs text-stone-500">
                  Switch to <strong>Structured</strong> or <strong>Source</strong> view to inspect the redacted resume.
                </div>
              ) : null}
            </div>
          )}

          {previewTab === 'outline' && (
            <div className="bg-white border border-stone-200 rounded-lg p-6 space-y-5 max-w-3xl mx-auto">
              <div className="border-b border-stone-200 pb-4 space-y-1">
                <h2 className="font-editorial text-2xl font-semibold text-stone-900">
                  {shareData.profile.basics.name}
                </h2>
                <p className="text-sm text-stone-600">{shareData.profile.basics.label}</p>
                <div className="flex flex-wrap gap-3 text-xs text-stone-500 pt-1">
                  {shareData.profile.basics.email && <span>{shareData.profile.basics.email}</span>}
                  {shareData.profile.basics.phone && <span>{shareData.profile.basics.phone}</span>}
                  {shareData.profile.basics.location?.city && (
                    <span>
                      {[shareData.profile.basics.location.city, shareData.profile.basics.location.region]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  )}
                </div>
                {shareData.profile.basics.summary && (
                  <p className="text-xs text-stone-700 leading-relaxed pt-2">
                    {shareData.profile.basics.summary}
                  </p>
                )}
              </div>

              {shareData.profile.work.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="font-editorial text-sm font-semibold uppercase tracking-wider text-stone-500">
                    {getSectionHeading(shareData.locale, 'work')}
                  </h3>
                  {shareData.profile.work.map((w) => (
                    <div key={w.id} className="space-y-1 border-l-2 border-stone-200 pl-3">
                      <div className="flex justify-between gap-2 text-xs">
                        <span className="font-semibold text-stone-900">
                          {w.position} — {w.company}
                        </span>
                        <span className="font-code text-stone-500 shrink-0">
                          {w.startDate} – {w.endDate || 'Present'}
                        </span>
                      </div>
                      {w.highlights.length > 0 && (
                        <ul className="list-disc pl-4 text-xs text-stone-700 space-y-0.5">
                          {w.highlights.map((h, i) => (
                            <li key={i}>{h}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {shareData.profile.education.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-editorial text-sm font-semibold uppercase tracking-wider text-stone-500">
                    {getSectionHeading(shareData.locale, 'education')}
                  </h3>
                  {shareData.profile.education.map((edu) => (
                    <div key={edu.id} className="flex justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-stone-900">{edu.institution}</span> —{' '}
                        <span className="text-stone-700">
                          {edu.studyType} {edu.area}
                        </span>
                        {edu.score && <span className="text-stone-500 ml-1.5">({edu.score})</span>}
                      </div>
                      <span className="font-code text-stone-500 shrink-0">
                        {edu.startDate} – {edu.endDate || ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {shareData.profile.publications.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-editorial text-sm font-semibold uppercase tracking-wider text-stone-500">
                    {getSectionHeading(shareData.locale, 'publications')}
                  </h3>
                  {shareData.profile.publications.map((pub) => (
                    <div key={pub.id} className="text-xs space-y-0.5">
                      <p className="font-medium text-stone-900">{pub.title}</p>
                      <p className="text-stone-500">
                        {pub.authors.join(', ')} · {pub.venue} ({pub.date})
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {shareData.profile.projects.length > 0 && (
                <div className="space-y-2">
                  <h3 className="font-editorial text-sm font-semibold uppercase tracking-wider text-stone-500">
                    {getSectionHeading(shareData.locale, 'projects')}
                  </h3>
                  {shareData.profile.projects.map((proj) => (
                    <div key={proj.id} className="text-xs space-y-0.5">
                      <p className="font-semibold text-stone-900">{proj.name}</p>
                      <p className="text-stone-600">{proj.description}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {previewTab === 'source' && (
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-stone-100 border-b border-stone-200 text-xs font-code text-stone-700">
                Compiled {activeTemplate.engine.toUpperCase()} Source (Redacted)
              </div>
              <pre className="p-4 font-code text-[11px] leading-relaxed text-stone-800 overflow-x-auto max-h-[70vh]">
                {compileResult?.sourceCode || '// Source unavailable'}
              </pre>
            </div>
          )}
        </section>

        {/* Right: Live Anchored Review Comments Sidebar */}
        <aside className="lg:col-span-4 bg-white flex flex-col min-h-[420px]">
          <div className="px-4 py-3 border-b border-stone-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-stone-700" />
                <h2 className="font-editorial text-base font-semibold text-stone-900">
                  Live Review Comments
                </h2>
              </div>
              <span className="font-code text-[11px] px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                {openCommentsCount} open
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded border border-stone-200 bg-stone-50 p-0.5 text-[11px]">
                {(['all', 'open', 'resolved'] as CommentFilter[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setCommentFilter(f)}
                    className={`px-2 py-0.5 rounded capitalize font-medium ${
                      commentFilter === f ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 text-[11px]">
                <Filter className="w-3 h-3 text-stone-400" />
                <select
                  aria-label="Filter comments by section"
                  value={sectionFilter}
                  onChange={(e) => setSectionFilter(e.target.value as 'all' | SectionKey)}
                  className="bg-stone-50 border border-stone-200 rounded px-1.5 py-0.5 text-stone-700"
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
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-stone-50/60">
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
                <p className="text-xs font-medium text-stone-700">No review comments yet.</p>
                <p className="text-[11px] text-stone-500">
                  Anchor feedback to any visible section or entry below.
                </p>
              </div>
            ) : (
              filteredComments.map((comment) => {
                const anchoredItemLabel = comment.itemId ? itemLabelLookup.get(comment.itemId) : undefined;
                return (
                  <div
                    key={comment.commentId}
                    className={`bg-white border rounded-lg p-3 space-y-2 ${
                      comment.resolved ? 'border-stone-200/70 opacity-75' : 'border-stone-200'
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
                          <p className="text-[10px] text-stone-400 inline-flex items-center gap-1">
                            <Clock className="w-2.5 h-2.5" />
                            {formatTimestamp(comment.createdAt)}
                          </p>
                        </div>
                      </div>

                      {comment.resolved && (
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 shrink-0">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          Resolved
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-code text-[10px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                        § {getSectionHeading(shareData.locale, comment.sectionKey)}
                      </span>
                      {anchoredItemLabel && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-50 border border-stone-200 text-stone-600 truncate max-w-[200px]">
                          {anchoredItemLabel}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-stone-800 leading-relaxed whitespace-pre-wrap">
                      {comment.body}
                    </p>

                    {isOwner && (
                      <div className="pt-1 border-t border-stone-100 flex justify-end">
                        <button
                          type="button"
                          disabled={resolvingId === comment.commentId}
                          onClick={() => void handleToggleResolve(comment)}
                          className="text-[11px] font-medium text-stone-600 hover:text-stone-900 underline disabled:opacity-40"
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
          <form onSubmit={handlePostComment} className="p-4 border-t border-stone-200 bg-white space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="block space-y-0.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-stone-500">
                  Anchor Section
                </span>
                <select
                  value={anchorSection}
                  onChange={(e) => {
                    setAnchorSection(e.target.value as SectionKey);
                    setAnchorItemId('');
                  }}
                  className="w-full text-xs bg-stone-50 border border-stone-200 rounded px-2 py-1.5 text-stone-800"
                >
                  {visibleSections.map((sec) => (
                    <option key={sec} value={sec}>
                      {getSectionHeading(shareData.locale, sec)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-0.5">
                <span className="text-[10px] font-medium uppercase tracking-wider text-stone-500">
                  Specific Entry (Optional)
                </span>
                <select
                  value={anchorItemId}
                  onChange={(e) => setAnchorItemId(e.target.value)}
                  disabled={anchorItemOptions.length === 0}
                  className="w-full text-xs bg-stone-50 border border-stone-200 rounded px-2 py-1.5 text-stone-800 disabled:opacity-40"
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
              placeholder="Write a constructive review note anchored to this section…"
              className="w-full text-xs p-2.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400 resize-none"
            />

            <div className="flex items-center justify-between">
              <span className="text-[10px] text-stone-400 inline-flex items-center gap-1">
                <Shield className="w-3 h-3" />
                Synced live to reviewers
              </span>
              <button
                type="submit"
                disabled={postingComment || !commentBody.trim()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40 transition"
              >
                <Send className="w-3 h-3" />
                {postingComment ? 'Posting…' : 'Post Comment'}
              </button>
            </div>
          </form>
        </aside>
      </div>
    </div>
  );
}

export default ShareViewerPage;
