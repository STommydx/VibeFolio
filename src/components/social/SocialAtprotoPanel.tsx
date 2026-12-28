import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  AtSign,
  CheckCircle2,
  Eye,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  CompileResult,
  FollowEdge,
  PublicProfileCard,
  RedactedShareResponse,
  ResumeBranch,
  SharingCircle,
  TemplateDefinition,
} from '../../types/career';
import {
  fetchAtprotoClientMetadata,
  fetchBlueskyMutualsViaApi,
  fetchRedactedUserProfile,
  publishRecordToAtprotoPds,
} from '../../lib/firestoreService';
import { compileAnyTemplate, findTemplateById, renderPdfToCanvases } from '../../compilers/index';
import { getSectionHeading } from '../../lib/locales';

export interface SocialAtprotoPanelProps {
  user: User | null;
  publicProfiles: PublicProfileCard[];
  myFollows: FollowEdge[];
  myFollowers: FollowEdge[];
  circles: SharingCircle[];
  activeBranch: ResumeBranch;
  customTemplates: TemplateDefinition[];
  onFollow: (targetUid: string) => Promise<void>;
  onUnfollow: (targetUid: string) => Promise<void>;
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
}

type SocialTab = 'people' | 'atproto';
type PeopleFilter = 'all' | 'mutuals' | 'following' | 'followers';
type PdsLexicon = 'app.vibefolio.profile' | 'app.vibefolio.template';

