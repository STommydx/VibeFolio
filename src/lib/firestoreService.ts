import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  BranchCommit,
  FollowEdge,
  PublicProfileCard,
  RedactedShareResponse,
  ResumeBranch,
  ReviewComment,
  SanitizerFinding,
  ShareLink,
  SharingCircle,
  TemplateDefinition,
} from '../types/career';
import {
  RedactedShareResponseSchema,
} from '../schemas/career';
import {
  BlueskyMutualsResponseSchema,
  RedactedUserProfileResponseSchema,
  ValidateTemplateResponseSchema,
} from '../schemas/openapi';

function stripUndefined<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in with Google required.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

// --- Public Profiles (Non-PII discovery; verified ATProto DIDs live in server-owned verifiedAtprotoLinks) ---

export async function upsertPublicProfile(user: User, extra?: Partial<PublicProfileCard>): Promise<void> {
  const now = new Date().toISOString();
  const handle =
    extra?.handle ||
    (user.email
      ? (user.email.split('@')[0] ?? '').replace(/[^a-zA-Z0-9._-]/g, '')
      : user.uid.slice(0, 12)) ||
    user.uid.slice(0, 12);
  const payload = stripUndefined({
    uid: user.uid,
    displayName: extra?.displayName || user.displayName || 'VibeFolio Member',
    handle,
    photoURL: extra?.photoURL || user.photoURL || '',
    headline: extra?.headline || '',
    bio: extra?.bio || '',
    atprotoHandle: extra?.atprotoHandle || '',
    publicBranchId: extra?.publicBranchId || 'main',
    updatedAt: now,
  });
  try {
    await setDoc(doc(db, 'publicProfiles', user.uid), payload, { merge: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicProfiles/${user.uid}`);
  }
}

export async function listPublicProfiles(): Promise<PublicProfileCard[]> {
  try {
    const snap = await getDocs(collection(db, 'publicProfiles'));
    return snap.docs.map((d) => d.data() as PublicProfileCard);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'publicProfiles');
  }
}

// --- Owner-Only Branches & Commits ---

export async function saveBranch(branch: ResumeBranch): Promise<void> {
  const docId = `${branch.ownerId}__${branch.branchId}`;
  const payload = stripUndefined({ ...branch, docId });
  try {
    await setDoc(doc(db, 'branches', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `branches/${docId}`);
  }
}

export async function deleteBranchDoc(ownerId: string, branchId: string): Promise<void> {
  const docId = `${ownerId}__${branchId}`;
  try {
    await deleteDoc(doc(db, 'branches', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `branches/${docId}`);
  }
}

export function subscribeOwnerBranches(
  ownerId: string,
  onData: (branches: ResumeBranch[]) => void
): Unsubscribe {
  const q = query(collection(db, 'branches'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as ResumeBranch)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'branches')
  );
}

export async function saveCommit(commit: BranchCommit): Promise<void> {
  try {
    await setDoc(doc(db, 'commits', commit.commitId), stripUndefined(commit));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `commits/${commit.commitId}`);
  }
}

export function subscribeOwnerCommits(
  ownerId: string,
  onData: (commits: BranchCommit[]) => void
): Unsubscribe {
  const q = query(collection(db, 'commits'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as BranchCommit);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'commits')
  );
}

// --- Sharing Circles ---

export async function saveCircle(circle: SharingCircle): Promise<void> {
  try {
    await setDoc(doc(db, 'circles', circle.circleId), stripUndefined(circle));
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `circles/${circle.circleId}`);
  }
}

export async function deleteCircleDoc(circleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'circles', circleId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `circles/${circleId}`);
  }
}

export function subscribeOwnerCircles(
  ownerId: string,
  onData: (circles: SharingCircle[]) => void
): Unsubscribe {
  const q = query(collection(db, 'circles'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as SharingCircle)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'circles')
  );
}

// --- Share Links ---

export async function saveShareLink(link: ShareLink): Promise<void> {
  const expiresDate = new Date(link.expiresAt);
  const payload = {
    ...stripUndefined(link),
    expiresAtTs: Timestamp.fromDate(Number.isFinite(expiresDate.getTime()) ? expiresDate : new Date()),
  };
  try {
    await setDoc(doc(db, 'shareLinks', link.shareId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shareLinks/${link.shareId}`);
  }
}

export async function revokeShareLink(shareId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'shareLinks', shareId), { revoked: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shareLinks/${shareId}`);
  }
}

export function subscribeOwnerShareLinks(
  ownerId: string,
  onData: (links: ShareLink[]) => void
): Unsubscribe {
  const q = query(collection(db, 'shareLinks'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ShareLink);
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(list);
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'shareLinks')
  );
}

// --- Server-Filtered Share & Cross-User Profile Views (Cloud Run API) ---

export async function fetchRedactedShare(shareId: string): Promise<RedactedShareResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/shares/${encodeURIComponent(shareId)}`, { headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Failed to load share link (${res.status})`);
  }
  return RedactedShareResponseSchema.parse(body);
}

export async function fetchRedactedUserProfile(
  targetUid: string,
  branchId = 'main'
): Promise<RedactedShareResponse> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/profiles/${encodeURIComponent(targetUid)}/${encodeURIComponent(branchId)}`,
    { headers }
  );
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Failed to load user profile (${res.status})`);
  }
  const parsed = RedactedUserProfileResponseSchema.parse(body);
  return {
    shareId: `profile:${parsed.ownerId}:${parsed.branchId}`,
    ownerId: parsed.ownerId,
    ownerDisplayName: parsed.ownerDisplayName,
    label: parsed.branchName,
    templateId: parsed.templateId,
    locale: parsed.locale,
    designTokens: parsed.designTokens,
    blindReview: false,
    maskOrganizations: false,
    expiresAt: '',
    profile: parsed.profile,
    redactionSummary: parsed.redactionSummary,
  };
}

export async function validateTemplateServerSide(
  engine: 'latex' | 'typst',
  sourceCode: string
): Promise<{ safe: boolean; findings: SanitizerFinding[] }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/templates/validate', {
    method: 'POST',
    headers,
    body: JSON.stringify({ engine, sourceCode }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Template validation failed (${res.status})`);
  }
  return ValidateTemplateResponseSchema.parse(body);
}

