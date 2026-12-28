import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getApps, initializeApp, type App as FirebaseAdminApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';

import {
  DEFAULT_VISIBILITY_POLICY,
  type AudienceLevel,
  type BranchCommit,
  type PublicProfileCard,
  type RedactedShareResponse,
  type ResumeBranch,
  type ShareLink,
  type SharingCircle,
} from '../src/types/career.js';
import {
  buildOpenApiDocument,
  HealthResponseSchema,
  SaveCustomTemplateRequestSchema,
  ValidateTemplateRequestSchema,
  type ApiTokenScope,
  type StoredCustomTemplateRecord,
} from '../src/schemas/openapi.js';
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
import {
  hashApiToken,
  hasRequiredScope,
  isPersonalAccessToken,
  isTokenActive,
  PAT_PREFIX,
  type StoredApiTokenRecord,
} from './tokens.js';
import { registerV1Routes } from './v1Routes.js';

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

export interface AuthenticatedViewer extends VerifiedViewer {
  authMethod: 'firebase' | 'pat';
  scopes?: ApiTokenScope[];
  tokenId?: string;
}

export interface ShareViewerGrantRecord {
  shareId: string;
  ownerId: string;
  viewerUid: string;
  grantedAt: string;
  expiresAt: string;
}

export type { StoredApiTokenRecord, StoredCustomTemplateRecord };

export interface ServerStore {
  getShareLink(shareId: string): Promise<ShareLink | null>;
  getBranch(ownerId: string, branchId: string): Promise<ResumeBranch | null>;
  getPublicProfile(uid: string): Promise<PublicProfileCard | null>;
  getVerifiedAtprotoDid?(uid: string): Promise<string | null>;
  hasFollowEdge(followerUid: string, targetUid: string): Promise<boolean>;
  getCirclesForOwner(ownerId: string): Promise<SharingCircle[]>;
  upsertShareGrant(grant: ShareViewerGrantRecord): Promise<void>;
  getCustomTemplate?(templateId: string): Promise<StoredCustomTemplateRecord | null>;
  saveCustomTemplate?(record: StoredCustomTemplateRecord): Promise<void>;
  getApiTokenByHash?(tokenHash: string): Promise<StoredApiTokenRecord | null>;
  listApiTokensForOwner?(ownerId: string): Promise<StoredApiTokenRecord[]>;
  createApiToken?(record: StoredApiTokenRecord): Promise<void>;
  revokeApiToken?(
    tokenId: string,
    ownerId: string
  ): Promise<'revoked' | 'not_found' | 'forbidden'>;
  touchApiTokenLastUsed?(tokenId: string, usedAt: string): Promise<void>;
  listBranchesForOwner?(ownerId: string): Promise<ResumeBranch[]>;
  saveBranch?(branch: ResumeBranch): Promise<void>;
  deleteBranch?(ownerId: string, branchId: string): Promise<void>;
  saveCommit?(commit: BranchCommit): Promise<void>;
  listCommitsForBranch?(ownerId: string, branchId: string): Promise<BranchCommit[]>;
  listShareLinksForOwner?(ownerId: string): Promise<ShareLink[]>;
  createShareLink?(link: ShareLink): Promise<void>;
  revokeShareLink?(shareId: string): Promise<void>;
}

export interface ServerDeps {
  verifyIdToken?: (idToken: string) => Promise<VerifiedViewer>;
  store?: ServerStore;
  fetchMutuals?: (actor: string) => Promise<BlueskyMutualsResult>;
  now?: () => Date;
  distDir?: string;
}

export interface AuthenticatedRequest extends Request {
  viewer?: AuthenticatedViewer;
}

let cachedAdminApp: FirebaseAdminApp | null = null;
let cachedFirestore: Firestore | null = null;

function getOrInitFirebaseAdmin(): { adminApp: FirebaseAdminApp; db: Firestore } {
  const config = loadFirebaseAppletConfig();
  if (!cachedAdminApp) {
    const existing = getApps();
    cachedAdminApp =
      existing[0] ??
      initializeApp({
        projectId: config.projectId,
      });
  }
  const adminApp = cachedAdminApp;
  if (!cachedFirestore) {
    cachedFirestore = getFirestore(adminApp, config.firestoreDatabaseId);
  }
  return { adminApp, db: cachedFirestore };
}

function normalizeFirestoreShareLink(raw: Record<string, unknown>): ShareLink {
  const { expiresAtTs: _ignoredTs, ...rest } = raw;
  return rest as unknown as ShareLink;
}

