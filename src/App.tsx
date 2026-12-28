import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  BookOpen,
  Check,
  Cloud,
  ExternalLink,
  FileText,
  GitBranch,
  Globe,
  KeyRound,
  LayoutTemplate,
  LogIn,
  LogOut,
  Save,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { auth, isEmbeddedIframe, normalizeLocalhostForAuth, signInWithGoogle, signOutUser } from './lib/firebase';
import {
  deleteBranchDoc,
  deleteCircleDoc,
  deleteCustomTemplateDoc,
  followUser,
  listPublicCustomTemplates,
  listPublicProfiles,
  revokeShareLink,
  saveBranch,
  saveCircle,
  saveCommit,
  saveCustomTemplate,
  saveShareLink,
  subscribeMyFollowers,
  subscribeMyFollows,
  subscribeOwnerBranches,
  subscribeOwnerCircles,
  subscribeOwnerCommits,
  subscribeOwnerCustomTemplates,
  subscribeOwnerShareLinks,
  unfollowUser,
  upsertPublicProfile,
} from './lib/firestoreService';
import { ALL_PREDEFINED_TEMPLATES, findTemplateById } from './compilers/index';
import { createInitialStudioState } from './data/sampleProfiles';
import { createCommitSnapshot, forkBranch } from './lib/versioning';
import type {
  BranchCommit,
  CareerProfile,
  DesignTokens,
  FollowEdge,
  PublicProfileCard,
  ResumeBranch,
  ShareLink,
  SharingCircle,
  TemplateDefinition,
  VisibilityPolicy,
} from './types/career';
import { ProfileEditor } from './components/studio/ProfileEditor';
import { LivePreviewPane } from './components/studio/LivePreviewPane';
import { VersioningPanel } from './components/studio/VersioningPanel';
import { AiAssistantPanel } from './components/studio/AiAssistantPanel';
import { TemplateStudioPanel } from './components/social/TemplateStudioPanel';
import { VisibilitySharePanel } from './components/social/VisibilitySharePanel';
import { ShareViewerPage } from './components/social/ShareViewerPage';
import { SocialAtprotoPanel } from './components/social/SocialAtprotoPanel';
import { ApiTokensPanel } from './components/social/ApiTokensPanel';

type WorkspaceTab = 'editor' | 'templates' | 'versioning' | 'ai' | 'privacy' | 'social' | 'api';

function parseShareIdFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/s\/([a-zA-Z0-9._-]+)\/?$/);
  return match?.[1] ?? null;
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserSignInFallback, setShowBrowserSignInFallback] = useState(false);

  // Local Playground / synced Studio state
  const initialPlayground = useMemo(() => createInitialStudioState('playground'), []);
  const [branches, setBranches] = useState<ResumeBranch[]>(initialPlayground.branches);
  const [commits, setCommits] = useState<BranchCommit[]>(initialPlayground.commits);
  const [activeBranchId, setActiveBranchId] = useState<string>('main');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('editor');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [cloudBootstrapped, setCloudBootstrapped] = useState(false);

  // Authenticated cloud collections
  const [circles, setCircles] = useState<SharingCircle[]>([]);
  const [shareLinks, setShareLinks] = useState<ShareLink[]>([]);
  const [myCustomTemplates, setMyCustomTemplates] = useState<TemplateDefinition[]>([]);
  const [publicCustomTemplates, setPublicCustomTemplates] = useState<TemplateDefinition[]>([]);
  const [publicProfiles, setPublicProfiles] = useState<PublicProfileCard[]>([]);
  const [myFollows, setMyFollows] = useState<FollowEdge[]>([]);
  const [myFollowers, setMyFollowers] = useState<FollowEdge[]>([]);

  // Listen to browser back/forward navigation
  useEffect(() => {
    normalizeLocalhostForAuth();
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const showToast = useCallback((msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => {
      setSaveToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Auth listener & strictly authenticated Firestore subscriptions
  useEffect(() => {
    let unsubs: Array<() => void> = [];

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      unsubs.forEach((fn) => fn());
      unsubs = [];

      setUser(nextUser);
      setAuthLoading(false);

      if (!nextUser) {
        setCloudBootstrapped(false);
        setCircles([]);
        setShareLinks([]);
        setMyCustomTemplates([]);
        setPublicCustomTemplates([]);
        setPublicProfiles([]);
        setMyFollows([]);
        setMyFollowers([]);
        return;
      }

      // Ensure user has a non-PII public profile card
      upsertPublicProfile(nextUser).catch((err) => console.error(err));

      // Subscribe to owner-only collections & community lists strictly after auth resolves
      unsubs.push(
        subscribeOwnerBranches(nextUser.uid, (cloudBranches) => {
          const firstCloudBranch = cloudBranches[0];
          if (firstCloudBranch) {
            setBranches(cloudBranches);
            setActiveBranchId((curr) =>
              cloudBranches.some((b) => b.branchId === curr) ? curr : firstCloudBranch.branchId
            );
            setCloudBootstrapped(true);
            setHasUnsavedChanges(false);
          } else {
            // Seed user's initial workspace in state (persisted on Save)
            const seeded = createInitialStudioState(nextUser.uid);
            setBranches(seeded.branches);
            setCommits(seeded.commits);
            setCloudBootstrapped(true);
          }
        })
      );

      unsubs.push(
        subscribeOwnerCommits(nextUser.uid, (cloudCommits) => {
          if (cloudCommits.length > 0) setCommits(cloudCommits);
        })
      );

      unsubs.push(subscribeOwnerCircles(nextUser.uid, setCircles));
      unsubs.push(subscribeOwnerShareLinks(nextUser.uid, setShareLinks));
      unsubs.push(subscribeOwnerCustomTemplates(nextUser.uid, setMyCustomTemplates));
      unsubs.push(subscribeMyFollows(nextUser.uid, setMyFollows));
      unsubs.push(subscribeMyFollowers(nextUser.uid, setMyFollowers));

      listPublicProfiles()
        .then(setPublicProfiles)
        .catch((err) => console.error(err));
      listPublicCustomTemplates()
        .then(setPublicCustomTemplates)
        .catch((err) => console.error(err));
    });

    return () => {
      unsubs.forEach((fn) => fn());
      unsubAuth();
    };
  }, []);

  const handleSignIn = useCallback(async (): Promise<boolean> => {
    setAuthError(null);
    if (isEmbeddedIframe()) {
      setShowBrowserSignInFallback(true);
    }
    try {
      const signedIn = await signInWithGoogle();
      if (signedIn) {
        setShowBrowserSignInFallback(false);
        showToast(`Signed in as ${signedIn.displayName || signedIn.email}`);
        return true;
      }
      return false;
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/cancelled-popup-request' ||
        code === 'auth/unauthorized-domain'
      ) {
        setShowBrowserSignInFallback(true);
      }
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
      return false;
    }
  }, [showToast]);

  const ensureSignedIn = useCallback(async (): Promise<User | null> => {
    if (auth.currentUser) return auth.currentUser;
    const ok = await handleSignIn();
    return ok ? auth.currentUser : null;
  }, [handleSignIn]);

  const fallbackBranch = useMemo<ResumeBranch>(() => {
    const first = initialPlayground.branches[0];
    if (!first) {
      throw new Error('Initial studio state must include at least one branch.');
    }
    return first;
  }, [initialPlayground]);

  const activeBranch = useMemo<ResumeBranch>(
    () => branches.find((b) => b.branchId === activeBranchId) ?? branches[0] ?? fallbackBranch,
    [branches, activeBranchId, fallbackBranch]
  );

  const mainBranch = useMemo<ResumeBranch>(
    () => branches.find((b) => b.isMain || b.branchId === 'main') ?? branches[0] ?? fallbackBranch,
    [branches, fallbackBranch]
  );

  const allCustomTemplates = useMemo(() => {
    const byId = new Map<string, TemplateDefinition>();
    for (const t of publicCustomTemplates) byId.set(t.id, t);
    for (const t of myCustomTemplates) byId.set(t.id, t);
    return Array.from(byId.values());
  }, [myCustomTemplates, publicCustomTemplates]);

  const allTemplates = useMemo(
    () => [...ALL_PREDEFINED_TEMPLATES, ...allCustomTemplates],
    [allCustomTemplates]
  );

  const activeTemplate = useMemo(
    () => findTemplateById(activeBranch.templateId, allCustomTemplates),
    [activeBranch.templateId, allCustomTemplates]
  );

  // Branch local mutation helper
  const updateActiveBranch = useCallback(
    (updater: (prev: ResumeBranch) => ResumeBranch) => {
      setBranches((prev) =>
        prev.map((b) => (b.branchId === activeBranch.branchId ? updater(b) : b))
      );
      setHasUnsavedChanges(true);
    },
    [activeBranch.branchId]
  );

  // Persist current branch + commit snapshot to cloud (prompts Google Sign-In on first save)
  const handleSaveToCloud = useCallback(
    async (commitMessage?: string) => {
      const signedUser = await ensureSignedIn();
      if (!signedUser) return;

      const ownedBranch: ResumeBranch = {
        ...activeBranch,
        ownerId: signedUser.uid,
        updatedAt: new Date().toISOString(),
      };
      const { branch: snapshotted, commit } = createCommitSnapshot(
        ownedBranch,
        commitMessage || `Updated ${ownedBranch.name}`
      );

      // Ensure main branch is also persisted when saving a forked branch for the first time
      if (!snapshotted.isMain && mainBranch) {
        const ownedMain: ResumeBranch = { ...mainBranch, ownerId: signedUser.uid };
        await saveBranch(ownedMain);
      }
      await saveBranch(snapshotted);
      await saveCommit(commit);
      await upsertPublicProfile(signedUser, {
        headline: snapshotted.data.basics.label,
        publicBranchId: 'main',
      });

      setBranches((prev) =>
        prev.map((b) => (b.branchId === snapshotted.branchId ? snapshotted : b))
      );
      setCommits((prev) => [commit, ...prev]);
      setHasUnsavedChanges(false);
      showToast(`Saved snapshot "${commit.message}"`);
    },
    [activeBranch, ensureSignedIn, mainBranch, showToast]
  );

  const handleForkBranch = useCallback(
    async (source: ResumeBranch, slug: string, name: string, desc: string) => {
      const ownerId = auth.currentUser?.uid || source.ownerId;
      const { branch: forked, commit } = forkBranch({ ...source, ownerId }, slug, name, desc);
      setBranches((prev) => [...prev, forked]);
      setCommits((prev) => [commit, ...prev]);
      setActiveBranchId(forked.branchId);
      setHasUnsavedChanges(true);

      if (auth.currentUser) {
        await saveBranch({ ...source, ownerId: auth.currentUser.uid });
        await saveBranch(forked);
        await saveCommit(commit);
        setHasUnsavedChanges(false);
      }
      showToast(`Forked branch "${forked.branchId}" from ${source.branchId}`);
    },
    [showToast]
  );

  const handleCommitSnapshot = useCallback(
    async (message: string) => {
      if (auth.currentUser) {
        await handleSaveToCloud(message);
        return;
      }
      const { branch: nextBranch, commit } = createCommitSnapshot(activeBranch, message);
      setBranches((prev) =>
        prev.map((b) => (b.branchId === nextBranch.branchId ? nextBranch : b))
      );
      setCommits((prev) => [commit, ...prev]);
      showToast(`Snapshot "${commit.message}" recorded locally (sign in to cloud sync)`);
    },
    [activeBranch, handleSaveToCloud, showToast]
  );

  const handleDeleteBranch = useCallback(
    async (branchId: string) => {
      if (branchId === 'main') return;
      if (auth.currentUser) {
        await deleteBranchDoc(auth.currentUser.uid, branchId);
      }
      setBranches((prev) => prev.filter((b) => b.branchId !== branchId));
      if (activeBranchId === branchId) setActiveBranchId('main');
      showToast(`Deleted branch "${branchId}"`);
    },
    [activeBranchId, showToast]
  );

  const handleImportProfile = useCallback(
    (nextProfile: CareerProfile, commitMsg: string) => {
      updateActiveBranch((prev) => ({ ...prev, data: nextProfile }));
      showToast(commitMsg);
    },
    [showToast, updateActiveBranch]
  );

  const handleApplyPull = useCallback(
    (nextData: CareerProfile, summary: string) => {
      updateActiveBranch((prev) => ({ ...prev, data: nextData }));
      showToast(summary);
    },
    [showToast, updateActiveBranch]
  );

  const handleUpdateVisibility = useCallback(
    async (policy: VisibilityPolicy) => {
      updateActiveBranch((prev) => ({ ...prev, visibility: policy }));
      if (auth.currentUser) {
        await saveBranch({
          ...activeBranch,
          ownerId: auth.currentUser.uid,
          visibility: policy,
          updatedAt: new Date().toISOString(),
        });
        setHasUnsavedChanges(false);
        showToast('Visibility policy synced');
      }
    },
    [activeBranch, showToast, updateActiveBranch]
  );

  const handleCreateShareLink = useCallback(
    async (link: ShareLink) => {
      const signedUser = await ensureSignedIn();
      if (!signedUser) return;
      // Ensure target branch exists in Firestore before creating shareLink (required by Rules!)
      await saveBranch({
        ...activeBranch,
        ownerId: signedUser.uid,
        updatedAt: new Date().toISOString(),
      });
      await saveShareLink({ ...link, ownerId: signedUser.uid });
      showToast(`Created share link "${link.label}"`);
    },
    [activeBranch, ensureSignedIn, showToast]
  );

  const handleSaveCustomTemplate = useCallback(
    async (tpl: TemplateDefinition) => {
      const signedUser = await ensureSignedIn();
      if (!signedUser) return;
      const owned: TemplateDefinition = {
        ...tpl,
        ownerId: signedUser.uid,
        authorName: signedUser.displayName || 'VibeFolio Member',
      };
      await saveCustomTemplate(owned);
      const refreshed = await listPublicCustomTemplates().catch(() => publicCustomTemplates);
      setPublicCustomTemplates(refreshed);
      showToast(`Saved sanitized template "${owned.name}"`);
    },
    [ensureSignedIn, publicCustomTemplates, showToast]
  );

  // Dedicated `/s/:shareId` Share Viewer route (Google Sign-In required per Q10)
  const shareId = parseShareIdFromPath(pathname);
  if (shareId) {
    return (
      <ShareViewerPage
        shareId={shareId}
        user={user}
        authLoading={authLoading}
        onSignIn={async () => {
          await handleSignIn();
        }}
        onBackToStudio={() => {
          window.history.pushState({}, '', '/');
          setPathname('/');
        }}
      />
    );
  }

  const navItems: Array<{ id: WorkspaceTab; label: string; icon: typeof FileText; badge?: string }> = [
    { id: 'editor', label: 'Editor', icon: FileText },
    { id: 'templates', label: 'Templates', icon: LayoutTemplate, badge: `${allTemplates.length}` },
    { id: 'versioning', label: 'Branches & Diff', icon: GitBranch, badge: `${branches.length}` },
    { id: 'ai', label: 'AI Studio (BYOK)', icon: Sparkles },
    { id: 'privacy', label: 'Privacy & Share', icon: Shield, badge: shareLinks.length ? `${shareLinks.length}` : undefined },
    { id: 'social', label: 'People & Bluesky', icon: Users },
    { id: 'api', label: 'Developer API', icon: KeyRound },
  ];

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
      {/* Editorial Top Studio Bar */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="max-w-[1680px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
          {/* Brand + Active Branch Selector */}
          <div className="flex items-center gap-4 min-w-0">
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-8 h-8 rounded-lg bg-stone-900 text-stone-50 flex items-center justify-center font-editorial font-semibold text-lg tracking-tight">
                V
              </div>
              <div className="leading-tight">
                <span className="font-editorial text-lg font-semibold tracking-tight text-stone-900">
                  VibeFolio
                </span>
                <span className="hidden sm:inline-block ml-2 text-[11px] font-medium px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 border border-stone-200">
                  {user ? 'Synced Workspace' : 'Interactive Playground'}
                </span>
              </div>
            </div>

            <div className="hidden md:flex items-center gap-1.5 pl-3 border-l border-stone-200 min-w-0">
              <GitBranch className="w-3.5 h-3.5 text-stone-500 shrink-0" />
              <select
                aria-label="Active resume branch"
                value={activeBranch.branchId}
                onChange={(e) => setActiveBranchId(e.target.value)}
                className="max-w-[180px] truncate text-xs font-medium bg-stone-100 hover:bg-stone-200/70 text-stone-800 rounded-md px-2 py-1 border border-stone-200 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
              >
                {branches.map((b) => (
                  <option key={b.branchId} value={b.branchId}>
                    {b.branchId} — {b.name} ({b.locale})
                  </option>
                ))}
              </select>
              <span className="text-[11px] font-code text-stone-500 px-1.5 py-0.5 rounded bg-stone-100 shrink-0">
                {activeBranch.locale}
              </span>
            </div>
          </div>

          {/* Primary Studio Tabs */}
          <nav aria-label="Workspace sections" className="hidden 2xl:flex items-center gap-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-stone-900 text-white shadow-xs'
                      : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{item.label}</span>
                  {item.badge && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isActive ? 'bg-white/20 text-white' : 'bg-stone-200/80 text-stone-700'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Actions: Save/Sync + Auth */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleSaveToCloud()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                hasUnsavedChanges
                  ? 'bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700'
                  : 'bg-white text-stone-700 border-stone-200 hover:bg-stone-100'
              }`}
            >
              {hasUnsavedChanges ? <Save className="w-3.5 h-3.5" /> : <Cloud className="w-3.5 h-3.5" />}
              <span>{user ? (hasUnsavedChanges ? 'Save Snapshot' : 'Synced') : 'Save to Cloud'}</span>
            </button>

            {authLoading ? (
              <span className="text-xs text-stone-400 px-2">...</span>
            ) : user ? (
              <div className="flex items-center gap-2 pl-2 border-l border-stone-200">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Profile'}
                    className="w-7 h-7 rounded-full border border-stone-200 object-cover"
                  />
                ) : (
                  <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-800 flex items-center justify-center text-xs font-semibold">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => signOutUser()}
                  title="Sign out"
                  className="inline-flex items-center gap-1 text-xs text-stone-600 hover:text-stone-900 px-2 py-1 rounded-md hover:bg-stone-100"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleSignIn()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-stone-900 text-white hover:bg-stone-800 transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in with Google</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile / Compact Secondary Tab Bar */}
        <div className="2xl:hidden border-t border-stone-200 px-3 py-1.5 flex items-center gap-1 overflow-x-auto bg-stone-50/80">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium whitespace-nowrap ${
                  isActive ? 'bg-stone-900 text-white' : 'text-stone-600 hover:bg-stone-200/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* Auth Error / Embedded Browser Fallback Banner */}
      {(authError || showBrowserSignInFallback) && (
        <div
          role="alert"
          className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2"
        >
          <span>
            {authError || 'Google Sign-In popups may be restricted inside embedded previews.'}
          </span>
          <div className="flex items-center gap-3">
            <a
              href={standaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline text-amber-950"
            >
              <span>Open in Browser to Sign In</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={() => {
                setAuthError(null);
                setShowBrowserSignInFallback(false);
              }}
              className="text-amber-700 hover:text-amber-950"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Subtle Toast Banner */}
      {saveToast && (
        <div className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-stone-900 text-stone-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium border border-stone-700">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* Main Split-Pane Studio Workspace */}
      <main className="flex-1 max-w-[1680px] w-full mx-auto grid grid-cols-1 lg:grid-cols-12 min-h-[calc(100vh-3.5rem)]">
        {/* Left Interactive Workbench */}
        <section className="lg:col-span-6 xl:col-span-6 border-r border-stone-200 bg-white overflow-y-auto p-4 sm:p-6">
          {!user && activeTab === 'editor' && (
            <div className="mb-4 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-stone-700">
                <BookOpen className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>
                  <strong>Studio Playground:</strong> Editing a multilingual English + CJK + Academic sample profile. Switch across all 20 Typst & LaTeX layouts live — sign in when ready to sync or share.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setActiveBranchId(activeBranchId === 'apac-bilingual-zh' ? 'main' : 'apac-bilingual-zh')
                }
                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-900 bg-indigo-50 px-2.5 py-1 rounded-md border border-indigo-200"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{activeBranchId === 'apac-bilingual-zh' ? 'Switch to EN Master' : 'Try CJK Branch'}</span>
              </button>
            </div>
          )}

          {activeTab === 'editor' && (
            <ProfileEditor
              profile={activeBranch.data}
              locale={activeBranch.locale}
              onChangeProfile={(next) => updateActiveBranch((prev) => ({ ...prev, data: next }))}
              onChangeLocale={(locale) => updateActiveBranch((prev) => ({ ...prev, locale }))}
              onImportProfile={handleImportProfile}
            />
          )}

          {activeTab === 'templates' && (
            <TemplateStudioPanel
              tokens={activeBranch.designTokens}
              onChangeTokens={(tokens: DesignTokens) =>
                updateActiveBranch((prev) => ({ ...prev, designTokens: tokens }))
              }
              activeTemplate={activeTemplate}
              builtinTemplates={ALL_PREDEFINED_TEMPLATES}
              customTemplates={myCustomTemplates}
              publicTemplates={publicCustomTemplates}
              currentUserUid={user?.uid}
              currentUserName={user?.displayName || undefined}
              onSelectTemplate={(templateId) =>
                updateActiveBranch((prev) => ({ ...prev, templateId }))
              }
              onSaveCustomTemplate={handleSaveCustomTemplate}
              onDeleteCustomTemplate={async (id) => {
                await deleteCustomTemplateDoc(id);
                showToast('Deleted custom template');
              }}
              onRequireSignIn={handleSignIn}
            />
          )}

          {activeTab === 'versioning' && (
            <VersioningPanel
              branches={branches}
              activeBranch={activeBranch}
              commits={commits}
              onSelectBranch={setActiveBranchId}
              onForkBranch={handleForkBranch}
              onCommitSnapshot={handleCommitSnapshot}
              onApplyPull={handleApplyPull}
              onDeleteBranch={handleDeleteBranch}
            />
          )}

          {activeTab === 'ai' && (
            <AiAssistantPanel
              masterProfile={mainBranch.data}
              activeProfile={activeBranch.data}
              onApplyParsedProfile={(parsed) =>
                handleImportProfile(parsed, 'Applied AI-parsed resume profile')
              }
              onApplyTailoredProfile={(tailored, commitMsg) =>
                handleImportProfile(tailored, commitMsg)
              }
              onApplyGuidedPatch={(patch) =>
                updateActiveBranch((prev) => ({
                  ...prev,
                  data: {
                    ...prev.data,
                    ...patch,
                    basics: patch.basics ? { ...prev.data.basics, ...patch.basics } : prev.data.basics,
                  },
                }))
              }
            />
          )}

          {activeTab === 'privacy' && (
            <VisibilitySharePanel
              branch={activeBranch}
              allTemplates={allTemplates}
              circles={circles}
              shareLinks={shareLinks}
              isAuthenticated={Boolean(user)}
              onUpdateVisibility={handleUpdateVisibility}
              onSaveCircle={async (circle) => {
                const signedUser = await ensureSignedIn();
                if (!signedUser) return;
                await saveCircle({ ...circle, ownerId: signedUser.uid });
                showToast(`Saved circle "${circle.name}"`);
              }}
              onDeleteCircle={async (circleId) => {
                await deleteCircleDoc(circleId);
                showToast('Deleted sharing circle');
              }}
              onCreateShareLink={handleCreateShareLink}
              onRevokeShareLink={async (id) => {
                await revokeShareLink(id);
                showToast('Share link revoked immediately');
              }}
              onRequireSignIn={handleSignIn}
            />
          )}

          {activeTab === 'social' && (
            <SocialAtprotoPanel
              user={user}
              publicProfiles={publicProfiles}
              myFollows={myFollows}
              myFollowers={myFollowers}
              circles={circles}
              activeBranch={activeBranch}
              customTemplates={allCustomTemplates}
              onFollow={async (targetUid) => {
                const signedUser = await ensureSignedIn();
                if (!signedUser) return;
                await followUser(signedUser.uid, targetUid);
                showToast('Following user');
              }}
              onUnfollow={async (targetUid) => {
                if (!user) return;
                await unfollowUser(user.uid, targetUid);
                showToast('Unfollowed user');
              }}
              onSaveCircle={async (circle) => {
                const signedUser = await ensureSignedIn();
                if (!signedUser) return;
                await saveCircle({ ...circle, ownerId: signedUser.uid });
                showToast(`Synced circle "${circle.name}"`);
              }}
              onUpdateMyProfile={async (extra) => {
                const signedUser = await ensureSignedIn();
                if (!signedUser) return;
                await upsertPublicProfile(signedUser, extra);
                const list = await listPublicProfiles().catch(() => publicProfiles);
                setPublicProfiles(list);
                showToast('Updated public profile');
              }}
              onRequireSignIn={handleSignIn}
            />
          )}

          {activeTab === 'api' && (
            <ApiTokensPanel
              isAuthenticated={Boolean(user)}
              onRequireSignIn={handleSignIn}
            />
          )}
        </section>

        {/* Right Live Typesetting & PDF Preview Pane */}
        <aside className="lg:col-span-6 xl:col-span-6 bg-stone-100/80 overflow-y-auto p-4 sm:p-5">
          <LivePreviewPane
            profile={activeBranch.data}
            tokens={activeBranch.designTokens}
            locale={activeBranch.locale}
            activeTemplate={activeTemplate}
            allTemplates={allTemplates}
            onSelectTemplate={(templateId) =>
              updateActiveBranch((prev) => ({ ...prev, templateId }))
            }
          />
          {cloudBootstrapped && user && (
            <p className="mt-3 text-[11px] text-stone-400 text-right">
              Workspace synced to {user.email}
            </p>
          )}
        </aside>
      </main>
    </div>
  );
}
