import React, { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  Loader2,
  Search,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  CompileResult,
  FollowEdge,
  PublicProfileCard,
  RedactedShareResponse,
} from '../../types/career';
import { fetchRedactedUserProfile } from '../../lib/firestoreService';
import { compileAnyTemplate, findTemplateById, renderPdfToCanvases } from '../../compilers/index';
import { getSectionHeading } from '../../lib/locales';

export { AtprotoBridgePanel } from './AtprotoBridgePanel';
export type { AtprotoBridgePanelProps } from './AtprotoBridgePanel';

export interface SocialAtprotoPanelProps {
  user: User | null;
  publicProfiles: PublicProfileCard[];
  myFollows: FollowEdge[];
  myFollowers: FollowEdge[];
  activeBranchLabel?: string;
  onFollow: (targetUid: string) => Promise<void>;
  onUnfollow: (targetUid: string) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onNavigate: (path: string) => void;
}

type PeopleFilter = 'all' | 'mutuals' | 'following' | 'followers';

export function SocialAtprotoPanel({
  user,
  publicProfiles,
  myFollows,
  myFollowers,
  activeBranchLabel,
  onFollow,
  onUnfollow,
  onUpdateMyProfile,
  onRequireSignIn,
  onNavigate,
}: SocialAtprotoPanelProps) {
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingFollowUid, setPendingFollowUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Edit My Public Card modal
  const myPublicCard = useMemo(
    () => (user ? publicProfiles.find((p) => p.uid === user.uid) : undefined),
    [user, publicProfiles]
  );
  const [editCardOpen, setEditCardOpen] = useState(false);
  const [cardHeadline, setCardHeadline] = useState('');
  const [cardBio, setCardBio] = useState('');
  const [cardHandle, setCardHandle] = useState('');
  const [cardAtprotoHandle, setCardAtprotoHandle] = useState('');
  const [savingCard, setSavingCard] = useState(false);

  // Inspect Permitted Profile slide-over drawer
  const [inspectTarget, setInspectTarget] = useState<PublicProfileCard | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<RedactedShareResponse | null>(null);
  const [inspectCompile, setInspectCompile] = useState<CompileResult | null>(null);
  const [inspectPdfUrls, setInspectPdfUrls] = useState<string[]>([]);

  // Esc key closes modal / drawer
  useEffect(() => {
    if (!editCardOpen && !inspectTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        if (editCardOpen) setEditCardOpen(false);
        else if (inspectTarget) setInspectTarget(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editCardOpen, inspectTarget]);

  const followingSet = useMemo(() => new Set(myFollows.map((e) => e.targetUid)), [myFollows]);
  const followerSet = useMemo(() => new Set(myFollowers.map((e) => e.followerUid)), [myFollowers]);
  const mutualCount = useMemo(() => {
    let count = 0;
    for (const uid of followingSet) {
      if (followerSet.has(uid)) count++;
    }
    return count;
  }, [followingSet, followerSet]);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return publicProfiles.filter((p) => {
      const isFollowing = followingSet.has(p.uid);
      const isFollower = followerSet.has(p.uid);
      const isMutual = isFollowing && isFollower;

      if (peopleFilter === 'mutuals' && !isMutual) return false;
      if (peopleFilter === 'following' && !isFollowing) return false;
      if (peopleFilter === 'followers' && !isFollower) return false;

      if (q) {
        const hay = [p.displayName, p.handle, p.headline, p.bio, p.atprotoHandle, p.atprotoDid]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [publicProfiles, followingSet, followerSet, peopleFilter, searchQuery]);

  async function openEditPublicCard() {
    setNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;
    setCardHeadline(myPublicCard?.headline || activeBranchLabel || '');
    setCardBio(myPublicCard?.bio || '');
    setCardHandle(myPublicCard?.handle || '');
    setCardAtprotoHandle(myPublicCard?.atprotoHandle || '');
    setEditCardOpen(true);
  }

  async function handleSavePublicCard(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setSavingCard(true);
    try {
      await onUpdateMyProfile({
        headline: cardHeadline.trim() || undefined,
        bio: cardBio.trim() || undefined,
        handle: cardHandle.trim().replace(/^@/, '') || undefined,
        atprotoHandle: cardAtprotoHandle.trim().replace(/^@/, '') || undefined,
      });
      setEditCardOpen(false);
      setNotice({ type: 'success', text: 'Updated your public community card.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update public card.',
      });
    } finally {
      setSavingCard(false);
    }
  }

  async function handleFollowToggle(targetUid: string, currentlyFollowing: boolean) {
    setNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;

    setPendingFollowUid(targetUid);
    try {
      if (currentlyFollowing) {
        await onUnfollow(targetUid);
      } else {
        await onFollow(targetUid);
      }
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update follow status.',
      });
    } finally {
      setPendingFollowUid(null);
    }
  }

  async function handleInspectProfile(profile: PublicProfileCard) {
    setNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;

    setInspectTarget(profile);
    setInspectLoading(true);
    setInspectError(null);
    setInspectData(null);
    setInspectCompile(null);
    setInspectPdfUrls([]);

    try {
      const data = await fetchRedactedUserProfile(profile.uid, profile.publicBranchId || 'main');
      setInspectData(data);

      const tpl = findTemplateById(data.templateId);
      const compiled = await compileAnyTemplate(tpl, data.profile, data.designTokens, data.locale);
      setInspectCompile(compiled);

      if (compiled.pdfBytes && compiled.pdfBytes.byteLength > 0) {
        try {
          const pages = await renderPdfToCanvases(compiled.pdfBytes, { scale: 1.25 });
          setInspectPdfUrls(pages.map((p) => p.dataUrl || '').filter(Boolean));
        } catch {
          setInspectPdfUrls([]);
        }
      }
    } catch (err: unknown) {
      setInspectError(
        err instanceof Error ? err.message : 'Unable to load permitted profile for this member.'
      );
    } finally {
      setInspectLoading(false);
    }
  }

  return (
    <div className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8 space-y-6 text-stone-900">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-editorial text-[1.75rem] leading-[2.125rem] font-semibold tracking-[-0.02em] text-stone-900">
            Community
          </h1>
          <p className="text-sm text-stone-600 tabular-nums">
            {myFollows.length} following · {myFollowers.length} followers · {mutualCount} mutual
            {mutualCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/settings/integrations')}
            className="text-xs font-medium text-stone-600 hover:text-stone-900 underline"
          >
            Sync Bluesky Mutuals →
          </button>

          <button
            type="button"
            onClick={() => void openEditPublicCard()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50 transition"
          >
            <Edit3 className="w-3.5 h-3.5" />
            Edit My Public Card
          </button>
        </div>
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
            aria-label="Dismiss notification"
            className="p-0.5 rounded hover:bg-black/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Relationship Filter Bar */}
      <div className="bg-white border border-stone-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search members by name, headline, or handle…"
            className="w-full pl-9 pr-3 py-1.5 text-[13px] bg-stone-50 border border-stone-200 rounded-md text-stone-900 placeholder:text-stone-400 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/30"
          />
        </div>

        <div
          role="tablist"
          aria-label="Filter community members"
          className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs"
        >
          {(
            [
              { id: 'all', label: `All Members (${publicProfiles.length})` },
              { id: 'mutuals', label: `Mutuals (${mutualCount})` },
              { id: 'following', label: `Following (${myFollows.length})` },
              { id: 'followers', label: `Followers (${myFollowers.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={peopleFilter === f.id}
              onClick={() => setPeopleFilter(f.id)}
              className={`px-2.5 py-1 rounded font-medium transition tabular-nums ${
                peopleFilter === f.id
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 3-Column Member Directory Grid */}
      {filteredProfiles.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-lg p-12 text-center space-y-2">
          <p className="text-sm font-medium text-stone-800">No members match this filter yet.</p>
          <p className="text-xs text-stone-500">
            Sign in with Google to appear in the directory and follow peers.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProfiles.map((profile) => {
            const isMe = Boolean(user && profile.uid === user.uid);
            const isFollowing = followingSet.has(profile.uid);
            const isFollower = followerSet.has(profile.uid);
            const isMutual = isFollowing && isFollower;

            return (
              <article
                key={profile.uid}
                className="bg-white border border-stone-200 hover:border-stone-300 rounded-lg p-4 flex flex-col justify-between gap-4 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {profile.photoURL ? (
                    <img
                      src={profile.photoURL}
                      alt={profile.displayName}
                      className="w-10 h-10 rounded-full border border-stone-200 shrink-0 object-cover"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-stone-100 border border-stone-200 text-stone-700 text-xs font-semibold flex items-center justify-center shrink-0">
                      {profile.displayName.slice(0, 2).toUpperCase()}
                    </div>
                  )}

                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="font-editorial text-base font-semibold text-stone-900 truncate">
                        {profile.displayName}
                      </h2>
                      {isMe && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                          You
                        </span>
                      )}
                      {isMutual && (
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <UserCheck className="w-3 h-3" />
                          Mutual
                        </span>
                      )}
                      {!isMutual && isFollowing && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-[#3730A3] border border-indigo-200">
                          Following
                        </span>
                      )}
                      {!isMutual && !isFollowing && isFollower && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                          Follows You
                        </span>
                      )}
                    </div>

                    {(profile.handle || profile.atprotoHandle) && (
                      <p className="font-code text-xs text-stone-500 truncate">
                        @{profile.handle || profile.atprotoHandle}
                      </p>
                    )}

                    {profile.headline && (
                      <p className="text-xs text-stone-700 line-clamp-2 leading-relaxed">
                        {profile.headline}
                      </p>
                    )}

                    {profile.bio && (
                      <p className="text-xs text-stone-500 line-clamp-2 leading-relaxed">
                        {profile.bio}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleInspectProfile(profile)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View Resume
                  </button>

                  {!isMe && (
                    <button
                      type="button"
                      disabled={pendingFollowUid === profile.uid}
                      onClick={() => void handleFollowToggle(profile.uid, isFollowing)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition disabled:opacity-40 ${
                        isFollowing
                          ? 'border-stone-200 bg-stone-50 text-stone-700 hover:bg-red-50 hover:text-red-700 hover:border-red-200'
                          : 'border-stone-300 bg-white text-stone-900 hover:bg-stone-50'
                      }`}
                    >
                      {isFollowing ? (
                        <>
                          <UserMinus className="w-3.5 h-3.5" />
                          Unfollow
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-3.5 h-3.5" />
                          Follow
                        </>
                      )}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* ================= EDIT MY PUBLIC CARD MODAL ================= */}
      {editCardOpen && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-public-card-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditCardOpen(false);
          }}
        >
          <div className="w-full max-w-[480px] bg-white rounded-xl border border-stone-200 shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between gap-2">
              <div>
                <h2
                  id="edit-public-card-title"
                  className="font-editorial text-lg font-semibold text-stone-900"
                >
                  Edit My Public Card
                </h2>
                <p className="text-xs text-stone-500">
                  Shown to signed-in peers browsing the Community directory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditCardOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSavePublicCard} className="p-5 space-y-4">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                  Headline
                </span>
                <input
                  type="text"
                  value={cardHeadline}
                  onChange={(e) => setCardHeadline(e.target.value)}
                  placeholder="Staff Systems Engineer · Distributed Compilers"
                  className="w-full text-[13px] px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                  Short Bio
                </span>
                <textarea
                  rows={3}
                  value={cardBio}
                  onChange={(e) => setCardBio(e.target.value)}
                  placeholder="Brief note about your work, research focus, or open roles…"
                  className="w-full text-[13px] px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                    VibeFolio Handle
                  </span>
                  <input
                    type="text"
                    value={cardHandle}
                    onChange={(e) => setCardHandle(e.target.value)}
                    placeholder="yourname"
                    className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                    Bluesky Handle
                  </span>
                  <input
                    type="text"
                    value={cardAtprotoHandle}
                    onChange={(e) => setCardAtprotoHandle(e.target.value)}
                    placeholder="alice.bsky.social"
                    className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                  />
                </label>
              </div>

              <div className="pt-3 border-t border-stone-200 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditCardOpen(false);
                    onNavigate('/settings/integrations');
                  }}
                  className="text-xs font-medium text-stone-600 hover:text-stone-900 underline"
                >
                  ATProto Settings →
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditCardOpen(false)}
                    className="px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingCard}
                    className="px-4 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40"
                  >
                    {savingCard ? 'Saving…' : 'Save Card'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= INSPECT PERMITTED PROFILE SLIDE-OVER DRAWER ================= */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[2px] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspect-profile-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectTarget(null);
          }}
        >
          <div className="w-full max-w-2xl bg-[#F2F1EE] h-full shadow-2xl border-l border-stone-200 flex flex-col">
            <div className="bg-white border-b border-stone-200 px-5 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2
                    id="inspect-profile-title"
                    className="font-editorial text-lg font-semibold text-stone-900 truncate"
                  >
                    {inspectTarget.displayName}
                  </h2>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 shrink-0">
                    <ShieldCheck className="w-3 h-3" />
                    Permitted View
                  </span>
                </div>
                <p className="text-xs text-stone-500">
                  Access tier:{' '}
                  {followingSet.has(inspectTarget.uid) && followerSet.has(inspectTarget.uid)
                    ? 'Mutual'
                    : followingSet.has(inspectTarget.uid)
                    ? 'Follower'
                    : 'Public'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectTarget(null)}
                aria-label="Close profile inspector"
                className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {inspectLoading ? (
                <div className="bg-white border border-stone-200 rounded-lg p-10 flex items-center justify-center gap-2.5 text-xs text-stone-600">
                  <Loader2 className="w-4 h-4 animate-spin text-[#3730A3]" />
                  <span>Loading permitted resume &amp; compiling preview…</span>
                </div>
              ) : inspectError ? (
                <div
                  role="alert"
                  className="bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-900 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Unable to View Profile</p>
                    <p className="mt-0.5">{inspectError}</p>
                  </div>
                </div>
              ) : inspectData ? (
                <>
                  {/* Concise Redaction Summary */}
                  <div className="bg-white border border-stone-200 rounded-lg px-4 py-3 text-xs text-stone-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>
                      Hidden sections:{' '}
                      <strong className="text-stone-900 tabular-nums">
                        {inspectData.redactionSummary.hiddenSections.length}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Hidden entries:{' '}
                      <strong className="text-stone-900 tabular-nums">
                        {inspectData.redactionSummary.hiddenItemCount}
                      </strong>
                    </span>
                    {inspectData.redactionSummary.redactedFields.length > 0 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Redacted fields:{' '}
                          <strong className="text-stone-900 tabular-nums">
                            {inspectData.redactionSummary.redactedFields.length}
                          </strong>
                        </span>
                      </>
                    )}
                  </div>

                  {/* Compiled Document Pages */}
                  {inspectPdfUrls.length > 0 ? (
                    <div className="space-y-4">
                      {inspectPdfUrls.map((url, idx) => (
                        <div
                          key={idx}
                          className="bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded overflow-hidden"
                        >
                          <img src={url} alt={`Profile page ${idx + 1}`} className="w-full h-auto block" />
                        </div>
                      ))}
                    </div>
                  ) : inspectCompile?.svgPages && inspectCompile.svgPages.length > 0 ? (
                    <div className="space-y-4">
                      {inspectCompile.svgPages.map((svg, idx) => (
                        <div
                          key={idx}
                          className="bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded p-3 overflow-x-auto"
                          dangerouslySetInnerHTML={{ __html: svg }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-white border border-stone-200 rounded-lg p-6 space-y-5">
                      <div>
                        <h3 className="font-editorial text-xl font-semibold text-stone-900">
                          {inspectData.profile.basics.name}
                        </h3>
                        <p className="text-sm text-stone-600">{inspectData.profile.basics.label}</p>
                        {inspectData.profile.basics.summary && (
                          <p className="text-xs text-stone-700 mt-2 leading-relaxed">
                            {inspectData.profile.basics.summary}
                          </p>
                        )}
                      </div>

                      {inspectData.profile.work.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                            {getSectionHeading(inspectData.locale, 'work')}
                          </h4>
                          {inspectData.profile.work.map((w) => (
                            <div key={w.id} className="text-xs">
                              <span className="font-semibold text-stone-900">{w.position}</span> — {w.company}{' '}
                              <span className="font-code text-stone-500">
                                ({w.startDate} – {w.endDate || 'Present'})
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {inspectData.profile.education.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                            {getSectionHeading(inspectData.locale, 'education')}
                          </h4>
                          {inspectData.profile.education.map((edu) => (
                            <div key={edu.id} className="text-xs">
                              <span className="font-semibold text-stone-900">{edu.institution}</span> —{' '}
                              {edu.studyType} {edu.area}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SocialAtprotoPanel;
