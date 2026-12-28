import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

import {
  DEFAULT_VISIBILITY_POLICY,
  type AudienceLevel,
  type PublicProfileCard,
  type RedactedShareResponse,
  type ResumeBranch,
  type ShareLink,
  type SharingCircle,
} from '../src/types/career.js';
import { sanitizeTemplateSource } from '../src/lib/texSanitizer.js';
import {
  buildAtprotoClientMetadata,
  fetchBlueskyMutuals,
  InvalidActorError,
  VIBEFOLIO_LEXICONS,
  type BlueskyMutualsResult,
} from './atproto.js';
import {
  redactAndAnonymizeProfile,
  redactProfileForAudience,
  type RedactionContext,
} from './redaction.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function resolveProjectRoot(): string {
  const candidates = [
    path.resolve(__dirname, '..'),
    path.resolve(__dirname, '..', '..'),
    process.cwd(),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'firebase-applet-config.json'))) {
      return candidate;
    }
  }
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return candidate;
    }
  }
  return path.resolve(__dirname, '..');
}

const rootDir = resolveProjectRoot();

interface FirebaseAppletConfig {
  projectId: string;
  firestoreDatabaseId: string;
}

function loadFirebaseAppletConfig(): FirebaseAppletConfig {
  const configPath = path.join(rootDir, 'firebase-applet-config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebaseAppletConfig>;
    return {
      projectId: parsed.projectId || process.env.GOOGLE_CLOUD_PROJECT || 'modular-beaker-btpdm',
      firestoreDatabaseId: parsed.firestoreDatabaseId || 'vibefolio-db',
    };
  } catch {
    return {
      projectId: process.env.GOOGLE_CLOUD_PROJECT || 'modular-beaker-btpdm',
      firestoreDatabaseId: process.env.FIRESTORE_DATABASE_ID || 'vibefolio-db',
    };
  }
}

export interface VerifiedViewer {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
}

export interface ShareViewerGrantRecord {
  shareId: string;
  ownerId: string;
  viewerUid: string;
  grantedAt: string;
  expiresAt: string;
}

export interface ServerStore {
  getShareLink(shareId: string): Promise<ShareLink | null>;
  getBranch(ownerId: string, branchId: string): Promise<ResumeBranch | null>;
  getPublicProfile(uid: string): Promise<PublicProfileCard | null>;
  hasFollowEdge(followerUid: string, targetUid: string): Promise<boolean>;
  getCirclesForOwner(ownerId: string): Promise<SharingCircle[]>;
  upsertShareGrant(grant: ShareViewerGrantRecord): Promise<void>;
}

export interface ServerDeps {
  verifyIdToken?: (idToken: string) => Promise<VerifiedViewer>;
  store?: ServerStore;
  fetchMutuals?: (actor: string) => Promise<BlueskyMutualsResult>;
  now?: () => Date;
  distDir?: string;
}

interface AuthenticatedRequest extends Request {
  viewer?: VerifiedViewer;
}

let cachedAdminApp: FirebaseAdminApp | null = null;
let cachedFirestore: Firestore | null = null;

function getOrInitFirebaseAdmin(): { adminApp: FirebaseAdminApp; db: Firestore } {
  const config = loadFirebaseAppletConfig();
  if (!cachedAdminApp) {
    const existing = getApps();
    cachedAdminApp =
      existing.length > 0
        ? existing[0]
        : initializeApp({
            projectId: config.projectId,
          });
  }
  if (!cachedFirestore) {
    cachedFirestore = getFirestore(cachedAdminApp, config.firestoreDatabaseId);
  }
  return { adminApp: cachedAdminApp, db: cachedFirestore };
}

function createFirestoreServerStore(): ServerStore {
  const getDb = () => getOrInitFirebaseAdmin().db;

  return {
    async getShareLink(shareId: string): Promise<ShareLink | null> {
      const snap = await getDb().collection('shareLinks').doc(shareId).get();
      if (!snap.exists) return null;
      return snap.data() as ShareLink;
    },

    async getBranch(ownerId: string, branchId: string): Promise<ResumeBranch | null> {
      const docId = `${ownerId}__${branchId}`;
      const snap = await getDb().collection('branches').doc(docId).get();
      if (!snap.exists) return null;
      return snap.data() as ResumeBranch;
    },

    async getPublicProfile(uid: string): Promise<PublicProfileCard | null> {
      const snap = await getDb().collection('publicProfiles').doc(uid).get();
      if (!snap.exists) return null;
      return snap.data() as PublicProfileCard;
    },

    async hasFollowEdge(followerUid: string, targetUid: string): Promise<boolean> {
      const edgeId = `${followerUid}__${targetUid}`;
      const snap = await getDb().collection('follows').doc(edgeId).get();
      return snap.exists;
    },

    async getCirclesForOwner(ownerId: string): Promise<SharingCircle[]> {
      const snap = await getDb()
        .collection('circles')
        .where('ownerId', '==', ownerId)
        .get();
      return snap.docs.map((doc) => doc.data() as SharingCircle);
    },

    async upsertShareGrant(grant: ShareViewerGrantRecord): Promise<void> {
      const grantId = `${grant.shareId}__${grant.viewerUid}`;
      await getDb().collection('shareGrants').doc(grantId).set(grant, { merge: true });
    },
  };
}