// --- Live Review Comments (Firestore real-time sync gated by ShareViewerGrant or ShareLink owner) ---

export function subscribeShareComments(
  shareId: string,
  onData: (comments: ReviewComment[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'shareComments'), where('shareId', '==', shareId));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => d.data() as ReviewComment);
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      onData(list);
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, 'shareComments');
    }
  );
}

export async function postReviewComment(comment: ReviewComment): Promise<void> {
  try {
    await setDoc(doc(db, 'shareComments', comment.commentId), stripUndefined(comment));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `shareComments/${comment.commentId}`);
  }
}

export async function toggleResolveComment(commentId: string, resolved: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'shareComments', commentId), { resolved });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `shareComments/${commentId}`);
  }
}

// --- Custom Templates Community Gallery (writes strictly sanitized server-side via Cloud Run API) ---

export async function saveCustomTemplate(template: TemplateDefinition): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/templates', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      templateId: template.id,
      authorName: template.authorName || 'VibeFolio Member',
      name: template.name,
      description: template.description,
      engine: template.engine,
      archetype: template.archetype,
      sourceCode: template.customSource || '',
      defaultTokens: template.defaultTokens || {},
      isPublic: Boolean(template.isPublic),
      forkedFrom: template.forkedFrom,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Failed to save custom template (${res.status})`);
  }
}

export async function deleteCustomTemplateDoc(templateId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customTemplates', templateId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customTemplates/${templateId}`);
  }
}

export async function listPublicCustomTemplates(): Promise<TemplateDefinition[]> {
  try {
    const q = query(collection(db, 'customTemplates'), where('isPublic', '==', true));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapCustomTemplateDoc(d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customTemplates');
  }
}

export function subscribeOwnerCustomTemplates(
  ownerId: string,
  onData: (templates: TemplateDefinition[]) => void
): Unsubscribe {
  const q = query(collection(db, 'customTemplates'), where('ownerId', '==', ownerId));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => mapCustomTemplateDoc(d.data()))),
    (err) => handleFirestoreError(err, OperationType.LIST, 'customTemplates')
  );
}