function createFirestoreServerStore(): ServerStore {
  const getDb = () => getOrInitFirebaseAdmin().db;

  return {
    async getShareLink(shareId: string): Promise<ShareLink | null> {
      const snap = await getDb().collection('shareLinks').doc(shareId).get();
      if (!snap.exists) return null;
      return normalizeFirestoreShareLink(snap.data() as Record<string, unknown>);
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

    async getVerifiedAtprotoDid(uid: string): Promise<string | null> {
      const snap = await getDb().collection('verifiedAtprotoLinks').doc(uid).get();
      if (!snap.exists) return null;
      const data = snap.data() as { did?: unknown } | undefined;
      return typeof data?.did === 'string' && data.did.startsWith('did:') ? data.did : null;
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
      const expiresDate = new Date(grant.expiresAt);
      const expiresAtTs = Number.isFinite(expiresDate.getTime())
        ? Timestamp.fromDate(expiresDate)
        : Timestamp.now();
      await getDb()
        .collection('shareGrants')
        .doc(grantId)
        .set({ ...grant, expiresAtTs }, { merge: true });
    },

    async getCustomTemplate(templateId: string): Promise<StoredCustomTemplateRecord | null> {
      const snap = await getDb().collection('customTemplates').doc(templateId).get();
      if (!snap.exists) return null;
      return snap.data() as StoredCustomTemplateRecord;
    },

    async saveCustomTemplate(record: StoredCustomTemplateRecord): Promise<void> {
      const clean = JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
      await getDb().collection('customTemplates').doc(record.templateId).set(clean);
    },

    async getApiTokenByHash(tokenHash: string): Promise<StoredApiTokenRecord | null> {
      const snap = await getDb()
        .collection('apiTokens')
        .where('tokenHash', '==', tokenHash)
        .limit(1)
        .get();
      const doc = snap.docs[0];
      if (!doc) return null;
      return doc.data() as StoredApiTokenRecord;
    },

    async listApiTokensForOwner(ownerId: string): Promise<StoredApiTokenRecord[]> {
      const snap = await getDb()
        .collection('apiTokens')
        .where('ownerId', '==', ownerId)
        .get();
      return snap.docs.map((doc) => doc.data() as StoredApiTokenRecord);
    },

    async createApiToken(record: StoredApiTokenRecord): Promise<void> {
      const clean = JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
      await getDb().collection('apiTokens').doc(record.tokenId).set(clean);
    },

    async revokeApiToken(
      tokenId: string,
      ownerId: string
    ): Promise<'revoked' | 'not_found' | 'forbidden'> {
      const ref = getDb().collection('apiTokens').doc(tokenId);
      const snap = await ref.get();
      if (!snap.exists) return 'not_found';
      const data = snap.data() as StoredApiTokenRecord;
      if (data.ownerId !== ownerId) return 'forbidden';
      if (!data.revoked) {
        await ref.update({ revoked: true });
      }
      return 'revoked';
    },

    async touchApiTokenLastUsed(tokenId: string, usedAt: string): Promise<void> {
      await getDb().collection('apiTokens').doc(tokenId).update({ lastUsedAt: usedAt });
    },

    async listBranchesForOwner(ownerId: string): Promise<ResumeBranch[]> {
      const snap = await getDb()
        .collection('branches')
        .where('ownerId', '==', ownerId)
        .get();
      return snap.docs.map((doc) => doc.data() as ResumeBranch);
    },

    async saveBranch(branch: ResumeBranch): Promise<void> {
      const docId = `${branch.ownerId}__${branch.branchId}`;
      const clean = JSON.parse(JSON.stringify({ ...branch, docId })) as Record<string, unknown>;
      await getDb().collection('branches').doc(docId).set(clean);
    },

    async deleteBranch(ownerId: string, branchId: string): Promise<void> {
      const docId = `${ownerId}__${branchId}`;
      await getDb().collection('branches').doc(docId).delete();
    },

    async saveCommit(commit: BranchCommit): Promise<void> {
      const clean = JSON.parse(JSON.stringify(commit)) as Record<string, unknown>;
      await getDb().collection('commits').doc(commit.commitId).set(clean);
    },

    async listCommitsForBranch(ownerId: string, branchId: string): Promise<BranchCommit[]> {
      const snap = await getDb()
        .collection('commits')
        .where('ownerId', '==', ownerId)
        .get();
      return snap.docs
        .map((doc) => doc.data() as BranchCommit)
        .filter((commit) => commit.branchId === branchId);
    },

    async listShareLinksForOwner(ownerId: string): Promise<ShareLink[]> {
      const snap = await getDb()
        .collection('shareLinks')
        .where('ownerId', '==', ownerId)
        .get();
      return snap.docs.map((doc) =>
        normalizeFirestoreShareLink(doc.data() as Record<string, unknown>)
      );
    },

    async createShareLink(link: ShareLink): Promise<void> {
      const expiresDate = new Date(link.expiresAt);
      const expiresAtTs = Number.isFinite(expiresDate.getTime())
        ? Timestamp.fromDate(expiresDate)
        : Timestamp.now();
      const clean = JSON.parse(JSON.stringify(link)) as Record<string, unknown>;
      await getDb()
        .collection('shareLinks')
        .doc(link.shareId)
        .set({ ...clean, expiresAtTs });
    },

    async revokeShareLink(shareId: string): Promise<void> {
      await getDb().collection('shareLinks').doc(shareId).update({ revoked: true });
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
  return Boolean(
    value &&
      value.length <= 128 &&
      /^[a-zA-Z0-9._-]+$/.test(value) &&
      !value.includes('..')
  );
}

function deriveRequestOrigin(req: Request): string {
  const forwardedProtoRaw = (String(req.headers['x-forwarded-proto'] || '').split(',')[0] ?? '')
    .trim()
    .toLowerCase();
  const hostRaw = (
    String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost:8080').split(',')[0] ?? ''
  ).trim();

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

  // Only trust server-verified ATProto DID links (never client-writable publicProfiles.atprotoDid)
  const [viewerFollowsOwner, ownerFollowsViewer, ownerCircles, verifiedViewerDid] =
    await Promise.all([
      store.hasFollowEdge(viewer.uid, ownerId),
      store.hasFollowEdge(ownerId, viewer.uid),
      store.getCirclesForOwner(ownerId),
      store.getVerifiedAtprotoDid ? store.getVerifiedAtprotoDid(viewer.uid) : Promise.resolve(null),
    ]);

  let level: AudienceLevel = 'public';
  if (viewerFollowsOwner && ownerFollowsViewer) {
    level = 'mutuals';
  } else if (viewerFollowsOwner) {
    level = 'followers';
  }

  const viewerEmailLower = viewer.email?.trim().toLowerCase();
  const viewerDid = typeof verifiedViewerDid === 'string' ? verifiedViewerDid.trim() : undefined;

  const circleIds: string[] = [];
  for (const circle of ownerCircles) {
    const inByUid =
      Array.isArray(circle.memberUids) &&
      circle.memberUids.some((u) => typeof u === 'string' && u === viewer.uid);
    const inByEmail =
      Boolean(viewerEmailLower) &&
      Array.isArray(circle.memberEmails) &&
      circle.memberEmails.some((e) => typeof e === 'string' && e.trim().toLowerCase() === viewerEmailLower);
    const inByDid =
      Boolean(viewerDid) &&
      Array.isArray(circle.memberAtprotoDids) &&
      circle.memberAtprotoDids.some((d) => typeof d === 'string' && d === viewerDid);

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

  // --- Firebase ID Token & Personal Access Token (PAT) Authentication Middleware ---
  async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
    const authHeader = req.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      res.status(401).json({
        error: 'Authentication required. Please sign in with Google or provide a Personal Access Token.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (!token) {
      res.status(401).json({
        error: 'Missing Bearer token. Please sign in with Google or provide a Personal Access Token.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }

    if (token.startsWith(PAT_PREFIX)) {
      if (!isPersonalAccessToken(token) || !store.getApiTokenByHash) {
        res.status(401).json({
          error: 'Invalid Personal Access Token.',
          code: 'INVALID_TOKEN',
        });
        return;
      }

      try {
        const tokenHash = hashApiToken(token);
        const record = await store.getApiTokenByHash(tokenHash);
        if (!record) {
          res.status(401).json({
            error: 'Invalid Personal Access Token.',
            code: 'INVALID_TOKEN',
          });
          return;
        }

        const currentNow = now();
        const status = isTokenActive(record, currentNow);
        if (!status.valid) {
          res.status(401).json({
            error:
              status.reason === 'REVOKED'
                ? 'Personal Access Token has been revoked.'
                : 'Personal Access Token has expired.',
            code: status.reason === 'REVOKED' ? 'TOKEN_REVOKED' : 'TOKEN_EXPIRED',
          });
          return;
        }

        req.viewer = {
          uid: record.ownerId,
          authMethod: 'pat',
          scopes: [...record.scopes],
          tokenId: record.tokenId,
        };

        if (store.touchApiTokenLastUsed) {
          void store.touchApiTokenLastUsed(record.tokenId, currentNow.toISOString()).catch(() => {});
        }

        next();
      } catch {
        res.status(401).json({
          error: 'Failed to verify Personal Access Token.',
          code: 'INVALID_TOKEN',
        });
      }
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
      req.viewer = {
        ...verified,
        authMethod: 'firebase',
      };
      next();
    } catch {
      res.status(401).json({
        error: 'Invalid or expired Firebase ID token.',
        code: 'INVALID_TOKEN',
      });
    }
  }

  function requireScope(scope: ApiTokenScope) {
    return (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const viewer = req.viewer;
      if (!viewer) {
        res.status(401).json({
          error: 'Authentication required.',
          code: 'AUTH_REQUIRED',
        });
        return;
      }
      if (!hasRequiredScope(viewer.authMethod, viewer.scopes, scope)) {
        res.status(403).json({
          error: `Insufficient token scope. Required scope: ${scope}.`,
          code: 'INSUFFICIENT_SCOPE',
        });
        return;
      }
      next();
    };
  }

  // --- Health Check ---
  app.get('/api/health', (_req, res) => {
    res.json(
      HealthResponseSchema.parse({
        status: 'ok',
        service: 'vibefolio',
        timestamp: now().toISOString(),
      })
    );
  });

  // --- OpenAPI 3.1 Specification & Interactive Docs ---
  app.get('/api/openapi.json', (req, res) => {
    const origin = deriveRequestOrigin(req);
    const doc = buildOpenApiDocument(origin);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(doc);
  });

  app.get('/api/docs', (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>VibeFolio API — OpenAPI 3.1 Docs</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body style="margin:0;background:#fafaf9">
    <div id="swagger-ui"></div>
    <script src="https://cdn.jsdelivr.net/npm/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = function () {
        SwaggerUIBundle({ url: '/api/openapi.json', dom_id: '#swagger-ui', deepLinking: true });
      };
    </script>
  </body>
</html>`);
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
  app.get(
    '/api/atproto/mutuals/:actor',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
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
    }
  );

  // --- Server-Filtered Share Link Endpoint (LOCKED Q2 & Q10) ---
  app.get(
    '/api/shares/:shareId',
    requireAuth,
    requireScope('shares:read'),
    async (req: AuthenticatedRequest, res: Response) => {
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
    }
  );

  // --- Server-Filtered Cross-User Profile Branch Endpoint (LOCKED Q2) ---
  app.get(
    '/api/profiles/:targetUid/:branchId',
    requireAuth,
    requireScope('profiles:read'),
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
  app.post(
    '/api/templates/validate',
    requireAuth,
    requireScope('templates:write'),
    (req: AuthenticatedRequest, res: Response) => {
      const parsed = ValidateTemplateRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid request body: expected { engine: "latex" | "typst", sourceCode: string }.',
          code: 'INVALID_PAYLOAD',
          issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
        });
        return;
      }

      const result = sanitizeTemplateSource(parsed.data.engine, parsed.data.sourceCode);
      res.json({
        safe: result.safe,
        findings: result.findings,
      });
    }
  );

  // --- Server-Sanitized Custom Template Persistence (prevents client bypass of TeX sanitizer) ---
  app.post(
    '/api/templates',
    requireAuth,
    requireScope('templates:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      const viewer = req.viewer!;
      const parsed = SaveCustomTemplateRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid custom template payload.',
          code: 'INVALID_TEMPLATE',
          issues: parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`),
        });
        return;
      }

      const {
        templateId,
        name,
        description,
        engine,
        archetype,
        sourceCode,
        defaultTokens,
        isPublic,
        forkedFrom,
        authorName,
      } = parsed.data;

      const sanitizer = sanitizeTemplateSource(engine, sourceCode);
      if (!sanitizer.safe) {
        res.status(400).json({
          error: 'Template failed security sanitization.',
          code: 'UNSAFE_TEMPLATE',
          findings: sanitizer.findings,
        });
        return;
      }

      if (!store.saveCustomTemplate) {
        res.status(501).json({ error: 'Template storage unavailable.', code: 'NOT_IMPLEMENTED' });
        return;
      }

      const existing = store.getCustomTemplate ? await store.getCustomTemplate(templateId) : null;
      if (existing && existing.ownerId !== viewer.uid) {
        res.status(403).json({
          error: 'You do not have permission to modify this template.',
          code: 'FORBIDDEN_TEMPLATE',
        });
        return;
      }

      const timestamp = now().toISOString();
      const record: StoredCustomTemplateRecord = {
        templateId,
        ownerId: viewer.uid,
        authorName: viewer.name || authorName || 'VibeFolio Member',
        name,
        description,
        engine,
        archetype,
        sourceCode: sanitizer.sanitizedSource,
        defaultTokens,
        isPublic,
        // Lock fork attribution immutably once created
        forkedFrom: existing ? existing.forkedFrom : forkedFrom?.trim() || undefined,
        sanitizedAt: timestamp,
        updatedAt: timestamp,
      };

      await store.saveCustomTemplate(record);
      res.json({ ok: true, template: record, findings: sanitizer.findings });
    }
  );

  // --- Programmatic REST API v1 (/api/v1/*) ---
  registerV1Routes(app, {
    store,
    now,
    requireAuth,
    requireScope,
    deriveRequestOrigin,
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
