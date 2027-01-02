import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ExternalLink,
  FileUp,
  GitBranch,
  GitFork,
  History,
  LayoutTemplate,
  LogIn,
  LogOut,
  MoreHorizontal,
  Palette,
  Save,
  Settings,
  Share2,
  Sparkles,
} from 'lucide-react';
import {
  auth,
  isEmbeddedIframe,
  normalizeLocalhostForAuth,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';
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
import { AppLink, useRouter, type SettingsSection, type SharesSubRoute } from './lib/router';
import type {
  BranchCommit,
  CareerProfile,
  DesignTokens,
  FollowEdge,
  LocaleCode,
  PublicProfileCard,
  ResumeBranch,
  ShareLink,
  SharingCircle,
  TemplateDefinition,
  VisibilityPolicy,
} from './types/career';
import { AppShell } from './components/layout/AppShell';
import { Drawer, Modal } from './components/layout/Drawer';
import { ResumesHubPage, type HubImportApplyPayload } from './components/hub/ResumesHubPage';
import { ProfileEditor } from './components/studio/ProfileEditor';
import { LivePreviewPane } from './components/studio/LivePreviewPane';
import { VersioningPanel } from './components/studio/VersioningPanel';
import { AiAssistantPanel } from './components/studio/AiAssistantPanel';
import { DesignTokensPanel, TemplateStudioPanel } from './components/social/TemplateStudioPanel';
import {
  QuickShareModalContent,
  VisibilitySharePanel,
} from './components/social/VisibilitySharePanel';
import { ShareViewerPage } from './components/social/ShareViewerPage';
import { SocialAtprotoPanel } from './components/social/SocialAtprotoPanel';
import { SettingsPage } from './components/social/SettingsPage';

type EditorDrawerType = 'style' | 'history' | 'ai' | null;

const LOCALE_SHORT_LABEL: Record<LocaleCode, string> = {
  en: 'EN',
  'zh-Hans': '简中',
  'zh-Hant': '繁中',
  ja: '日本語',
  ko: '한국어',
};

function slugifyBranch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export default function App() {
  const { route, navigate } = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showBrowserSignInFallback, setShowBrowserSignInFallback] = useState(false);

  // Local Playground / synced Studio state
  const initialPlayground = useMemo(() => createInitialStudioState('playground'), []);
  const [branches, setBranches] = useState<ResumeBranch[]>(initialPlayground.branches);
  const [commits, setCommits] = useState<BranchCommit[]>(initialPlayground.commits);
  const [activeBranchId, setActiveBranchId] = useState<string>('main');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [cloudBootstrapped, setCloudBootstrapped] = useState(false);

  // Editor-scoped UI overlay state
  const [activeDrawer, setActiveDrawer] = useState<EditorDrawerType>(null);
  const [styleInitialSection, setStyleInitialSection] = useState<'language' | undefined>(undefined);
  const [quickShareBranchId, setQuickShareBranchId] = useState<string | null>(null);
  const [editorImportExportOpen, setEditorImportExportOpen] = useState(false);
  const [mobileEditorPane, setMobileEditorPane] = useState<'edit' | 'preview'>('edit');
  const [branchDropdownOpen, setBranchDropdownOpen] = useState(false);
  const [editorOverflowOpen, setEditorOverflowOpen] = useState(false);

  // Editor inline Fork modal state (triggered from Studio Branch Switcher)
  const [editorForkModalOpen, setEditorForkModalOpen] = useState(false);
  const [editorForkName, setEditorForkName] = useState('');
  const [editorForkSlug, setEditorForkSlug] = useState('');
  const [editorForkSlugEdited, setEditorForkSlugEdited] = useState(false);
  const [editorForkDesc, setEditorForkDesc] = useState('');
  const [editorForkError, setEditorForkError] = useState<string | null>(null);

  const branchMenuRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuRef = useRef<HTMLDivElement | null>(null);

  // Authenticated collections
  const [circles, setCircles] = useState<SharingCircle[]>([]);
  const [shareLinks, setShareLinks] = useState<ShareLink[]>([]);
  const [myCustomTemplates, setMyCustomTemplates] = useState<TemplateDefinition[]>([]);
  const [publicCustomTemplates, setPublicCustomTemplates] = useState<TemplateDefinition[]>([]);
  const [publicProfiles, setPublicProfiles] = useState<PublicProfileCard[]>([]);
  const [myFollows, setMyFollows] = useState<FollowEdge[]>([]);
  const [myFollowers, setMyFollowers] = useState<FollowEdge[]>([]);

  useEffect(() => {
    normalizeLocalhostForAuth();
  }, []);

  const showToast = useCallback((msg: string) => {
    setSaveToast(msg);
    window.setTimeout(() => {
      setSaveToast((curr) => (curr === msg ? null : curr));
    }, 3500);
  }, []);

  // Auth listener & strictly authenticated subscriptions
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

      upsertPublicProfile(nextUser).catch((err) => console.error(err));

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

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    showToast('Signed out');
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

  const myPublicCard = useMemo(
    () => (user ? publicProfiles.find((p) => p.uid === user.uid) : undefined),
    [publicProfiles, user]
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

  // Deep-link sync between `/editor/:branchId` and `activeBranchId`
  useEffect(() => {
    if (route.name !== 'editor') return;

    if (route.branchId) {
      const exists = branches.some((b) => b.branchId === route.branchId);
      if (exists) {
        if (activeBranchId !== route.branchId) {
          setActiveBranchId(route.branchId);
        }
        return;
      }
      // Wait for user's branches to load before normalizing an unknown slug
      if (user && !cloudBootstrapped) return;
      navigate(`/editor/${encodeURIComponent(activeBranch.branchId)}`, { replace: true });
      return;
    }

    navigate(`/editor/${encodeURIComponent(activeBranch.branchId)}`, { replace: true });
  }, [route, branches, activeBranchId, activeBranch.branchId, user, cloudBootstrapped, navigate]);

  // Close editor-scoped drawers/popovers when leaving `/editor`
  useEffect(() => {
    if (route.name !== 'editor') {
      setActiveDrawer(null);
      setBranchDropdownOpen(false);
      setEditorOverflowOpen(false);
      setEditorImportExportOpen(false);
    }
  }, [route.name]);

  // Sync semantic document.title per screen
  useEffect(() => {
    if (typeof document === 'undefined') return;
    switch (route.name) {
      case 'hub':
        document.title = 'Resumes — VibeFolio';
        break;
      case 'editor':
        document.title = `${activeBranch.name} — VibeFolio Editor`;
        break;
      case 'templates':
        document.title = 'Templates — VibeFolio';
        break;
      case 'template-studio':
        document.title = 'Template Code Studio — VibeFolio';
        break;
      case 'shares':
        document.title = 'Sharing & Privacy — VibeFolio';
        break;
      case 'community':
        document.title = 'Community — VibeFolio';
        break;
      case 'settings':
        document.title = 'Settings — VibeFolio';
        break;
      case 'share-viewer':
        document.title = 'Protected Resume Share — VibeFolio';
        break;
    }
  }, [route.name, activeBranch.name]);

  // Close Studio top-bar popovers on outside click or Escape
  useEffect(() => {
    if (!branchDropdownOpen && !editorOverflowOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (branchDropdownOpen && branchMenuRef.current && !branchMenuRef.current.contains(target)) {
        setBranchDropdownOpen(false);
      }
      if (
        editorOverflowOpen &&
        overflowMenuRef.current &&
        !overflowMenuRef.current.contains(target)
      ) {
        setEditorOverflowOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setBranchDropdownOpen(false);
        setEditorOverflowOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [branchDropdownOpen, editorOverflowOpen]);

  // Local mutation helper for active branch
  const updateActiveBranch = useCallback(
    (updater: (prev: ResumeBranch) => ResumeBranch) => {
      setBranches((prev) =>
        prev.map((b) => (b.branchId === activeBranch.branchId ? updater(b) : b))
      );
      setHasUnsavedChanges(true);
    },
    [activeBranch.branchId]
  );

  // Persist active branch + snapshot (prompts Google Sign-In on first save)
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
      showToast(`Saved "${commit.message}"`);
    },
    [activeBranch, ensureSignedIn, mainBranch, showToast]
  );

  // Global Cmd/Ctrl + S shortcut inside `/editor/*`
  useEffect(() => {
    if (route.name !== 'editor') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveToCloud();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [route.name, handleSaveToCloud]);

  const handleForkBranch = useCallback(
    async (
      source: ResumeBranch,
      slug: string,
      name: string,
      desc: string,
      localeOverride?: LocaleCode
    ): Promise<string | null> => {
      const ownerId = auth.currentUser?.uid || source.ownerId;
      const { branch: rawForked, commit: rawCommit } = forkBranch(
        { ...source, ownerId },
        slug,
        name,
        desc
      );
      const forked: ResumeBranch = localeOverride
        ? { ...rawForked, locale: localeOverride }
        : rawForked;
      const commit: BranchCommit = localeOverride
        ? { ...rawCommit, locale: localeOverride }
        : rawCommit;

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
      showToast(`Created branch "${forked.branchId}" from ${source.branchId}`);
      return forked.branchId;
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
      showToast(`Snapshot "${commit.message}" saved locally — sign in to save to your account`);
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
      if (activeBranchId === branchId) {
        setActiveBranchId('main');
        if (route.name === 'editor') {
          navigate('/editor/main', { replace: true });
        }
      }
      showToast(`Deleted branch "${branchId}"`);
    },
    [activeBranchId, navigate, route.name, showToast]
  );

  const handleImportProfile = useCallback(
    (nextProfile: CareerProfile, commitMsg: string) => {
      updateActiveBranch((prev) => ({ ...prev, data: nextProfile }));
      showToast(commitMsg);
    },
    [showToast, updateActiveBranch]
  );

  const handleApplyHubImport = useCallback(
    async (payload: HubImportApplyPayload) => {
      if (payload.mode === 'existing') {
        const targetExists = branches.some((b) => b.branchId === payload.branchId);
        const resolvedId = targetExists ? payload.branchId : mainBranch.branchId;
        setBranches((prev) =>
          prev.map((b) =>
            b.branchId === resolvedId
              ? { ...b, data: payload.profile, updatedAt: new Date().toISOString() }
              : b
          )
        );
        setActiveBranchId(resolvedId);
        setHasUnsavedChanges(true);
        showToast(payload.commitMsg);
        navigate(`/editor/${encodeURIComponent(resolvedId)}`);
        return;
      }

      const source =
        branches.find((b) => b.branchId === payload.sourceBranchId) ?? mainBranch;
      const ownerId = auth.currentUser?.uid || source.ownerId;
      const { branch: rawForked, commit: rawCommit } = forkBranch(
        { ...source, ownerId },
        payload.slug,
        payload.name,
        payload.commitMsg
      );
      const forked: ResumeBranch = { ...rawForked, data: payload.profile };
      const commit: BranchCommit = {
        ...rawCommit,
        message: payload.commitMsg,
        data: payload.profile,
      };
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

      showToast(payload.commitMsg);
      navigate(`/editor/${encodeURIComponent(forked.branchId)}`);
    },
    [branches, mainBranch, navigate, showToast]
  );

  const handleForkTailoredProfile = useCallback(
    (tailored: CareerProfile, commitMsg: string) => {
      const baseSlug = `${activeBranch.branchId}-tailored`;
      let slug = baseSlug;
      let counter = 2;
      while (branches.some((b) => b.branchId === slug)) {
        slug = `${baseSlug}-${counter}`;
        counter += 1;
      }
      const ownerId = auth.currentUser?.uid || activeBranch.ownerId;
      const { branch: rawForked, commit: rawCommit } = forkBranch(
        { ...activeBranch, ownerId },
        slug,
        `${activeBranch.name} (Tailored)`,
        commitMsg
      );
      const forked: ResumeBranch = { ...rawForked, data: tailored };
      const commit: BranchCommit = { ...rawCommit, message: commitMsg, data: tailored };

      setBranches((prev) => [...prev, forked]);
      setCommits((prev) => [commit, ...prev]);
      setActiveBranchId(forked.branchId);
      setHasUnsavedChanges(true);
      setActiveDrawer(null);

      if (auth.currentUser) {
        const uid = auth.currentUser.uid;
        void saveBranch({ ...activeBranch, ownerId: uid })
          .then(() => saveBranch(forked))
          .then(() => saveCommit(commit))
          .then(() => setHasUnsavedChanges(false))
          .catch((err) => console.error(err));
      }

      showToast(`Forked tailored branch "${forked.branchId}"`);
      navigate(`/editor/${encodeURIComponent(forked.branchId)}`);
    },
    [activeBranch, branches, navigate, showToast]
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
        showToast('Visibility policy saved');
      }
    },
    [activeBranch, showToast, updateActiveBranch]
  );

  // CRITICAL FIX (critic #34): Always sync target branch matching `link.branchId`, NOT blindly `activeBranch`!
  const handleCreateShareLink = useCallback(
    async (link: ShareLink) => {
      const signedUser = await ensureSignedIn();
      if (!signedUser) return;
      const targetBranch = branches.find((b) => b.branchId === link.branchId) ?? activeBranch;
      await saveBranch({
        ...targetBranch,
        ownerId: signedUser.uid,
        updatedAt: new Date().toISOString(),
      });
      await saveShareLink({ ...link, ownerId: signedUser.uid });
      showToast(`Created share link "${link.label}"`);
    },
    [activeBranch, branches, ensureSignedIn, showToast]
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
      showToast(`Saved template "${owned.name}"`);
    },
    [ensureSignedIn, publicCustomTemplates, showToast]
  );

  const handleSaveCircle = useCallback(
    async (circle: SharingCircle) => {
      const signedUser = await ensureSignedIn();
      if (!signedUser) return;
      await saveCircle({ ...circle, ownerId: signedUser.uid });
      showToast(`Saved circle "${circle.name}"`);
    },
    [ensureSignedIn, showToast]
  );

  const handleUpdateMyProfile = useCallback(
    async (extra: Partial<PublicProfileCard>) => {
      const signedUser = await ensureSignedIn();
      if (!signedUser) return;
      await upsertPublicProfile(signedUser, extra);
      const list = await listPublicProfiles().catch(() => publicProfiles);
      setPublicProfiles(list);
      showToast('Updated public profile');
    },
    [ensureSignedIn, publicProfiles, showToast]
  );

  const handleEditorForkSubmit = async () => {
    setEditorForkError(null);
    const cleanName = editorForkName.trim();
    const cleanSlug = slugifyBranch(editorForkSlug || cleanName);
    if (!cleanName) {
      setEditorForkError('Please enter a title for the new branch.');
      return;
    }
    if (!cleanSlug || cleanSlug === 'main') {
      setEditorForkError('Branch slug must be a valid identifier other than "main".');
      return;
    }
    if (branches.some((b) => b.branchId === cleanSlug)) {
      setEditorForkError(`A branch named "${cleanSlug}" already exists.`);
      return;
    }
    try {
      const createdId = await handleForkBranch(
        activeBranch,
        cleanSlug,
        cleanName,
        editorForkDesc.trim()
      );
      setEditorForkModalOpen(false);
      if (createdId) {
        navigate(`/editor/${encodeURIComponent(createdId)}`);
      }
    } catch (err: unknown) {
      setEditorForkError(err instanceof Error ? err.message : 'Unable to create branch.');
    }
  };

  const quickShareBranch = useMemo(
    () =>
      quickShareBranchId
        ? branches.find((b) => b.branchId === quickShareBranchId) ?? activeBranch
        : null,
    [quickShareBranchId, branches, activeBranch]
  );

  const standaloneUrl = typeof window !== 'undefined' ? window.location.href : '/';

  // 1. Standalone Protected Share Review Route (`/s/:shareId`) — Google Sign-In strictly enforced
  if (route.name === 'share-viewer') {
    return (
      <ShareViewerPage
        shareId={route.shareId}
        user={user}
        authLoading={authLoading}
        onSignIn={async () => {
          await handleSignIn();
        }}
        onBackToStudio={() => navigate('/')}
      />
    );
  }

  // 2. Standalone Template Code Studio (`/templates/studio` & `/templates/studio/:templateId`)
  if (route.name === 'template-studio') {
    return (
      <div className="min-h-screen flex flex-col bg-stone-50 text-stone-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-[#3730A3] focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
        >
          Skip to main content
        </a>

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
                className="text-amber-800 hover:text-amber-950 font-medium"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main id="main-content" className="flex-1">
          <TemplateStudioPanel
            mode="studio"
            initialTemplateId={route.templateId}
            activeBranchName={activeBranch.name}
            activeProfile={activeBranch.data}
            locale={activeBranch.locale}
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
            onSelectTemplate={(templateId) => {
              updateActiveBranch((prev) => ({ ...prev, templateId }));
              showToast('Applied template to active resume');
            }}
            onSaveCustomTemplate={handleSaveCustomTemplate}
            onDeleteCustomTemplate={async (id) => {
              await deleteCustomTemplateDoc(id);
              showToast('Deleted custom template');
              navigate('/templates');
            }}
            onRequireSignIn={handleSignIn}
            onNavigate={navigate}
          />
        </main>

        {saveToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-4 z-50 flex items-center gap-2 bg-stone-900 text-stone-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium border border-stone-700 vf-animate-fade"
          >
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{saveToast}</span>
          </div>
        )}
      </div>
    );
  }

  // 3. Focused Document Studio (`/editor` & `/editor/:branchId`) — ONLY route with 50/50 PDF Split Pane
  if (route.name === 'editor') {
    const showPrimarySave = !user || hasUnsavedChanges;

    return (
      <div className="h-screen flex flex-col overflow-hidden bg-stone-50 text-stone-900">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-[#3730A3] focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
        >
          Skip to main content
        </a>

        {/* Minimal 56px Studio Top Bar (<= 6 right controls on desktop) */}
        <header className="shrink-0 h-14 bg-white border-b border-stone-200 px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
          {/* Left Cluster: Back to Resumes + Joined Branch/Language Pill (sibling buttons) */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <AppLink
              to="/"
              aria-label="Back to Resumes"
              className="inline-flex items-center gap-1.5 h-8 px-2 rounded-md text-[13px] font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Resumes</span>
            </AppLink>

            <div className="h-4 w-px bg-stone-200 shrink-0" aria-hidden="true" />

            {/* Joined Branch Switcher + 1-Click Locale Badge (strictly sibling <button>s) */}
            <div ref={branchMenuRef} className="relative min-w-0">
              <div className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 divide-x divide-stone-200 max-w-full">
                <button
                  type="button"
                  onClick={() => {
                    setEditorOverflowOpen(false);
                    setBranchDropdownOpen((prev) => !prev);
                  }}
                  aria-expanded={branchDropdownOpen}
                  aria-haspopup="menu"
                  aria-label="Switch resume branch"
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-stone-800 hover:bg-stone-100 rounded-l-lg transition-colors min-w-0"
                >
                  <GitBranch className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                  <span className="max-w-[115px] sm:max-w-[165px] lg:max-w-[200px] truncate">
                    {activeBranch.name}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-stone-500 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBranchDropdownOpen(false);
                    setStyleInitialSection('language');
                    setActiveDrawer('style');
                  }}
                  aria-label="Document language — open Style settings"
                  title="Document language — click to change in Style"
                  className="inline-flex items-center h-8 px-2 text-[11px] font-semibold text-stone-700 hover:text-[#3730A3] hover:bg-indigo-50/70 rounded-r-lg transition-colors shrink-0"
                >
                  {LOCALE_SHORT_LABEL[activeBranch.locale]}
                </button>
              </div>

              {branchDropdownOpen && (
                <div
                  role="menu"
                  className="absolute left-0 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white shadow-xl py-1.5 z-50"
                >
                  <p className="px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500">
                    Resume Branches
                  </p>
                  <div className="max-h-64 overflow-y-auto">
                    {branches.map((branch) => {
                      const isCurrent = branch.branchId === activeBranch.branchId;
                      return (
                        <button
                          key={branch.branchId}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setBranchDropdownOpen(false);
                            setActiveBranchId(branch.branchId);
                            navigate(`/editor/${encodeURIComponent(branch.branchId)}`);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-left transition-colors ${
                            isCurrent ? 'bg-indigo-50/70' : 'hover:bg-stone-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-stone-900 truncate">
                              {branch.name}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-stone-500">
                              <span className="font-code truncate">{branch.branchId}</span>
                              <span>·</span>
                              <span>{LOCALE_SHORT_LABEL[branch.locale]}</span>
                            </p>
                          </div>
                          {isCurrent && <Check className="w-3.5 h-3.5 text-[#3730A3] shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-1 pt-1 border-t border-stone-100">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setBranchDropdownOpen(false);
                        setEditorForkName('');
                        setEditorForkSlug('');
                        setEditorForkSlugEdited(false);
                        setEditorForkDesc('');
                        setEditorForkError(null);
                        setEditorForkModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-[#3730A3] hover:bg-indigo-50/60 text-left"
                    >
                      <GitFork className="w-3.5 h-3.5" />
                      <span>Fork new branch…</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Cluster: strictly <= 6 visible controls on desktop; Save + ⋯ on mobile */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Desktop Contextual Drawer Triggers (3 items) */}
            <button
              type="button"
              onClick={() => {
                setStyleInitialSection(undefined);
                setActiveDrawer((curr) => (curr === 'style' ? null : 'style'));
              }}
              aria-expanded={activeDrawer === 'style'}
              className={`hidden lg:inline-flex items-center gap-1.5 h-8 px-2 xl:px-2.5 rounded-md text-xs font-medium transition-colors ${
                activeDrawer === 'style'
                  ? 'bg-indigo-50 text-[#3730A3] border border-indigo-200'
                  : 'text-stone-700 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Style</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer((curr) => (curr === 'history' ? null : 'history'))}
              aria-expanded={activeDrawer === 'history'}
              className={`hidden lg:inline-flex items-center gap-1.5 h-8 px-2 xl:px-2.5 rounded-md text-xs font-medium transition-colors ${
                activeDrawer === 'history'
                  ? 'bg-indigo-50 text-[#3730A3] border border-indigo-200'
                  : 'text-stone-700 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>History</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawer((curr) => (curr === 'ai' ? null : 'ai'))}
              aria-expanded={activeDrawer === 'ai'}
              className={`hidden lg:inline-flex items-center gap-1.5 h-8 px-2 xl:px-2.5 rounded-md text-xs font-medium transition-colors ${
                activeDrawer === 'ai'
                  ? 'bg-indigo-50 text-[#3730A3] border border-indigo-200'
                  : 'text-stone-700 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI</span>
            </button>

            {/* Control 4 (desktop): Share */}
            <button
              type="button"
              onClick={() => setQuickShareBranchId(activeBranch.branchId)}
              className="hidden lg:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-medium border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 transition-colors"
            >
              <Share2 className="w-3.5 h-3.5 text-stone-600" />
              <span>Share</span>
            </button>

            {/* Control 5: Single Primary CTA — Save */}
            <button
              type="button"
              onClick={() => void handleSaveToCloud()}
              title="Save snapshot (Cmd/Ctrl+S)"
              className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs font-medium transition-colors ${
                showPrimarySave
                  ? 'bg-[#3730A3] hover:bg-[#312E81] text-white'
                  : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-100'
              }`}
            >
              {showPrimarySave ? (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Save</span>
                  {hasUnsavedChanges && (
                    <span
                      aria-label="Unsaved changes"
                      className="w-1.5 h-1.5 rounded-full bg-indigo-200"
                    />
                  )}
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Saved</span>
                </>
              )}
            </button>

            {/* Control 6: ⋯ Overflow Menu */}
            <div ref={overflowMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  setBranchDropdownOpen(false);
                  setEditorOverflowOpen((prev) => !prev);
                }}
                aria-expanded={editorOverflowOpen}
                aria-haspopup="menu"
                aria-label="More studio actions"
                className="inline-flex items-center justify-center w-8 h-8 rounded-md text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {editorOverflowOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-1.5 w-60 rounded-xl border border-stone-200 bg-white shadow-xl py-1.5 z-50"
                >
                  {/* Mobile-only Tools group */}
                  <div className="lg:hidden pb-1 mb-1 border-b border-stone-100">
                    <p className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500">
                      Tools
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        setActiveDrawer('style');
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <Palette className="w-3.5 h-3.5 text-stone-500" />
                      <span>Style &amp; Language</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        setActiveDrawer('history');
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <History className="w-3.5 h-3.5 text-stone-500" />
                      <span>History &amp; Diff</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        setActiveDrawer('ai');
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-stone-500" />
                      <span>AI Assistant</span>
                    </button>
                  </div>

                  {/* Document group */}
                  <div className="pb-1 mb-1 border-b border-stone-100">
                    <p className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500">
                      Document
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        setQuickShareBranchId(activeBranch.branchId);
                      }}
                      className="lg:hidden w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <Share2 className="w-3.5 h-3.5 text-stone-500" />
                      <span>Share Link</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        setMobileEditorPane('edit');
                        setEditorImportExportOpen(true);
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <FileUp className="w-3.5 h-3.5 text-stone-500" />
                      <span>Import / Export JSON &amp; BibTeX</span>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        navigate('/templates');
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <LayoutTemplate className="w-3.5 h-3.5 text-stone-500" />
                      <span>Template Gallery</span>
                    </button>
                  </div>

                  {/* Account group */}
                  <div>
                    <p className="px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-500">
                      Account
                    </p>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setEditorOverflowOpen(false);
                        navigate('/settings/ai');
                      }}
                      className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                    >
                      <Settings className="w-3.5 h-3.5 text-stone-500" />
                      <span>Settings &amp; API</span>
                    </button>
                    {user ? (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setEditorOverflowOpen(false);
                          void handleSignOut();
                        }}
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-stone-700 hover:bg-stone-50 text-left"
                      >
                        <LogOut className="w-3.5 h-3.5 text-stone-500" />
                        <span className="truncate">
                          Sign out ({user.displayName?.split(' ')[0] || user.email})
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setEditorOverflowOpen(false);
                          void handleSignIn();
                        }}
                        className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-[#3730A3] font-medium hover:bg-indigo-50/60 text-left"
                      >
                        <LogIn className="w-3.5 h-3.5" />
                        <span>Sign in with Google</span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Auth Error / Embedded Browser Fallback Banner */}
        {(authError || showBrowserSignInFallback) && (
          <div
            role="alert"
            className="shrink-0 bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2"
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
                className="text-amber-800 hover:text-amber-950 font-medium"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Mobile / Tablet Segmented Edit | Preview Switcher (< 1024px) */}
        <div className="lg:hidden shrink-0 border-b border-stone-200 bg-white px-3 py-2">
          <div
            role="tablist"
            aria-label="Editor view"
            className="grid grid-cols-2 rounded-lg bg-stone-100 p-1 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mobileEditorPane === 'edit'}
              onClick={() => setMobileEditorPane('edit')}
              className={`min-h-9 rounded-md text-xs font-medium transition-colors ${
                mobileEditorPane === 'edit'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Edit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mobileEditorPane === 'preview'}
              onClick={() => setMobileEditorPane('preview')}
              className={`min-h-9 rounded-md text-xs font-medium transition-colors ${
                mobileEditorPane === 'preview'
                  ? 'bg-white text-stone-900 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              Preview
            </button>
          </div>
        </div>

        {/* 50/50 Live Typesetting Split Workspace */}
        <main
          id="main-content"
          className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12"
        >
          {/* Left Editorial Content Workbench */}
          <section
            aria-label="Resume editor"
            className={`${
              mobileEditorPane === 'edit' ? 'block' : 'hidden'
            } lg:block lg:col-span-6 h-full min-h-0 overflow-y-auto bg-white lg:border-r border-stone-200`}
          >
            <ProfileEditor
              key={activeBranch.branchId}
              profile={activeBranch.data}
              locale={activeBranch.locale}
              onChangeProfile={(next) => updateActiveBranch((prev) => ({ ...prev, data: next }))}
              onImportProfile={handleImportProfile}
              importExportModalOpen={editorImportExportOpen}
              onCloseImportExportModal={() => setEditorImportExportOpen(false)}
            />
          </section>

          {/* Right Live PDF Paper Stage */}
          <aside
            aria-label="Live document preview"
            className={`${
              mobileEditorPane === 'preview' ? 'block' : 'hidden'
            } lg:block lg:col-span-6 h-full min-h-0 overflow-y-auto bg-[#F2F1EE]`}
          >
            <LivePreviewPane
              profile={activeBranch.data}
              tokens={activeBranch.designTokens}
              locale={activeBranch.locale}
              activeTemplate={activeTemplate}
              allTemplates={allTemplates}
              onSelectTemplate={(templateId) =>
                updateActiveBranch((prev) => ({ ...prev, templateId }))
              }
              onOpenTemplateGallery={() => navigate('/templates')}
              onOpenCacheSettings={() => navigate('/settings/ai')}
            />
          </aside>
        </main>

        {/* Tier 2 Contextual Drawers */}
        <Drawer
          open={activeDrawer === 'style'}
          title="Style & Language"
          subtitle="Adjust document language, typography, color palette, spacing, and section order."
          width="md"
          onClose={() => {
            setActiveDrawer(null);
            setStyleInitialSection(undefined);
          }}
        >
          <DesignTokensPanel
            tokens={activeBranch.designTokens}
            locale={activeBranch.locale}
            profile={activeBranch.data}
            activeTemplate={activeTemplate}
            initialSection={styleInitialSection}
            onChangeTokens={(tokens: DesignTokens) =>
              updateActiveBranch((prev) => ({ ...prev, designTokens: tokens }))
            }
            onChangeLocale={(locale: LocaleCode) =>
              updateActiveBranch((prev) => ({ ...prev, locale }))
            }
            onNavigate={(path) => {
              setActiveDrawer(null);
              setStyleInitialSection(undefined);
              navigate(path);
            }}
          />
        </Drawer>

        <Drawer
          open={activeDrawer === 'history'}
          title="History & Diff"
          subtitle="Record named snapshots, inspect changes, or cherry-pick updates from your master profile."
          width="lg"
          onClose={() => setActiveDrawer(null)}
        >
          <VersioningPanel
            branches={branches}
            activeBranch={activeBranch}
            commits={commits}
            onSelectBranch={(id) => {
              setActiveBranchId(id);
              navigate(`/editor/${encodeURIComponent(id)}`);
            }}
            onForkBranch={(src, slug, name, desc) => {
              void handleForkBranch(src, slug, name, desc).then((createdId) => {
                if (createdId) {
                  setActiveDrawer(null);
                  navigate(`/editor/${encodeURIComponent(createdId)}`);
                }
              });
            }}
            onCommitSnapshot={handleCommitSnapshot}
            onApplyPull={handleApplyPull}
            onDeleteBranch={handleDeleteBranch}
            drawerMode={true}
          />
        </Drawer>

        <Drawer
          open={activeDrawer === 'ai'}
          title="AI Assistant"
          subtitle="Tailor to a job description with grounded provenance, import a resume, or get guided feedback."
          width="lg"
          onClose={() => setActiveDrawer(null)}
        >
          <AiAssistantPanel
            masterProfile={mainBranch.data}
            activeProfile={activeBranch.data}
            onApplyParsedProfile={(parsed) =>
              handleImportProfile(parsed, 'Applied AI-parsed resume profile')
            }
            onApplyTailoredProfile={(tailored, commitMsg) =>
              handleImportProfile(tailored, commitMsg)
            }
            onForkTailoredProfile={handleForkTailoredProfile}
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
            initialMode="tailor"
            onOpenAiSettings={() => {
              setActiveDrawer(null);
              navigate('/settings/ai');
            }}
          />
        </Drawer>

        {/* Quick Share Modal */}
        <Modal
          open={Boolean(quickShareBranch)}
          title="Create Share Link"
          subtitle="Generate a signed-in protected link with optional expiry and blind-review anonymization."
          maxWidth="md"
          onClose={() => setQuickShareBranchId(null)}
        >
          {quickShareBranch && (
            <QuickShareModalContent
              branch={quickShareBranch}
              branches={branches}
              allTemplates={allTemplates}
              circles={circles}
              isAuthenticated={Boolean(user)}
              onCreateShareLink={handleCreateShareLink}
              onRequireSignIn={handleSignIn}
              onClose={() => setQuickShareBranchId(null)}
              onOpenVisibilitySettings={() => {
                setQuickShareBranchId(null);
                navigate('/shares/visibility');
              }}
            />
          )}
        </Modal>

        {/* Fork Branch Modal triggered from Studio Branch Switcher */}
        <Modal
          open={editorForkModalOpen}
          title="Fork Resume Branch"
          subtitle={`Create a tailored copy from "${activeBranch.name}" without altering it.`}
          maxWidth="md"
          onClose={() => setEditorForkModalOpen(false)}
        >
          <div className="space-y-4">
            {editorForkError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                {editorForkError}
              </div>
            )}

            <div>
              <label
                htmlFor="studio-fork-name"
                className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
              >
                Branch Title
              </label>
              <input
                id="studio-fork-name"
                type="text"
                value={editorForkName}
                onChange={(e) => {
                  const val = e.target.value;
                  setEditorForkName(val);
                  if (!editorForkSlugEdited) {
                    setEditorForkSlug(slugifyBranch(val));
                  }
                }}
                placeholder="e.g. ML Infrastructure — Spring 2027"
                className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div>
              <label
                htmlFor="studio-fork-slug"
                className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
              >
                Branch Slug
              </label>
              <input
                id="studio-fork-slug"
                type="text"
                value={editorForkSlug}
                onChange={(e) => {
                  setEditorForkSlugEdited(true);
                  setEditorForkSlug(e.target.value);
                }}
                placeholder="ml-infra-2027"
                className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 font-code text-xs text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div>
              <label
                htmlFor="studio-fork-desc"
                className="block text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 mb-1.5"
              >
                Short Note (optional)
              </label>
              <input
                id="studio-fork-desc"
                type="text"
                value={editorForkDesc}
                onChange={(e) => setEditorForkDesc(e.target.value)}
                placeholder="Focused on systems & inference benchmarks"
                className="w-full h-9 rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900 placeholder:text-stone-400"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-stone-100">
              <button
                type="button"
                onClick={() => setEditorForkModalOpen(false)}
                className="h-9 px-3.5 rounded-md text-[13px] font-medium border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleEditorForkSubmit()}
                className="h-9 px-4 rounded-md text-[13px] font-medium bg-[#3730A3] hover:bg-[#312E81] text-white transition-colors"
              >
                Create Branch
              </button>
            </div>
          </div>
        </Modal>

        {/* Polite Status Toast */}
        {saveToast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 right-4 z-50 flex items-center gap-2 bg-stone-900 text-stone-50 px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium border border-stone-700 vf-animate-fade"
          >
            <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{saveToast}</span>
          </div>
        )}
      </div>
    );
  }

  // 4. Full-Width Multi-Screen Workspace inside Calm 56px Global AppShell
  return (
    <AppShell
      route={route}
      user={user}
      authLoading={authLoading}
      authError={authError}
      showBrowserSignInFallback={showBrowserSignInFallback}
      onDismissAuthBanner={() => {
        setAuthError(null);
        setShowBrowserSignInFallback(false);
      }}
      onSignIn={handleSignIn}
      onSignOut={handleSignOut}
      toast={saveToast}
    >
      {route.name === 'hub' && (
        <ResumesHubPage
          user={user}
          branches={branches}
          shareLinks={shareLinks}
          allTemplates={allTemplates}
          onForkBranch={handleForkBranch}
          onDeleteBranch={handleDeleteBranch}
          onQuickShare={(branchId) => setQuickShareBranchId(branchId)}
          onApplyImportedProfile={handleApplyHubImport}
          onNavigate={navigate}
          renderAiImportPane={({ onApplyParsed }) => (
            <AiAssistantPanel
              masterProfile={mainBranch.data}
              activeProfile={activeBranch.data}
              onApplyParsedProfile={onApplyParsed}
              onApplyTailoredProfile={() => undefined}
              onApplyGuidedPatch={() => undefined}
              initialMode="import"
              allowedModes={['import']}
              onOpenAiSettings={() => navigate('/settings/ai')}
            />
          )}
        />
      )}

      {route.name === 'templates' && (
        <TemplateStudioPanel
          mode="gallery"
          activeBranchName={activeBranch.name}
          activeProfile={activeBranch.data}
          locale={activeBranch.locale}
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
          onSelectTemplate={(templateId) => {
            updateActiveBranch((prev) => ({ ...prev, templateId }));
            showToast(`Applied template to "${activeBranch.name}"`);
          }}
          onSaveCustomTemplate={handleSaveCustomTemplate}
          onDeleteCustomTemplate={async (id) => {
            await deleteCustomTemplateDoc(id);
            showToast('Deleted custom template');
          }}
          onRequireSignIn={handleSignIn}
          onNavigate={navigate}
        />
      )}

      {route.name === 'shares' && (
        <VisibilitySharePanel
          branches={branches}
          branch={activeBranch}
          onSelectBranch={setActiveBranchId}
          activeSubRoute={route.subRoute}
          onChangeSubRoute={(sub: SharesSubRoute) =>
            navigate(sub === 'links' ? '/shares' : `/shares/${sub}`)
          }
          allTemplates={allTemplates}
          circles={circles}
          shareLinks={shareLinks}
          isAuthenticated={Boolean(user)}
          onUpdateVisibility={handleUpdateVisibility}
          onSaveCircle={handleSaveCircle}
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
          onNavigate={navigate}
        />
      )}

      {route.name === 'community' && (
        <SocialAtprotoPanel
          user={user}
          publicProfiles={publicProfiles}
          myFollows={myFollows}
          myFollowers={myFollowers}
          activeBranchLabel={activeBranch.data.basics.label}
          onFollow={async (targetUid) => {
            const signedUser = await ensureSignedIn();
            if (!signedUser) return;
            await followUser(signedUser.uid, targetUid);
            showToast('Following member');
          }}
          onUnfollow={async (targetUid) => {
            if (!user) return;
            await unfollowUser(user.uid, targetUid);
            showToast('Unfollowed member');
          }}
          onUpdateMyProfile={handleUpdateMyProfile}
          onRequireSignIn={handleSignIn}
          onNavigate={navigate}
        />
      )}

      {route.name === 'settings' && (
        <SettingsPage
          activeSection={route.section}
          onChangeSection={(section: SettingsSection) => navigate(`/settings/${section}`)}
          user={user}
          myPublicCard={myPublicCard}
          circles={circles}
          activeBranch={activeBranch}
          customTemplates={allCustomTemplates}
          onSaveCircle={handleSaveCircle}
          onUpdateMyProfile={handleUpdateMyProfile}
          onRequireSignIn={handleSignIn}
        />
      )}

      {/* Quick Share Modal for Hub `⋯ → Quick Share` */}
      <Modal
        open={Boolean(quickShareBranch)}
        title="Create Share Link"
        subtitle="Generate a signed-in protected link with optional expiry and blind-review anonymization."
        maxWidth="md"
        onClose={() => setQuickShareBranchId(null)}
      >
        {quickShareBranch && (
          <QuickShareModalContent
            branch={quickShareBranch}
            branches={branches}
            allTemplates={allTemplates}
            circles={circles}
            isAuthenticated={Boolean(user)}
            onCreateShareLink={handleCreateShareLink}
            onRequireSignIn={handleSignIn}
            onClose={() => setQuickShareBranchId(null)}
            onOpenVisibilitySettings={() => {
              setQuickShareBranchId(null);
              navigate('/shares/visibility');
            }}
          />
        )}
      </Modal>
    </AppShell>
  );
}