function mapCustomTemplateDoc(raw: Record<string, unknown>): TemplateDefinition {
  return {
    id: String(raw.templateId || ''),
    name: String(raw.name || 'Custom Template'),
    engine: raw.engine === 'latex' ? 'latex' : 'typst',
    archetype: (raw.archetype as TemplateDefinition['archetype']) || 'classic-single',
    description: String(raw.description || ''),
    tags: ['Custom', raw.engine === 'latex' ? 'LaTeX' : 'Typst'],
    supportsCjk: true,
    isCustom: true,
    ownerId: String(raw.ownerId || ''),
    authorName: String(raw.authorName || ''),
    isPublic: Boolean(raw.isPublic),
    forkedFrom: raw.forkedFrom ? String(raw.forkedFrom) : undefined,
    defaultTokens: (raw.defaultTokens as TemplateDefinition['defaultTokens']) || undefined,
    customSource: String(raw.sourceCode || ''),
  };
}

// --- Follows ---

export async function followUser(followerUid: string, targetUid: string): Promise<void> {
  const edgeId = `${followerUid}__${targetUid}`;
  const edge: FollowEdge = {
    followerUid,
    targetUid,
    createdAt: new Date().toISOString(),
  };
  try {
    await setDoc(doc(db, 'follows', edgeId), edge);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `follows/${edgeId}`);
  }
}

export async function unfollowUser(followerUid: string, targetUid: string): Promise<void> {
  const edgeId = `${followerUid}__${targetUid}`;
  try {
    await deleteDoc(doc(db, 'follows', edgeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `follows/${edgeId}`);
  }
}

export function subscribeMyFollows(
  uid: string,
  onData: (edges: FollowEdge[]) => void
): Unsubscribe {
  const q = query(collection(db, 'follows'), where('followerUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as FollowEdge)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
  );
}

export function subscribeMyFollowers(
  uid: string,
  onData: (edges: FollowEdge[]) => void
): Unsubscribe {
  const q = query(collection(db, 'follows'), where('targetUid', '==', uid));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as FollowEdge)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'follows')
  );
}

// --- ATProto / Bluesky Direct XRPC Bridge Helpers ---

export async function fetchBlueskyMutualsViaApi(actor: string): Promise<{
  actor: string;
  mutuals: Array<{ did: string; handle: string; displayName?: string }>;
  followCount: number;
  followerCount: number;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/atproto/mutuals/${encodeURIComponent(actor)}`, { headers });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.error || `Failed to fetch Bluesky mutuals (${res.status})`);
  }
  const parsed = BlueskyMutualsResponseSchema.parse(body);
  return {
    actor: parsed.actor,
    mutuals: parsed.mutuals,
    followCount: parsed.followsCount,
    followerCount: parsed.followersCount,
  };
}

export async function fetchAtprotoClientMetadata(): Promise<Record<string, unknown>> {
  const res = await fetch('/client-metadata.json');
  if (!res.ok) throw new Error('Failed to load ATProto client-metadata.json');
  return res.json();
}

export async function publishRecordToAtprotoPds(params: {
  pdsUrl: string;
  accessJwt: string;
  did: string;
  collection: 'app.vibefolio.profile' | 'app.vibefolio.template';
  rkey: string;
  record: Record<string, unknown>;
}): Promise<{ uri: string; cid: string }> {
  const endpoint = `${params.pdsUrl.replace(/\/+$/, '')}/xrpc/com.atproto.repo.putRecord`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.accessJwt}`,
    },
    body: JSON.stringify({
      repo: params.did,
      collection: params.collection,
      rkey: params.rkey,
      record: {
        $type: params.collection,
        ...params.record,
      },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(body.message || body.error || `PDS putRecord failed (${res.status})`);
  }
  return { uri: String(body.uri || ''), cid: String(body.cid || '') };
}