export function SocialAtprotoPanel({
  user,
  publicProfiles,
  myFollows,
  myFollowers,
  circles,
  activeBranch,
  customTemplates,
  onFollow,
  onUnfollow,
  onSaveCircle,
  onUpdateMyProfile,
  onRequireSignIn,
}: SocialAtprotoPanelProps) {
  const [tab, setTab] = useState<SocialTab>('people');
  const [peopleFilter, setPeopleFilter] = useState<PeopleFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingFollowUid, setPendingFollowUid] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Permitted Profile Inspector Drawer
  const [inspectTarget, setInspectTarget] = useState<PublicProfileCard | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [inspectData, setInspectData] = useState<RedactedShareResponse | null>(null);
  const [inspectCompile, setInspectCompile] = useState<CompileResult | null>(null);
  const [inspectPdfUrls, setInspectPdfUrls] = useState<string[]>([]);

  // ATProto Client Metadata state
  const [clientMetadata, setClientMetadata] = useState<Record<string, unknown> | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [showRawMetadata, setShowRawMetadata] = useState(false);

  // Link Bluesky Handle / DID to Public Profile
  const myPublicCard = useMemo(
    () => (user ? publicProfiles.find((p) => p.uid === user.uid) : undefined),
    [user, publicProfiles]
  );
  const [linkHandle, setLinkHandle] = useState(myPublicCard?.atprotoHandle || '');
  const [linkDid, setLinkDid] = useState(myPublicCard?.atprotoDid || '');
  const [profileHeadline, setProfileHeadline] = useState(myPublicCard?.headline || activeBranch.data.basics.label || '');
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Import Bluesky Mutuals Circle
  const [bskyActorInput, setBskyActorInput] = useState(myPublicCard?.atprotoHandle || '');
  const [fetchingMutuals, setFetchingMutuals] = useState(false);
  const [mutualsResult, setMutualsResult] = useState<{
    actor: string;
    mutuals: Array<{ did: string; handle: string; displayName?: string }>;
    followCount: number;
    followerCount: number;
  } | null>(null);
  const [syncingCircle, setSyncingCircle] = useState(false);

  // Publish to PDS form
  const [lexiconType, setLexiconType] = useState<PdsLexicon>('app.vibefolio.profile');
  const [selectedCustomTemplateId, setSelectedCustomTemplateId] = useState<string>(
    customTemplates[0]?.id || ''
  );
  const [pdsUrl, setPdsUrl] = useState('https://bsky.social');
  const [pdsDid, setPdsDid] = useState(myPublicCard?.atprotoDid || '');
  const [pdsRkey, setPdsRkey] = useState('self');
  const [pdsAccessJwt, setPdsAccessJwt] = useState('');
  const [publishingPds, setPublishingPds] = useState(false);
  const [pdsReceipt, setPdsReceipt] = useState<{ uri: string; cid: string } | null>(null);

  const metadataLoadedRef = useRef(false);

  useEffect(() => {
    if (!myPublicCard) return;
    if (myPublicCard.atprotoHandle) {
      const handle = myPublicCard.atprotoHandle;
      setLinkHandle((prev) => prev || handle);
      setBskyActorInput((prev) => prev || handle);
    }
    if (myPublicCard.atprotoDid) {
      const did = myPublicCard.atprotoDid;
      setLinkDid((prev) => prev || did);
      setPdsDid((prev) => prev || did);
    }
  }, [myPublicCard]);

  useEffect(() => {
    if (lexiconType === 'app.vibefolio.profile') {
      setPdsRkey('self');
    } else if (selectedCustomTemplateId) {
      setPdsRkey(selectedCustomTemplateId.replace(/[^a-zA-Z0-9._:-]/g, '-').slice(0, 64) || 'custom-template');
    } else if (customTemplates[0]) {
      setSelectedCustomTemplateId(customTemplates[0].id);
      setPdsRkey(customTemplates[0].id.replace(/[^a-zA-Z0-9._:-]/g, '-').slice(0, 64));
    }
  }, [lexiconType, selectedCustomTemplateId, customTemplates]);

  const loadClientMetadata = useCallback(async () => {
    metadataLoadedRef.current = true;
    setMetadataLoading(true);
    setMetadataError(null);
    try {
      const meta = await fetchAtprotoClientMetadata();
      setClientMetadata(meta);
    } catch (err) {
      setMetadataError(err instanceof Error ? err.message : 'Unable to load /client-metadata.json.');
    } finally {
      setMetadataLoading(false);
    }
  }, []);

  // Load /client-metadata.json when ATProto tab is opened
  useEffect(() => {
    if (tab !== 'atproto' || metadataLoadedRef.current) return;
    void loadClientMetadata();
  }, [tab, loadClientMetadata]);

  // Follow sets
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
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update follow relationship.',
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

      const tpl = findTemplateById(data.templateId, customTemplates);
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
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Unable to fetch server-redacted profile for this member.'
      );
    } finally {
      setInspectLoading(false);
    }
  }

  async function handleSaveBlueskyIdentity(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;

    setSavingIdentity(true);
    try {
      await onUpdateMyProfile({
        atprotoHandle: linkHandle.trim().replace(/^@/, '') || undefined,
        atprotoDid: linkDid.trim() || undefined,
        headline: profileHeadline.trim() || undefined,
      });
      setNotice({ type: 'success', text: 'Linked ATProto / Bluesky identity to your public profile.' });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update public profile identity.',
      });
    } finally {
      setSavingIdentity(false);
    }
  }

  async function handleFetchBlueskyMutuals(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    const actor = bskyActorInput.trim().replace(/^@/, '');
    if (!actor) {
      setNotice({ type: 'error', text: 'Enter a Bluesky handle (e.g., alice.bsky.social) or DID.' });
      return;
    }

    const ok = await onRequireSignIn();
    if (!ok) return;

    setFetchingMutuals(true);
    setMutualsResult(null);
    try {
      const res = await fetchBlueskyMutualsViaApi(actor);
      setMutualsResult(res);
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch Bluesky mutuals via direct XRPC.',
      });
    } finally {
      setFetchingMutuals(false);
    }
  }

  async function handleSyncBlueskyMutualsCircle() {
    if (!mutualsResult) return;
    setNotice(null);
    const ok = await onRequireSignIn();
    if (!ok) return;

    setSyncingCircle(true);
    try {
      const existing = circles.find(
        (c) => c.source === 'bluesky-mutuals' || c.name.toLowerCase() === 'bluesky mutuals'
      );
      const circle: SharingCircle = {
        circleId: existing?.circleId || `circle_bsky_mutuals_${Date.now().toString(36)}`,
        ownerId: user?.uid || activeBranch.ownerId,
        name: 'Bluesky Mutuals',
        source: 'bluesky-mutuals',
        memberUids: existing?.memberUids || [],
        memberEmails: existing?.memberEmails || [],
        memberAtprotoDids: Array.from(new Set(mutualsResult.mutuals.map((m) => m.did))),
        updatedAt: new Date().toISOString(),
      };
      await onSaveCircle(circle);
      setNotice({
        type: 'success',
        text: `Synced "${circle.name}" circle with ${circle.memberAtprotoDids.length} mutual DID(s).`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save Bluesky Mutuals circle.',
      });
    } finally {
      setSyncingCircle(false);
    }
  }

  // Build Lexicon record payload for live inspection & PDS publishing
  const pdsRecordPayload = useMemo<Record<string, unknown>>(() => {
    const now = new Date().toISOString();
    if (lexiconType === 'app.vibefolio.profile') {
      const safeWork = (activeBranch.data.work || []).map(({ compensation: _omit, ...rest }) => rest);
      return {
        $type: 'app.vibefolio.profile',
        branchName: activeBranch.name,
        locale: activeBranch.locale,
        templateId: activeBranch.templateId,
        basics: {
          name: activeBranch.data.basics.name,
          nativeName: activeBranch.data.basics.nativeName,
          label: activeBranch.data.basics.label,
          summary: activeBranch.data.basics.summary,
          url: activeBranch.data.basics.url,
          location: {
            city: activeBranch.data.basics.location?.city,
            region: activeBranch.data.basics.location?.region,
            countryCode: activeBranch.data.basics.location?.countryCode,
          },
        },
        work: safeWork.slice(0, 12),
        education: (activeBranch.data.education || []).map(({ score: _omit, ...rest }) => rest).slice(0, 8),
        publications: (activeBranch.data.publications || []).slice(0, 15),
        skills: (activeBranch.data.skills || []).slice(0, 12),
        updatedAt: now,
      };
    }

    const tpl = customTemplates.find((t) => t.id === selectedCustomTemplateId) || customTemplates[0];
    return {
      $type: 'app.vibefolio.template',
      templateId: tpl?.id || 'custom-template',
      name: tpl?.name || 'Untitled Custom Template',
      engine: tpl?.engine || 'typst',
      archetype: tpl?.archetype || 'classic-single',
      description: tpl?.description || '',
      defaultTokens: tpl?.defaultTokens || {},
      sourceCode: tpl?.customSource || '',
      updatedAt: now,
    };
  }, [lexiconType, activeBranch, customTemplates, selectedCustomTemplateId]);

  async function handlePublishToPds(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setPdsReceipt(null);

    if (!pdsUrl.trim() || !pdsDid.trim() || !pdsAccessJwt.trim()) {
      setNotice({
        type: 'error',
        text: 'Provide your PDS URL, DID (did:plc:...), and a short-lived PDS access JWT to publish directly.',
      });
      return;
    }

    if (lexiconType === 'app.vibefolio.template' && customTemplates.length === 0) {
      setNotice({
        type: 'error',
        text: 'Create and save a custom template in Template Studio before publishing an app.vibefolio.template record.',
      });
      return;
    }

    setPublishingPds(true);
    try {
      const { $type: _ignored, ...recordBody } = pdsRecordPayload;
      const result = await publishRecordToAtprotoPds({
        pdsUrl: pdsUrl.trim(),
        accessJwt: pdsAccessJwt.trim(),
        did: pdsDid.trim(),
        collection: lexiconType,
        rkey: pdsRkey.trim() || 'self',
        record: recordBody,
      });
      setPdsReceipt(result);
      setNotice({
        type: 'success',
        text: `Published ${lexiconType} directly to your Personal Data Server.`,
      });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'PDS com.atproto.repo.putRecord failed.',
      });
    } finally {
      setPublishingPds(false);
    }
  }

  const clientIdStr = typeof clientMetadata?.client_id === 'string' ? clientMetadata.client_id : '';
  const dpopBound = clientMetadata?.dpop_bound_access_tokens === true;
  const isLocalOrigin =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

  return (
    <div className="flex flex-col h-full bg-stone-50 text-stone-900 relative">
      {/* Header */}
      <div className="bg-white border-b border-stone-200 px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-lg font-semibold text-stone-900 tracking-tight">
              Community &amp; AT Protocol Bridge
            </h2>
            <p className="text-xs text-stone-500">
              Follow peers, inspect server-redacted profiles, and optionally sync with Bluesky / ATProto.
            </p>
          </div>

          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setTab('people')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                tab === 'people'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              People &amp; Follows ({publicProfiles.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('atproto')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                tab === 'atproto'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <AtSign className="w-3.5 h-3.5" />
              ATProto / Bluesky
            </button>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {notice && (
          <div
            role="alert"
            className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
              notice.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{notice.text}</span>
          </div>
        )}

        {/* ================= TAB 1: PEOPLE & FOLLOWS ================= */}
        {tab === 'people' && (
          <div className="space-y-4">
            {/* Stats Strip */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-white border border-stone-200 rounded-lg px-3.5 py-2.5">
                <span className="text-[11px] text-stone-500 block">Following</span>
                <span className="font-editorial text-xl font-semibold text-stone-900">{myFollows.length}</span>
              </div>
              <div className="bg-white border border-stone-200 rounded-lg px-3.5 py-2.5">
                <span className="text-[11px] text-stone-500 block">Followers</span>
                <span className="font-editorial text-xl font-semibold text-stone-900">{myFollowers.length}</span>
              </div>
              <div className="bg-white border border-stone-200 rounded-lg px-3.5 py-2.5">
                <span className="text-[11px] text-stone-500 block">Mutuals</span>
                <span className="font-editorial text-xl font-semibold text-emerald-800">{mutualCount}</span>
              </div>
            </div>

            {/* Search & Filter */}
            <div className="bg-white border border-stone-200 rounded-lg p-3 flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search members, handles, or Bluesky DIDs…"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-md focus:bg-white focus:outline-none focus:border-stone-400"
                />
              </div>

              <div className="inline-flex rounded border border-stone-200 bg-stone-50 p-0.5 text-[11px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'mutuals', label: 'Mutuals' },
                    { id: 'following', label: 'Following' },
                    { id: 'followers', label: 'Followers' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPeopleFilter(f.id)}
                    className={`px-2 py-1 rounded font-medium transition ${
                      peopleFilter === f.id ? 'bg-stone-900 text-white' : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Member Cards */}
            {filteredProfiles.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-lg p-7 text-center text-xs text-stone-500">
                No community profiles match this filter yet. Sign in with Google to appear in the member directory.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredProfiles.map((profile) => {
                  const isMe = Boolean(user && profile.uid === user.uid);
                  const isFollowing = followingSet.has(profile.uid);
                  const isFollower = followerSet.has(profile.uid);
                  const isMutual = isFollowing && isFollower;

                  return (
                    <div
                      key={profile.uid}
                      className="bg-white border border-stone-200 rounded-lg p-3.5 flex flex-wrap items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        {profile.photoURL ? (
                          <img
                            src={profile.photoURL}
                            alt={profile.displayName}
                            className="w-9 h-9 rounded-full border border-stone-200 shrink-0 object-cover"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-stone-100 border border-stone-200 text-stone-700 text-xs font-semibold flex items-center justify-center shrink-0">
                            {profile.displayName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-editorial text-sm font-semibold text-stone-900">
                              {profile.displayName}
                            </span>
                            {profile.handle && (
                              <span className="font-code text-[11px] text-stone-500">@{profile.handle}</span>
                            )}
                            {isMe && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-stone-900 text-white">
                                You
                              </span>
                            )}
                            {isMutual && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
                                <UserCheck className="w-2.5 h-2.5" />
                                Mutual
                              </span>
                            )}
                            {!isMutual && isFollower && (
                              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200">
                                Follows You
                              </span>
                            )}
                          </div>
                          {profile.headline && (
                            <p className="text-xs text-stone-700">{profile.headline}</p>
                          )}
                          {profile.bio && (
                            <p className="text-[11px] text-stone-500 line-clamp-2">{profile.bio}</p>
                          )}
                          {(profile.atprotoHandle || profile.atprotoDid) && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {profile.atprotoHandle && (
                                <span className="font-code text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                                  @{profile.atprotoHandle}
                                </span>
                              )}
                              {profile.atprotoDid && (
                                <span className="font-code text-[10px] text-stone-400 truncate max-w-[200px]">
                                  {profile.atprotoDid}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleInspectProfile(profile)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-800 hover:bg-stone-50 transition"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Inspect Permitted Profile
                        </button>

                        {!isMe && (
                          <button
                            type="button"
                            disabled={pendingFollowUid === profile.uid}
                            onClick={() => void handleFollowToggle(profile.uid, isFollowing)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition disabled:opacity-40 ${
                              isFollowing
                                ? 'border-stone-200 bg-stone-100 text-stone-800 hover:bg-rose-50 hover:text-rose-800 hover:border-rose-200'
                                : 'border-stone-900 bg-stone-900 text-white hover:bg-stone-800'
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
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= TAB 2: AT PROTOCOL / BLUESKY BRIDGE ================= */}
        {tab === 'atproto' && (
          <div className="space-y-4">
            {/* 1. Live /client-metadata.json Viewer */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Globe className="w-4 h-4 text-stone-700" />
                    <h3 className="font-editorial text-sm font-semibold text-stone-900">
                      ATProto OAuth Client Metadata
                    </h3>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    Live inspection of <code className="font-code">/client-metadata.json</code> hosted on this origin.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadClientMetadata()}
                  disabled={metadataLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                >
                  <RefreshCw className={`w-3 h-3 ${metadataLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {metadataError ? (
                <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                  {metadataError}
                </div>
              ) : clientMetadata ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                        dpopBound
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3" />
                      dpop_bound_access_tokens: {String(Boolean(dpopBound))}
                    </span>
                    <span className="font-code px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700 truncate max-w-full">
                      client_id: {clientIdStr || '—'}
                    </span>
                    {isLocalOrigin && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                        Local preview origin — HTTPS production domain required for remote OAuth callbacks
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowRawMetadata((v) => !v)}
                    className="text-xs text-stone-600 underline hover:text-stone-900"
                  >
                    {showRawMetadata ? 'Hide raw client-metadata.json' : 'Inspect raw client-metadata.json'}
                  </button>

                  {showRawMetadata && (
                    <pre className="font-code text-[11px] bg-stone-50 border border-stone-200 rounded-md p-3 overflow-x-auto text-stone-800">
                      {JSON.stringify(clientMetadata, null, 2)}
                    </pre>
                  )}
                </div>
              ) : (
                <div className="text-xs text-stone-500 flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Loading ATProto OAuth metadata…
                </div>
              )}
            </div>

            {/* 2. Link Bluesky Handle / DID to Public Profile */}
            <form onSubmit={handleSaveBlueskyIdentity} className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div>
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  Link Bluesky Handle &amp; DID to Your Profile
                </h3>
                <p className="text-[11px] text-stone-500">
                  Attaches your decentralized identifier to your public VibeFolio card so peers can include you in ATProto circles.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Bluesky Handle</span>
                  <input
                    type="text"
                    value={linkHandle}
                    onChange={(e) => setLinkHandle(e.target.value)}
                    placeholder="alice.bsky.social"
                    className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">ATProto DID</span>
                  <input
                    type="text"
                    value={linkDid}
                    onChange={(e) => setLinkDid(e.target.value)}
                    placeholder="did:plc:xxxxxxxxxxxxxxxxxxxxxxxx"
                    className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-stone-700">Public Directory Headline</span>
                <input
                  type="text"
                  value={profileHeadline}
                  onChange={(e) => setProfileHeadline(e.target.value)}
                  placeholder="Staff Systems Engineer · Distributed Compilers"
                  className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                />
              </label>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingIdentity}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  {savingIdentity ? 'Saving…' : 'Save Public Identity'}
                </button>
              </div>
            </form>

            {/* 3. 1-Click Import Bluesky Mutuals Circle */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div>
                <h3 className="font-editorial text-sm font-semibold text-stone-900">
                  Import Bluesky Mutuals Circle (Direct XRPC)
                </h3>
                <p className="text-[11px] text-stone-500">
                  Queries <code className="font-code">app.bsky.graph.getFollows</code> &amp;{' '}
                  <code className="font-code">getFollowers</code> directly on demand—no background stream—to build a{' '}
                  <strong>Bluesky Mutuals</strong> sharing circle.
                </p>
              </div>

              <form onSubmit={handleFetchBlueskyMutuals} className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={bskyActorInput}
                  onChange={(e) => setBskyActorInput(e.target.value)}
                  placeholder="e.g., alice.bsky.social"
                  className="flex-1 min-w-[200px] font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                />
                <button
                  type="submit"
                  disabled={fetchingMutuals}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                >
                  {fetchingMutuals ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Users className="w-3.5 h-3.5" />}
                  {fetchingMutuals ? 'Fetching Mutuals…' : 'Fetch Bluesky Mutuals'}
                </button>
              </form>

              {mutualsResult && (
                <div className="rounded-lg bg-stone-50 border border-stone-200 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-semibold text-stone-900">
                        Found {mutualsResult.mutuals.length} mutual{mutualsResult.mutuals.length === 1 ? '' : 's'} for{' '}
                        <code className="font-code">@{mutualsResult.actor}</code>
                      </p>
                      <p className="text-[11px] text-stone-500">
                        {mutualsResult.followCount} following · {mutualsResult.followerCount} followers sampled
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={syncingCircle}
                      onClick={() => void handleSyncBlueskyMutualsCircle()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-40"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {syncingCircle ? 'Syncing…' : 'Save "Bluesky Mutuals" Circle'}
                    </button>
                  </div>

                  {mutualsResult.mutuals.length > 0 && (
                    <div className="max-h-36 overflow-y-auto divide-y divide-stone-200/70 bg-white border border-stone-200 rounded">
                      {mutualsResult.mutuals.slice(0, 20).map((m) => (
                        <div key={m.did} className="px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
                          <div className="truncate">
                            <span className="font-medium text-stone-900">{m.displayName || m.handle}</span>{' '}
                            <span className="font-code text-stone-500">@{m.handle}</span>
                          </div>
                          <span className="font-code text-[10px] text-stone-400 shrink-0">
                            {m.did.slice(0, 22)}…
                          </span>
                        </div>
                      ))}
                      {mutualsResult.mutuals.length > 20 && (
                        <div className="px-2.5 py-1.5 text-[11px] text-stone-500 text-center">
                          +{mutualsResult.mutuals.length - 20} more mutuals included in circle sync
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 4. Optional Publish to Personal Data Server (PDS) */}
            <form onSubmit={handlePublishToPds} className="bg-white border border-stone-200 rounded-lg p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial text-sm font-semibold text-stone-900">
                    Publish Record to Personal Data Server (PDS)
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Opt-in direct XRPC write via <code className="font-code">com.atproto.repo.putRecord</code>. Tokens stay in browser memory only.
                  </p>
                </div>

                <div className="inline-flex rounded border border-stone-200 bg-stone-50 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setLexiconType('app.vibefolio.profile')}
                    className={`font-code px-2 py-1 rounded transition ${
                      lexiconType === 'app.vibefolio.profile'
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    app.vibefolio.profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setLexiconType('app.vibefolio.template')}
                    className={`font-code px-2 py-1 rounded transition ${
                      lexiconType === 'app.vibefolio.template'
                        ? 'bg-stone-900 text-white'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    app.vibefolio.template
                  </button>
                </div>
              </div>

              {lexiconType === 'app.vibefolio.template' && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Custom Template to Publish</span>
                  {customTemplates.length === 0 ? (
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
                      Save a custom template in Template Studio first to publish an{' '}
                      <code className="font-code">app.vibefolio.template</code> record.
                    </p>
                  ) : (
                    <select
                      value={selectedCustomTemplateId}
                      onChange={(e) => setSelectedCustomTemplateId(e.target.value)}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1.5 text-stone-800"
                    >
                      {customTemplates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.engine.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">PDS Endpoint URL</span>
                  <input
                    type="url"
                    value={pdsUrl}
                    onChange={(e) => setPdsUrl(e.target.value)}
                    placeholder="https://bsky.social"
                    className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Repository DID</span>
                  <input
                    type="text"
                    value={pdsDid}
                    onChange={(e) => setPdsDid(e.target.value)}
                    placeholder="did:plc:..."
                    className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Record Key (rkey)</span>
                  <input
                    type="text"
                    value={pdsRkey}
                    onChange={(e) => setPdsRkey(e.target.value)}
                    placeholder="self"
                    className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-stone-700">
                  Ephemeral PDS Access JWT <span className="text-stone-400 font-normal">(held in memory only, never saved)</span>
                </span>
                <input
                  type="password"
                  value={pdsAccessJwt}
                  onChange={(e) => setPdsAccessJwt(e.target.value)}
                  placeholder="eyJhbGciOi..."
                  className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                />
              </label>

              {/* Payload Inspector */}
              <div className="space-y-1">
                <span className="text-[11px] font-medium text-stone-600 block">
                  Lexicon Record Payload Preview (<code className="font-code">{lexiconType}</code>)
                </span>
                <pre className="font-code text-[11px] bg-stone-50 border border-stone-200 rounded-md p-3 max-h-48 overflow-auto text-stone-800 leading-relaxed">
                  {JSON.stringify(pdsRecordPayload, null, 2)}
                </pre>
              </div>

              {pdsReceipt && (
                <div className="rounded-md bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-900 space-y-1">
                  <p className="font-semibold">Record Published</p>
                  <p className="font-code text-[11px] break-all">URI: {pdsReceipt.uri}</p>
                  <p className="font-code text-[11px] break-all">CID: {pdsReceipt.cid}</p>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={publishingPds}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  {publishingPds ? 'Publishing to PDS…' : `Publish ${lexiconType}`}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* ================= PERMITTED PROFILE INSPECTOR DRAWER ================= */}
      {inspectTarget && (
        <div
          className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-[1px] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Permitted profile for ${inspectTarget.displayName}`}
        >
          <div className="w-full max-w-2xl bg-stone-50 h-full shadow-xl border-l border-stone-200 flex flex-col">
            <div className="bg-white border-b border-stone-200 px-5 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="font-editorial text-base font-semibold text-stone-900 truncate">
                    {inspectTarget.displayName}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700">
                    <ShieldCheck className="w-3 h-3 text-emerald-700" />
                    Server-Enforced Privacy
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  Permitted view based on your relationship ({followingSet.has(inspectTarget.uid) && followerSet.has(inspectTarget.uid) ? 'Mutual' : followingSet.has(inspectTarget.uid) ? 'Follower' : 'Public'}).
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
                <div className="bg-white border border-stone-200 rounded-lg p-8 flex items-center justify-center gap-2.5 text-xs text-stone-600">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Fetching permitted profile &amp; compiling preview…
                </div>
              ) : inspectError ? (
                <div className="bg-rose-50 border border-rose-200 rounded-lg p-4 text-xs text-rose-900 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">Unable to View Profile</p>
                    <p className="mt-0.5">{inspectError}</p>
                  </div>
                </div>
              ) : inspectData ? (
                <>
                  {/* Redaction Summary */}
                  <div className="bg-white border border-stone-200 rounded-lg p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-stone-700">
                      <span>
                        Hidden sections:{' '}
                        <strong className="text-stone-900">
                          {inspectData.redactionSummary.hiddenSections.length}
                        </strong>
                      </span>
                      <span className="text-stone-300">·</span>
                      <span>
                        Hidden entries:{' '}
                        <strong className="text-stone-900">
                          {inspectData.redactionSummary.hiddenItemCount}
                        </strong>
                      </span>
                      {inspectData.redactionSummary.redactedFields.length > 0 && (
                        <>
                          <span className="text-stone-300">·</span>
                          <span>
                            Redacted:{' '}
                            <code className="font-code text-[11px] text-stone-800">
                              {inspectData.redactionSummary.redactedFields.join(', ')}
                            </code>
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Rendered Pages if available */}
                  {inspectPdfUrls.length > 0 ? (
                    <div className="space-y-3">
                      {inspectPdfUrls.map((url, idx) => (
                        <div key={idx} className="bg-white border border-stone-200 rounded shadow-xs overflow-hidden">
                          <img src={url} alt={`Profile page ${idx + 1}`} className="w-full h-auto block" />
                        </div>
                      ))}
                    </div>
                  ) : inspectCompile?.svgPages && inspectCompile.svgPages.length > 0 ? (
                    <div className="space-y-3">
                      {inspectCompile.svgPages.map((svg, idx) => (
                        <div
                          key={idx}
                          className="bg-white border border-stone-200 rounded shadow-xs p-3 overflow-x-auto"
                          dangerouslySetInnerHTML={{ __html: svg }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="bg-white border border-stone-200 rounded-lg p-5 space-y-4">
                      <div>
                        <h4 className="font-editorial text-xl font-semibold text-stone-900">
                          {inspectData.profile.basics.name}
                        </h4>
                        <p className="text-xs text-stone-600">{inspectData.profile.basics.label}</p>
                        {inspectData.profile.basics.summary && (
                          <p className="text-xs text-stone-700 mt-2 leading-relaxed">
                            {inspectData.profile.basics.summary}
                          </p>
                        )}
                      </div>

                      {inspectData.profile.work.length > 0 && (
                        <div className="space-y-1.5">
                          <h5 className="font-editorial text-xs font-semibold uppercase tracking-wider text-stone-500">
                            {getSectionHeading(inspectData.locale, 'work')}
                          </h5>
                          {inspectData.profile.work.map((w) => (
                            <div key={w.id} className="text-xs">
                              <span className="font-semibold text-stone-900">{w.position}</span> — {w.company}{' '}
                              <span className="font-code text-stone-400">
                                ({w.startDate} – {w.endDate || 'Present'})
                              </span>
                            </div>
                          ))}
                        </div>
                      )}

                      {inspectData.profile.education.length > 0 && (
                        <div className="space-y-1.5">
                          <h5 className="font-editorial text-xs font-semibold uppercase tracking-wider text-stone-500">
                            {getSectionHeading(inspectData.locale, 'education')}
                          </h5>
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
