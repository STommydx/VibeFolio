import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe,
  Link2,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type {
  PublicProfileCard,
  ResumeBranch,
  SharingCircle,
  TemplateDefinition,
} from '../../types/career';
import {
  fetchAtprotoClientMetadata,
  fetchBlueskyMutualsViaApi,
  publishRecordToAtprotoPds,
} from '../../lib/firestoreService';

export interface AtprotoBridgePanelProps {
  user: User | null;
  myPublicCard?: PublicProfileCard;
  circles: SharingCircle[];
  activeBranch: ResumeBranch;
  customTemplates: TemplateDefinition[];
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
}

type PdsLexicon = 'app.vibefolio.profile' | 'app.vibefolio.template';

export function AtprotoBridgePanel({
  user,
  myPublicCard,
  circles,
  activeBranch,
  customTemplates,
  onSaveCircle,
  onUpdateMyProfile,
  onRequireSignIn,
}: AtprotoBridgePanelProps) {
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Hydrated Bluesky identity state
  const [linkHandle, setLinkHandle] = useState(myPublicCard?.atprotoHandle || '');
  const [linkDid, setLinkDid] = useState(myPublicCard?.atprotoDid || '');
  const [profileHeadline, setProfileHeadline] = useState(
    myPublicCard?.headline || activeBranch.data.basics.label || ''
  );
  const [savingIdentity, setSavingIdentity] = useState(false);

  // Bluesky Mutuals sync state
  const [bskyActorInput, setBskyActorInput] = useState(myPublicCard?.atprotoHandle || '');
  const [fetchingMutuals, setFetchingMutuals] = useState(false);
  const [mutualsResult, setMutualsResult] = useState<{
    actor: string;
    mutuals: Array<{ did: string; handle: string; displayName?: string }>;
    followCount: number;
    followerCount: number;
  } | null>(null);
  const [syncingCircle, setSyncingCircle] = useState(false);

  // Collapsed Advanced Protocol Publishing disclosure
  const [advancedOpen, setAdvancedOpen] = useState(false);

  // Client Metadata diagnostics
  const [clientMetadata, setClientMetadata] = useState<Record<string, unknown> | null>(null);
  const [metadataLoading, setMetadataLoading] = useState(false);
  const [metadataError, setMetadataError] = useState<string | null>(null);
  const [showRawMetadata, setShowRawMetadata] = useState(false);
  const metadataLoadedRef = useRef(false);

  // Opt-in PDS publishing
  const [lexiconType, setLexiconType] = useState<PdsLexicon>('app.vibefolio.profile');
  const [selectedCustomTemplateId, setSelectedCustomTemplateId] = useState<string>(
    customTemplates[0]?.id || ''
  );
  const [pdsUrl, setPdsUrl] = useState('https://bsky.social');
  const [pdsDid, setPdsDid] = useState(myPublicCard?.atprotoDid || '');
  const [pdsRkey, setPdsRkey] = useState('self');
  const [pdsAccessJwt, setPdsAccessJwt] = useState('');
  const [showPayloadPreview, setShowPayloadPreview] = useState(false);
  const [publishingPds, setPublishingPds] = useState(false);
  const [pdsReceipt, setPdsReceipt] = useState<{ uri: string; cid: string } | null>(null);

  // Hydrate saved ATProto identity from myPublicCard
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
    if (myPublicCard.headline) {
      const headline = myPublicCard.headline;
      setProfileHeadline((prev) => prev || headline);
    }
  }, [myPublicCard]);

  useEffect(() => {
    if (lexiconType === 'app.vibefolio.profile') {
      setPdsRkey('self');
    } else if (selectedCustomTemplateId) {
      setPdsRkey(
        selectedCustomTemplateId.replace(/[^a-zA-Z0-9._:-]/g, '-').slice(0, 64) || 'custom-template'
      );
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
    } catch (err: unknown) {
      setMetadataError(err instanceof Error ? err.message : 'Unable to load /client-metadata.json.');
    } finally {
      setMetadataLoading(false);
    }
  }, []);

  // Load client metadata when the user expands Advanced Protocol Publishing
  useEffect(() => {
    if (!advancedOpen || metadataLoadedRef.current) return;
    void loadClientMetadata();
  }, [advancedOpen, loadClientMetadata]);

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
      setNotice({ type: 'success', text: 'Saved your Bluesky handle and DID to your public card.' });
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to update Bluesky identity.',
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
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to fetch Bluesky mutuals.',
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
    } catch (err: unknown) {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to save Bluesky Mutuals circle.',
      });
    } finally {
      setSyncingCircle(false);
    }
  }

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
        text: 'Create and save a custom template in Template Code Studio first.',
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
    } catch (err: unknown) {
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

  const existingBlueskyCircle = useMemo(
    () =>
      circles.find(
        (c) => c.source === 'bluesky-mutuals' || c.name.toLowerCase() === 'bluesky mutuals'
      ),
    [circles]
  );

  return (
    <div className="space-y-6 text-stone-900">
      <div className="space-y-1">
        <h2 className="font-editorial text-[1.375rem] leading-7 font-semibold tracking-[-0.015em] text-stone-900">
          Bluesky &amp; ATProto
        </h2>
        <p className="text-sm text-stone-600">
          Link your Bluesky handle, import mutual followers into a sharing circle, or optionally publish records to your Personal Data Server.
        </p>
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

      {/* 1. Bluesky Account & Handle */}
      <form
        onSubmit={handleSaveBlueskyIdentity}
        className="bg-white border border-stone-200 rounded-lg p-5 space-y-4"
      >
        <div className="space-y-0.5">
          <h3 className="font-editorial text-base font-semibold text-stone-900">
            Bluesky Account &amp; Handle
          </h3>
          <p className="text-xs text-stone-600">
            Attach your Bluesky handle and ATProto DID to your public member card so peers can include you in ATProto sharing circles.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              Bluesky Handle
            </span>
            <input
              type="text"
              value={linkHandle}
              onChange={(e) => setLinkHandle(e.target.value)}
              placeholder="alice.bsky.social"
              className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              ATProto DID
            </span>
            <input
              type="text"
              value={linkDid}
              onChange={(e) => setLinkDid(e.target.value)}
              placeholder="did:plc:xxxxxxxxxxxxxxxxxxxxxxxx"
              className="w-full font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
            Public Directory Headline
          </span>
          <input
            type="text"
            value={profileHeadline}
            onChange={(e) => setProfileHeadline(e.target.value)}
            placeholder="Staff Systems Engineer · Distributed Compilers"
            className="w-full text-[13px] px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
          />
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingIdentity}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40 transition"
          >
            <Link2 className="w-3.5 h-3.5" />
            {savingIdentity ? 'Saving…' : 'Save Bluesky Identity'}
          </button>
        </div>
      </form>

      {/* 2. Sync Bluesky Mutuals Circle */}
      <div className="bg-white border border-stone-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-editorial text-base font-semibold text-stone-900">
              Sync Bluesky Mutuals Circle
            </h3>
            <p className="text-xs text-stone-600">
              Fetch mutual followers on demand to create or update your <strong>Bluesky Mutuals</strong> sharing circle.
            </p>
          </div>
          {existingBlueskyCircle && (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
              {existingBlueskyCircle.memberAtprotoDids?.length || 0} synced
            </span>
          )}
        </div>

        <form onSubmit={handleFetchBlueskyMutuals} className="flex flex-wrap gap-2">
          <input
            type="text"
            aria-label="Bluesky handle to sync mutuals"
            value={bskyActorInput}
            onChange={(e) => setBskyActorInput(e.target.value)}
            placeholder="e.g., alice.bsky.social"
            className="flex-1 min-w-[200px] font-code text-xs px-3 py-2 rounded-md border border-stone-200 bg-stone-50 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
          />
          <button
            type="submit"
            disabled={fetchingMutuals}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50 disabled:opacity-40 transition"
          >
            {fetchingMutuals ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Users className="w-3.5 h-3.5" />
            )}
            {fetchingMutuals ? 'Fetching Mutuals…' : 'Fetch Bluesky Mutuals'}
          </button>
        </form>

        {mutualsResult && (
          <div className="rounded-lg bg-stone-50 border border-stone-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-stone-900">
                  Found {mutualsResult.mutuals.length} mutual{mutualsResult.mutuals.length === 1 ? '' : 's'} for{' '}
                  <code className="font-code">@{mutualsResult.actor}</code>
                </p>
                <p className="text-[11px] text-stone-600 tabular-nums">
                  {mutualsResult.followCount} following · {mutualsResult.followerCount} followers checked
                </p>
              </div>
              <button
                type="button"
                disabled={syncingCircle}
                onClick={() => void handleSyncBlueskyMutualsCircle()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-emerald-700 text-white hover:bg-emerald-800 disabled:opacity-40 transition"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                {syncingCircle ? 'Saving…' : 'Save "Bluesky Mutuals" Circle'}
              </button>
            </div>

            {mutualsResult.mutuals.length > 0 && (
              <div className="max-h-40 overflow-y-auto divide-y divide-stone-200 bg-white border border-stone-200 rounded-md">
                {mutualsResult.mutuals.slice(0, 20).map((m) => (
                  <div
                    key={m.did}
                    className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="truncate">
                      <span className="font-medium text-stone-900">{m.displayName || m.handle}</span>{' '}
                      <span className="font-code text-stone-500">@{m.handle}</span>
                    </div>
                    <span className="font-code text-[11px] text-stone-500 shrink-0">
                      {m.did.slice(0, 22)}…
                    </span>
                  </div>
                ))}
                {mutualsResult.mutuals.length > 20 && (
                  <div className="px-3 py-1.5 text-xs text-stone-500 text-center">
                    +{mutualsResult.mutuals.length - 20} more mutuals included in circle sync
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Collapsed Advanced Protocol Publishing & Client Metadata */}
      <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
        <button
          type="button"
          aria-expanded={advancedOpen}
          aria-controls="atproto-advanced-publishing"
          onClick={() => setAdvancedOpen((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-stone-50 transition"
        >
          <div>
            <h3 className="font-editorial text-base font-semibold text-stone-900">
              Advanced Protocol Publishing &amp; OAuth Metadata
            </h3>
            <p className="text-xs text-stone-500">
              Inspect <code className="font-code">/client-metadata.json</code> and publish opt-in{' '}
              <code className="font-code">app.vibefolio.*</code> records to your PDS.
            </p>
          </div>
          {advancedOpen ? (
            <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 text-stone-500 shrink-0" />
          )}
        </button>

        {advancedOpen && (
          <div id="atproto-advanced-publishing" className="border-t border-stone-200 divide-y divide-stone-200">
            {/* OAuth Client Metadata Inspector */}
            <div className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-stone-600" />
                  <h4 className="text-xs font-semibold uppercase tracking-[0.05em] text-stone-700">
                    ATProto OAuth Client Metadata
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => void loadClientMetadata()}
                  disabled={metadataLoading}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                >
                  <RefreshCw className={`w-3 h-3 ${metadataLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              {isLocalOrigin && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  Running on a local origin — an HTTPS production domain is required for remote ATProto OAuth + DPoP callbacks.
                </p>
              )}

              {metadataError ? (
                <div role="alert" className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                  {metadataError}
                </div>
              ) : clientMetadata ? (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border font-medium ${
                        dpopBound
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      dpop_bound_access_tokens: {String(Boolean(dpopBound))}
                    </span>
                    <span className="font-code text-[11px] px-2 py-0.5 rounded-full bg-stone-100 border border-stone-200 text-stone-700 truncate max-w-full">
                      client_id: {clientIdStr || '—'}
                    </span>
                  </div>

                  <button
                    type="button"
                    aria-expanded={showRawMetadata}
                    onClick={() => setShowRawMetadata((v) => !v)}
                    className="text-xs font-medium text-stone-600 underline hover:text-stone-900"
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

            {/* Direct PDS putRecord Publisher */}
            <form onSubmit={handlePublishToPds} className="p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold uppercase tracking-[0.05em] text-stone-700">
                    Publish to Personal Data Server (PDS)
                  </h4>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Direct XRPC write via <code className="font-code">com.atproto.repo.putRecord</code>. Access JWT stays in memory only.
                  </p>
                </div>

                <div className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setLexiconType('app.vibefolio.profile')}
                    className={`font-code px-2.5 py-1 rounded transition ${
                      lexiconType === 'app.vibefolio.profile'
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    app.vibefolio.profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setLexiconType('app.vibefolio.template')}
                    className={`font-code px-2.5 py-1 rounded transition ${
                      lexiconType === 'app.vibefolio.template'
                        ? 'bg-white text-stone-900 shadow-xs'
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
                    <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                      Save a custom template in Template Code Studio first to publish an{' '}
                      <code className="font-code">app.vibefolio.template</code> record.
                    </p>
                  ) : (
                    <select
                      value={selectedCustomTemplateId}
                      onChange={(e) => setSelectedCustomTemplateId(e.target.value)}
                      className="w-full text-xs bg-stone-50 border border-stone-200 rounded-md px-2.5 py-2 text-stone-800"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                  Ephemeral PDS Access JWT{' '}
                  <span className="text-stone-500 font-normal">(memory only — never stored)</span>
                </span>
                <input
                  type="password"
                  value={pdsAccessJwt}
                  onChange={(e) => setPdsAccessJwt(e.target.value)}
                  placeholder="eyJhbGciOi..."
                  className="w-full font-code text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white"
                />
              </label>

              <div>
                <button
                  type="button"
                  aria-expanded={showPayloadPreview}
                  onClick={() => setShowPayloadPreview((v) => !v)}
                  className="text-xs font-medium text-stone-600 underline hover:text-stone-900"
                >
                  {showPayloadPreview ? 'Hide JSON record payload' : `Preview ${lexiconType} JSON payload`}
                </button>
                {showPayloadPreview && (
                  <pre className="mt-2 font-code text-[11px] bg-stone-50 border border-stone-200 rounded-md p-3 max-h-48 overflow-auto text-stone-800 leading-relaxed">
                    {JSON.stringify(pdsRecordPayload, null, 2)}
                  </pre>
                )}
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-md border border-stone-300 bg-white text-stone-900 hover:bg-stone-50 disabled:opacity-40"
                >
                  <Send className="w-3.5 h-3.5" />
                  {publishingPds ? 'Publishing…' : `Publish ${lexiconType}`}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export default AtprotoBridgePanel;