function createDefaultTokenVerifier(): (idToken: string) => Promise<VerifiedViewer> {
  return async (idToken: string): Promise<VerifiedViewer> => {
    const { adminApp } = getOrInitFirebaseAdmin();
    // Always verify cryptographic signature via Firebase Admin Auth SDK
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email,
      name: typeof decoded.name === 'string' ? decoded.name : undefined,
      picture: typeof decoded.picture === 'string' ? decoded.picture : undefined,
    };
  };
}

function getParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

function isSafeDocSegment(value: string): boolean {
  return Boolean(value && value.length <= 128 && !value.includes('/') && !value.includes('..'));
}

function deriveRequestOrigin(req: Request): string {
  const forwardedProtoRaw = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostRaw = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:8080')
    .split(',')[0]
    .trim();

  const host = hostRaw || 'localhost:8080';
  const isLoopback = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);

  let proto: 'http' | 'https';
  if (forwardedProtoRaw === 'https' || forwardedProtoRaw === 'http') {
    proto = forwardedProtoRaw;
  } else {
    proto = isLoopback ? 'http' : 'https';
  }

  return `${proto}://${host}`;
}

interface ViewerRelationship {
  isOwner: boolean;
  level: AudienceLevel;
  circleIds: string[];
}

async function computeViewerRelationship(
  store: ServerStore,
  ownerId: string,
  viewer: VerifiedViewer
): Promise<ViewerRelationship> {
  if (viewer.uid === ownerId) {
    return {
      isOwner: true,
      level: 'private',
      circleIds: [],
    };
  }

  const [viewerFollowsOwner, ownerFollowsViewer, ownerCircles, viewerPublicProfile] =
    await Promise.all([
      store.hasFollowEdge(viewer.uid, ownerId),
      store.hasFollowEdge(ownerId, viewer.uid),
      store.getCirclesForOwner(ownerId),
      store.getPublicProfile(viewer.uid),
    ]);

  let level: AudienceLevel = 'public';
  if (viewerFollowsOwner && ownerFollowsViewer) {
    level = 'mutuals';
  } else if (viewerFollowsOwner) {
    level = 'followers';
  }

  const viewerEmailLower = viewer.email?.trim().toLowerCase();
  const viewerDid = viewerPublicProfile?.atprotoDid?.trim();

  const circleIds: string[] = [];
  for (const circle of ownerCircles) {
    const inByUid = Array.isArray(circle.memberUids) && circle.memberUids.includes(viewer.uid);
    const inByEmail =
      Boolean(viewerEmailLower) &&
      Array.isArray(circle.memberEmails) &&
      circle.memberEmails.some((e) => e.trim().toLowerCase() === viewerEmailLower);
    const inByDid =
      Boolean(viewerDid) &&
      Array.isArray(circle.memberAtprotoDids) &&
      circle.memberAtprotoDids.includes(viewerDid!);

    if (inByUid || inByEmail || inByDid) {
      circleIds.push(circle.circleId);
    }
  }

  return {
    isOwner: false,
    level,
    circleIds,
  };
}

