import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';
import { RedactedShareResponseSchema } from '../src/schemas/career';
import {
  AtprotoClientMetadataSchema,
  AtprotoLexiconsResponseSchema,
  BlueskyMutualsResponseSchema,
  ErrorResponseSchema,
  HealthResponseSchema,
  RedactedUserProfileResponseSchema,
  SaveCustomTemplateResponseSchema,
  ValidateTemplateResponseSchema,
  buildOpenApiDocument,
  type StoredCustomTemplateRecord,
} from '../src/schemas/openapi';
import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_VISIBILITY_POLICY,
  type PublicProfileCard,
  type ResumeBranch,
  type ShareLink,
  type SharingCircle,
} from '../src/types/career';
import { InvalidActorError } from '../server/atproto';
import {
  createApp,
  type ServerStore,
  type ShareViewerGrantRecord,
  type VerifiedViewer,
} from '../server/index';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

describe('OpenAPI 3.1 Specification & Live HTTP Contract Tests', () => {
  it('matches docs/openapi.json with buildOpenApiDocument exactly (zero spec drift) and uses OpenAPI 3.1.0', () => {
    const specPath = path.join(rootDir, 'docs', 'openapi.json');
    const rawOnDisk = fs.readFileSync(specPath, 'utf8');
    const parsedOnDisk = JSON.parse(rawOnDisk) as Record<string, unknown>;
    const generated = buildOpenApiDocument('https://vibefolio.cloud.run');

    expect(generated.openapi).toBe('3.1.0');
    expect(parsedOnDisk['openapi']).toBe('3.1.0');
    expect(rawOnDisk).toBe(JSON.stringify(generated, null, 2) + '\n');
    expect(parsedOnDisk).toEqual(generated);
  });

  describe('Live HTTP Route Contract Validation', () => {
    const fixedNow = new Date('2026-06-15T12:00:00.000Z');
    const ownerId = 'owner-contract-uid';
    const otherUid = 'other-user-uid';

    const viewersByToken: Record<string, VerifiedViewer> = {
      'tok-owner': { uid: ownerId, email: 'owner@vibefolio.example', name: 'Dr. Linnea Chen' },
      'tok-viewer': { uid: 'viewer-uid', email: 'viewer@vibefolio.example', name: 'Viewer One' },
      'tok-other': { uid: otherUid, email: 'other@vibefolio.example', name: 'Other Author' },
    };

    const mainBranch: ResumeBranch = {
      ownerId,
      branchId: 'main',
      name: 'Master Profile',
      isMain: true,
      headCommitId: 'cmt-contract-1',
      locale: 'en',
      templateId: 'typst-swiss-grid',
      designTokens: DEFAULT_DESIGN_TOKENS,
      data: structuredClone(SAMPLE_MAIN_PROFILE),
      visibility: DEFAULT_VISIBILITY_POLICY,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-06-01T00:00:00.000Z',
    };

    const shareLinks: Record<string, ShareLink> = {
      'share-active': {
        shareId: 'share-active',
        ownerId,
        branchId: 'main',
        templateId: 'typst-swiss-grid',
        label: 'Active Contract Share',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: false,
        maskOrganizations: false,
        revoked: false,
        expiresAt: '2026-07-01T00:00:00.000Z',
        createdAt: '2026-06-01T00:00:00.000Z',
      },
      'share-revoked': {
        shareId: 'share-revoked',
        ownerId,
        branchId: 'main',
        templateId: 'typst-swiss-grid',
        label: 'Revoked Share',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: false,
        maskOrganizations: false,
        revoked: true,
        expiresAt: '2026-07-01T00:00:00.000Z',
        createdAt: '2026-06-01T00:00:00.000Z',
      },
      'share-expired': {
        shareId: 'share-expired',
        ownerId,
        branchId: 'main',
        templateId: 'typst-swiss-grid',
        label: 'Expired Share',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: false,
        maskOrganizations: false,
        revoked: false,
        expiresAt: '2026-06-01T00:00:00.000Z',
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    };

    const publicProfiles: Record<string, PublicProfileCard> = {
      [ownerId]: {
        uid: ownerId,
        displayName: 'Dr. Linnea Chen',
        handle: 'linnea',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    };

    const verifiedAtprotoDids: Record<string, string> = {
      'viewer-uid': 'did:plc:viewercontract',
    };

    const circles: SharingCircle[] = [
      {
        circleId: 'circle-atproto',
        ownerId,
        name: 'ATProto Reviewers',
        source: 'bluesky-mutuals',
        memberUids: [],
        memberEmails: [],
        memberAtprotoDids: ['did:plc:viewercontract'],
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    ];

    const follows = new Set<string>([
      `viewer-uid__${ownerId}`,
      `${ownerId}__viewer-uid`,
    ]);

    const grants = new Map<string, ShareViewerGrantRecord>();
    const customTemplates = new Map<string, StoredCustomTemplateRecord>();

    const store: ServerStore = {
      async getShareLink(shareId) {
        return shareLinks[shareId] ?? null;
      },
      async getBranch(uid, branchId) {
        return uid === ownerId && branchId === 'main' ? mainBranch : null;
      },
      async getPublicProfile(uid) {
        return publicProfiles[uid] ?? null;
      },
      async getVerifiedAtprotoDid(uid) {
        return verifiedAtprotoDids[uid] ?? null;
      },
      async hasFollowEdge(followerUid, targetUid) {
        return follows.has(`${followerUid}__${targetUid}`);
      },
      async getCirclesForOwner(uid) {
        return uid === ownerId ? circles : [];
      },
      async upsertShareGrant(grant) {
        grants.set(`${grant.shareId}__${grant.viewerUid}`, grant);
      },
      async getCustomTemplate(templateId) {
        return customTemplates.get(templateId) ?? null;
      },
      async saveCustomTemplate(record) {
        customTemplates.set(record.templateId, record);
      },
    };

    let server: http.Server;
    let baseUrl: string;

    beforeAll(async () => {
      const app = createApp({
        store,
        now: () => fixedNow,
        verifyIdToken: async (token) => {
          const viewer = viewersByToken[token];
          if (!viewer) throw new Error('Invalid token');
          return viewer;
        },
        fetchMutuals: async (actor) => {
          if (actor === 'invalid actor!') {
            throw new InvalidActorError('Invalid Bluesky actor.');
          }
          return {
            actor,
            actorDid: 'did:plc:linnea',
            followsCount: 2,
            followersCount: 2,
            mutuals: [
              {
                did: 'did:plc:viewercontract',
                handle: 'viewer.bsky.social',
                displayName: 'Viewer One',
              },
            ],
            truncated: false,
          };
        },
      });

      server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    afterAll(async () => {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    });

    it('GET /api/health strictly matches HealthResponseSchema', async () => {
      const res = await fetch(`${baseUrl}/api/health`);
      expect(res.status).toBe(200);
      const parsed = HealthResponseSchema.strict().parse(await res.json());
      expect(parsed.status).toBe('ok');
      expect(parsed.service).toBe('vibefolio');
      expect(parsed.timestamp).toBe(fixedNow.toISOString());
    });

    it('GET /api/openapi.json returns a valid OpenAPI 3.1.0 document bound to the request origin', async () => {
      const res = await fetch(`${baseUrl}/api/openapi.json`);
      expect(res.status).toBe(200);
      const doc = (await res.json()) as {
        openapi: string;
        servers: Array<{ url: string; description?: string }>;
        paths: Record<string, unknown>;
      };
      expect(doc.openapi).toBe('3.1.0');
      expect(doc.servers[0]?.url).toBe(baseUrl);
      expect(doc).toEqual(buildOpenApiDocument(baseUrl));
    });

    it('GET /api/docs serves 200 text/html referencing /api/openapi.json', async () => {
      const res = await fetch(`${baseUrl}/api/docs`);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/html');
      const html = await res.text();
      expect(html).toContain('/api/openapi.json');
    });

    it('GET /client-metadata.json strictly matches AtprotoClientMetadataSchema', async () => {
      const res = await fetch(`${baseUrl}/client-metadata.json`);
      expect(res.status).toBe(200);
      const parsed = AtprotoClientMetadataSchema.strict().parse(await res.json());
      expect(parsed.client_id).toBe(`${baseUrl}/client-metadata.json`);
      expect(parsed.dpop_bound_access_tokens).toBe(true);
    });

    it('GET /api/atproto/lexicons strictly matches AtprotoLexiconsResponseSchema', async () => {
      const res = await fetch(`${baseUrl}/api/atproto/lexicons`);
      expect(res.status).toBe(200);
      const parsed = AtprotoLexiconsResponseSchema.strict().parse(await res.json());
      expect(parsed.lexicons['app.vibefolio.profile']).toBeDefined();
      expect(parsed.lexicons['app.vibefolio.template']).toBeDefined();
    });

    it('GET /api/atproto/mutuals/:actor strictly matches BlueskyMutualsResponseSchema and ErrorResponseSchema', async () => {
      const unauth = await fetch(`${baseUrl}/api/atproto/mutuals/linnea.bsky.social`);
      expect(unauth.status).toBe(401);
      ErrorResponseSchema.strict().parse(await unauth.json());

      const badActor = await fetch(
        `${baseUrl}/api/atproto/mutuals/${encodeURIComponent('invalid actor!')}`,
        { headers: { Authorization: 'Bearer tok-owner' } }
      );
      expect(badActor.status).toBe(400);
      const badBody = ErrorResponseSchema.strict().parse(await badActor.json());
      expect(badBody.code).toBe('INVALID_ACTOR');

      const okRes = await fetch(`${baseUrl}/api/atproto/mutuals/linnea.bsky.social`, {
        headers: { Authorization: 'Bearer tok-owner' },
      });
      expect(okRes.status).toBe(200);
      const parsed = BlueskyMutualsResponseSchema.strict().parse(await okRes.json());
      expect(parsed.actor).toBe('linnea.bsky.social');
      expect(parsed.mutuals).toHaveLength(1);
    });

    it('GET /api/shares/:shareId strictly matches RedactedShareResponseSchema (200) and ErrorResponseSchema (401/403/404/410)', async () => {
      const unauth = await fetch(`${baseUrl}/api/shares/share-active`);
      expect(unauth.status).toBe(401);
      const unauthErr = ErrorResponseSchema.strict().parse(await unauth.json());
      expect(unauthErr.code).toBe('AUTH_REQUIRED');

      const revoked = await fetch(`${baseUrl}/api/shares/share-revoked`, {
        headers: { Authorization: 'Bearer tok-viewer' },
      });
      expect(revoked.status).toBe(403);
      const revokedErr = ErrorResponseSchema.strict().parse(await revoked.json());
      expect(revokedErr.code).toBe('SHARE_REVOKED');

      const missing = await fetch(`${baseUrl}/api/shares/nonexistent-share`, {
        headers: { Authorization: 'Bearer tok-viewer' },
      });
      expect(missing.status).toBe(404);
      const missingErr = ErrorResponseSchema.strict().parse(await missing.json());
      expect(missingErr.code).toBe('SHARE_NOT_FOUND');

      const expired = await fetch(`${baseUrl}/api/shares/share-expired`, {
        headers: { Authorization: 'Bearer tok-viewer' },
      });
      expect(expired.status).toBe(410);
      const expiredErr = ErrorResponseSchema.strict().parse(await expired.json());
      expect(expiredErr.code).toBe('SHARE_EXPIRED');

      const okRes = await fetch(`${baseUrl}/api/shares/share-active`, {
        headers: { Authorization: 'Bearer tok-viewer' },
      });
      expect(okRes.status).toBe(200);
      const parsed = RedactedShareResponseSchema.strict().parse(await okRes.json());
      expect(parsed.shareId).toBe('share-active');
      expect(grants.has('share-active__viewer-uid')).toBe(true);
    });

    it('GET /api/profiles/:targetUid/:branchId strictly matches RedactedUserProfileResponseSchema and ErrorResponseSchema', async () => {
      const unauth = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`);
      expect(unauth.status).toBe(401);
      ErrorResponseSchema.strict().parse(await unauth.json());

      const missing = await fetch(`${baseUrl}/api/profiles/${ownerId}/missing-branch`, {
        headers: { Authorization: 'Bearer tok-viewer' },
      });
      expect(missing.status).toBe(404);
      ErrorResponseSchema.strict().parse(await missing.json());

      const okRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
        headers: { Authorization: 'Bearer tok-viewer' },
      });
      expect(okRes.status).toBe(200);
      const parsed = RedactedUserProfileResponseSchema.strict().parse(await okRes.json());
      expect(parsed.ownerId).toBe(ownerId);
      expect(parsed.branchId).toBe('main');
      expect(parsed.viewerRelationship.level).toBe('mutuals');
      expect(parsed.viewerRelationship.circleIds).toContain('circle-atproto');
    });

    it('POST /api/templates/validate strictly matches ValidateTemplateResponseSchema (200) and ErrorResponseSchema with issues (400)', async () => {
      const okRes = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          engine: 'typst',
          sourceCode: '#set page(margin: 1in)\n= Valid Resume',
        }),
      });
      expect(okRes.status).toBe(200);
      const validParsed = ValidateTemplateResponseSchema.strict().parse(await okRes.json());
      expect(validParsed.safe).toBe(true);
      expect(validParsed.findings).toEqual([]);

      const badRes = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          engine: 'invalid-engine',
          sourceCode: 42,
        }),
      });
      expect(badRes.status).toBe(400);
      const errParsed = ErrorResponseSchema.strict().parse(await badRes.json());
      expect(errParsed.code).toBe('INVALID_PAYLOAD');
      expect(errParsed.issues?.length).toBeGreaterThan(0);
    });

    it('POST /api/templates enforces SaveCustomTemplateResponseSchema (200), UNSAFE_TEMPLATE (400), INVALID_TEMPLATE (400), and owner-only overwrite (403)', async () => {
      const saveRes = await fetch(`${baseUrl}/api/templates`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          templateId: 'custom-clean-1',
          name: 'Clean Typst Contract Template',
          description: 'Safe template for contract test',
          engine: 'typst',
          archetype: 'classic-single',
          sourceCode: '#set page(margin: 0.75in)\n= {{NAME}}',
          isPublic: true,
        }),
      });
      expect(saveRes.status).toBe(200);
      const saved = SaveCustomTemplateResponseSchema.strict().parse(await saveRes.json());
      expect(saved.ok).toBe(true);
      expect(saved.template.templateId).toBe('custom-clean-1');
      expect(saved.template.ownerId).toBe(ownerId);
      expect(customTemplates.has('custom-clean-1')).toBe(true);

      const unsafeRes = await fetch(`${baseUrl}/api/templates`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          templateId: 'custom-unsafe-1',
          name: 'Malicious LaTeX Template',
          engine: 'latex',
          sourceCode: '\\documentclass{article}\\begin{document}\\immediate\\write18{id}\\end{document}',
        }),
      });
      expect(unsafeRes.status).toBe(400);
      const unsafeErr = ErrorResponseSchema.strict().parse(await unsafeRes.json());
      expect(unsafeErr.code).toBe('UNSAFE_TEMPLATE');
      expect(unsafeErr.findings?.length).toBeGreaterThan(0);
      expect(unsafeErr.findings?.some((f) => f.code === 'TEX_SHELL_ESCAPE')).toBe(true);

      const invalidRes = await fetch(`${baseUrl}/api/templates`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          templateId: '../escape',
          name: '',
          engine: 'unknown-engine',
          sourceCode: '',
        }),
      });
      expect(invalidRes.status).toBe(400);
      const invalidErr = ErrorResponseSchema.strict().parse(await invalidRes.json());
      expect(invalidErr.code).toBe('INVALID_TEMPLATE');
      expect(invalidErr.issues?.length).toBeGreaterThan(0);

      const overwriteRes = await fetch(`${baseUrl}/api/templates`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer tok-other',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          templateId: 'custom-clean-1',
          name: 'Hijacked Template',
          engine: 'typst',
          sourceCode: '= Hijacked',
        }),
      });
      expect(overwriteRes.status).toBe(403);
      const overwriteErr = ErrorResponseSchema.strict().parse(await overwriteRes.json());
      expect(overwriteErr.code).toBe('FORBIDDEN_TEMPLATE');
    });
  });
});