export function createApp(deps?: ServerDeps) {
  const app = express();
  const store: ServerStore = deps?.store ?? createFirestoreServerStore();
  const verifyIdToken = deps?.verifyIdToken ?? createDefaultTokenVerifier();
  const fetchMutuals = deps?.fetchMutuals ?? fetchBlueskyMutuals;
  const now = deps?.now ?? (() => new Date());
  const distDir = deps?.distDir ?? path.join(rootDir, 'dist');

  app.set('trust proxy', true);
  app.use(express.json({ limit: '2mb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // --- Firebase ID Token Authentication Middleware (LOCKED Q10) ---
  async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      res.status(401).json({
        error: 'Authentication required. Please sign in with Google.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (!token) {
      res.status(401).json({
        error: 'Missing Bearer token. Please sign in with Google.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    try {
      const verified = await verifyIdToken(token);
      if (!verified?.uid) {
        res.status(401).json({
          error: 'Invalid Firebase ID token.',
          code: 'INVALID_TOKEN',
        });
        return;
      }
      req.viewer = verified;
      next();
    } catch {
      res.status(401).json({
        error: 'Invalid or expired Firebase ID token.',
        code: 'INVALID_TOKEN',
      });
    }
  }

  // --- Health Check ---
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'vibefolio',
      timestamp: now().toISOString(),
    });
  });

  // --- ATProto OAuth Client Metadata (dynamic origin from proxy headers) ---
  const handleAtprotoClientMetadata = (req: Request, res: Response) => {
    const origin = deriveRequestOrigin(req);
    const metadata = buildAtprotoClientMetadata(origin, req.path);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(metadata);
  };

  app.get('/client-metadata.json', handleAtprotoClientMetadata);
  app.get('/.well-known/atproto-client-metadata.json', handleAtprotoClientMetadata);

  // --- ATProto Lexicon Schemas ---
  app.get('/api/atproto/lexicons', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({
      lexicons: VIBEFOLIO_LEXICONS,
    });
  });

  // --- ATProto Direct XRPC Bluesky Mutuals (Authenticated) ---
  app.get('/api/atproto/mutuals/:actor', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    const actor = getParam(req.params.actor);
    try {
      const result = await fetchMutuals(actor);
      res.setHeader('Cache-Control', 'no-store');
      res.json(result);
    } catch (err) {
      if (err instanceof InvalidActorError) {
        res.status(400).json({ error: err.message, code: 'INVALID_ACTOR' });
        return;
      }
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to fetch Bluesky mutuals',
        code: 'UPSTREAM_XRPC_ERROR',
      });
    }
  });

  // --- Server-Filtered Share Link Endpoint (LOCKED Q2 & Q10) ---
  app.get('/api/shares/:shareId', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const shareId = getParam(req.params.shareId);
    const viewer = req.viewer!;

    if (!isSafeDocSegment(shareId)) {
      res.status(400).json({ error: 'Invalid shareId.', code: 'INVALID_SHARE_ID' });
      return;
    }

    const shareLink = await store.getShareLink(shareId);
    if (!shareLink) {
      res.status(404).json({ error: 'Share link not found.', code: 'SHARE_NOT_FOUND' });
      return;
    }

    if (shareLink.revoked) {
      res.status(403).json({
        error: 'This share link has been revoked by the owner.',
        code: 'SHARE_REVOKED',
      });
      return;
    }

    const expiresMs = Date.parse(shareLink.expiresAt);
    const currentNow = now();
    if (!Number.isFinite(expiresMs) || expiresMs <= currentNow.getTime()) {
      res.status(410).json({
        error: 'This share link has expired.',
        code: 'SHARE_EXPIRED',
      });
      return;
    }

    // Verify audience & circle restrictions
    const relationship = await computeViewerRelationship(store, shareLink.ownerId, viewer);

    if (!relationship.isOwner) {
      if (shareLink.audienceTier === 'private') {
        res.status(403).json({
          error: 'This share link is restricted to the owner.',
          code: 'FORBIDDEN_AUDIENCE',
        });
        return;
      }

      if (
        shareLink.audienceTier === 'followers' &&
        relationship.level !== 'followers' &&
        relationship.level !== 'mutuals'
      ) {
        res.status(403).json({
          error: 'This share link is restricted to followers.',
          code: 'FORBIDDEN_AUDIENCE',
        });
        return;
      }

      if (shareLink.audienceTier === 'mutuals' && relationship.level !== 'mutuals') {
        res.status(403).json({
          error: 'This share link is restricted to mutual followers.',
          code: 'FORBIDDEN_AUDIENCE',
        });
        return;
      }

      if (shareLink.audienceTier === 'circles') {
        const allowed = shareLink.allowedCircleIds ?? [];
        const hasCircleAccess =
          allowed.length > 0 && relationship.circleIds.some((cid) => allowed.includes(cid));
        if (!hasCircleAccess) {
          res.status(403).json({
            error: 'You are not a member of an authorized sharing circle for this link.',
            code: 'FORBIDDEN_CIRCLE',
          });
          return;
        }
      }
    }

    const branch = await store.getBranch(shareLink.ownerId, shareLink.branchId);
    if (!branch) {
      res.status(404).json({
        error: 'Target resume branch no longer exists.',
        code: 'BRANCH_NOT_FOUND',
      });
      return;
    }

    // Build redaction context scoped strictly to the share link's audience tier
    const grantedCircleIds =
      shareLink.audienceTier === 'circles'
        ? relationship.isOwner
          ? [...(shareLink.allowedCircleIds ?? [])]
          : relationship.circleIds.filter((cid) => (shareLink.allowedCircleIds ?? []).includes(cid))
        : [];

    const redactionContext: RedactionContext = {
      isOwner: shareLink.audienceTier === 'private' && relationship.isOwner,
      viewerLevel: shareLink.audienceTier,
      viewerCircleIds: grantedCircleIds,
    };

    const policy = branch.visibility ?? DEFAULT_VISIBILITY_POLICY;
    const { profile, redactionSummary } = redactAndAnonymizeProfile(
      branch.data,
      policy,
      redactionContext,
      {
        blindReview: Boolean(shareLink.blindReview),
        maskOrganizations: Boolean(shareLink.maskOrganizations),
      }
    );

    // Upsert server-owned viewer grant so Firestore Rules allow live review comments
    await store.upsertShareGrant({
      shareId: shareLink.shareId,
      ownerId: shareLink.ownerId,
      viewerUid: viewer.uid,
      grantedAt: currentNow.toISOString(),
      expiresAt: shareLink.expiresAt,
    });

    const ownerPublic = shareLink.blindReview
      ? null
      : await store.getPublicProfile(shareLink.ownerId);

    const payload: RedactedShareResponse = {
      shareId: shareLink.shareId,
      ownerId: shareLink.ownerId,
      ownerDisplayName: shareLink.blindReview
        ? '[Candidate]'
        : ownerPublic?.displayName || profile.basics.name || 'VibeFolio Member',
      label: shareLink.label,
      templateId: shareLink.templateId || branch.templateId,
      locale: branch.locale,
      designTokens: branch.designTokens,
      blindReview: Boolean(shareLink.blindReview),
      maskOrganizations: Boolean(shareLink.maskOrganizations),
      expiresAt: shareLink.expiresAt,
      profile,
      redactionSummary,
    };

    res.json(payload);
  });

  // --- Server-Filtered Cross-User Profile Branch Endpoint (LOCKED Q2) ---
  app.get(
    '/api/profiles/:targetUid/:branchId',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const targetUid = getParam(req.params.targetUid);
      const branchId = getParam(req.params.branchId);
      const viewer = req.viewer!;

      if (!isSafeDocSegment(targetUid) || !isSafeDocSegment(branchId)) {
        res.status(400).json({ error: 'Invalid targetUid or branchId.', code: 'INVALID_PARAMS' });
        return;
      }

      const branch = await store.getBranch(targetUid, branchId);
      if (!branch) {
        res.status(404).json({ error: 'Profile branch not found.', code: 'BRANCH_NOT_FOUND' });
        return;
      }

      const [relationship, ownerPublic] = await Promise.all([
        computeViewerRelationship(store, targetUid, viewer),
        store.getPublicProfile(targetUid),
      ]);

      const policy = branch.visibility ?? DEFAULT_VISIBILITY_POLICY;
      const { profile, redactionSummary } = redactProfileForAudience(branch.data, policy, {
        isOwner: relationship.isOwner,
        viewerLevel: relationship.level,
        viewerCircleIds: relationship.circleIds,
      });

      res.json({
        ownerId: targetUid,
        ownerDisplayName: ownerPublic?.displayName || profile.basics.name || 'VibeFolio Member',
        branchId: branch.branchId,
        branchName: branch.name,
        templateId: branch.templateId,
        locale: branch.locale,
        designTokens: branch.designTokens,
        viewerRelationship: {
          isOwner: relationship.isOwner,
          level: relationship.level,
          circleIds: relationship.circleIds,
        },
        profile,
        redactionSummary,
      });
    }
  );

  // --- Server-Side Custom Template Sanitizer Endpoint ---
  app.post('/api/templates/validate', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = req.body as { engine?: unknown; sourceCode?: unknown } | undefined;
    const engine = body?.engine;
    const sourceCode = body?.sourceCode;

    if (engine !== 'latex' && engine !== 'typst') {
      res.status(400).json({
        error: 'Invalid engine: expected "latex" or "typst".',
        code: 'INVALID_ENGINE',
      });
      return;
    }

    if (typeof sourceCode !== 'string') {
      res.status(400).json({
        error: 'Invalid sourceCode: expected a string.',
        code: 'INVALID_SOURCE',
      });
      return;
    }

    const result = sanitizeTemplateSource(engine, sourceCode);
    res.json({
      safe: result.safe,
      findings: result.findings,
    });
  });

  // --- Return JSON 404 for unknown /api/* paths ---
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  // --- Static Frontend Assets & SPA Fallback ---
  if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
  }

  app.get(/.*/, (_req, res) => {
    const indexPath = path.join(distDir, 'index.html');
    if (fs.existsSync(indexPath)) {
      res.sendFile(indexPath);
      return;
    }
    res.status(404).json({ error: 'Frontend bundle not built yet.' });
  });

  // --- Safe JSON Error Handler ---
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled server error:', err instanceof Error ? err.message : String(err));
    if (res.headersSent) return;
    res.status(500).json({
      error: 'Internal server error.',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}

if (process.argv[1] && process.argv[1].endsWith('server.js')) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  const app = createApp();
  app.listen(port, host, () => {
    console.log(`VibeFolio server listening at http://localhost:${port}`);
  });
}
