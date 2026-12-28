import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';
import { RedactedShareResponseSchema } from '../src/schemas/career';
import {
  BranchDiffResponseSchema,
  CreateApiTokenResponseSchema,
  CreateShareLinkResponseSchema,
  DeleteBranchResponseSchema,
  ErrorResponseSchema,
  GetBranchResponseSchema,
  ImportBibtexResponseSchema,
  ListApiTokensResponseSchema,
  ListBranchesResponseSchema,
  ListCommitsResponseSchema,
  ListShareLinksResponseSchema,
  RedactedUserProfileResponseSchema,
  RevokeApiTokenResponseSchema,
  RevokeShareLinkResponseSchema,
  SaveCustomTemplateResponseSchema,
  SelectivePullResponseSchema,
  UpsertBranchResponseSchema,
  ValidateTemplateResponseSchema,
  type StoredCustomTemplateRecord,
} from '../src/schemas/openapi';
import type {
  BranchCommit,
  CareerProfile,
  PublicProfileCard,
  ResumeBranch,
  ShareLink,
  SharingCircle,
} from '../src/types/career';
import {
  createApp,
  type ServerStore,
  type ShareViewerGrantRecord,
  type StoredApiTokenRecord,
  type VerifiedViewer,
} from '../server/index';
import { hashApiToken, PAT_PREFIX } from '../server/tokens';

function cloneProfile(profile: CareerProfile): CareerProfile {
  return structuredClone(profile);
}

describe('Personal Access Tokens (PAT) & Programmatic /api/v1 REST API', () => {
  let currentNow = new Date('2026-06-15T12:00:00.000Z');
  const ownerUid = 'owner-linnea-v1';
  const otherUid = 'other-alice-v1';

  const firebaseUsers: Record<string, VerifiedViewer> = {
    'fb-owner': { uid: ownerUid, email: 'linnea@vibefolio.example', name: 'Dr. Linnea Chen' },
    'fb-other': { uid: otherUid, email: 'alice@vibefolio.example', name: 'Alice Reviewer' },
  };

  // In-memory store backing every ServerStore method
  const apiTokens = new Map<string, StoredApiTokenRecord>();
  const branches = new Map<string, ResumeBranch>();
  const commits = new Map<string, BranchCommit>();
  const shareLinks = new Map<string, ShareLink>();
  const shareGrants = new Map<string, ShareViewerGrantRecord>();
  const customTemplates = new Map<string, StoredCustomTemplateRecord>();
  const circlesByOwner = new Map<string, SharingCircle[]>();
  const publicProfiles = new Map<string, PublicProfileCard>([
    [
      ownerUid,
      {
        uid: ownerUid,
        displayName: 'Dr. Linnea Chen',
        handle: 'linnea',
        updatedAt: '2026-06-01T00:00:00.000Z',
      },
    ],
  ]);

  const store: ServerStore = {
    async getShareLink(shareId) {
      return shareLinks.get(shareId) ?? null;
    },
    async getBranch(uid, branchId) {
      return branches.get(`${uid}__${branchId}`) ?? null;
    },
    async getPublicProfile(uid) {
      return publicProfiles.get(uid) ?? null;
    },
    async hasFollowEdge() {
      return false;
    },
    async getCirclesForOwner(uid) {
      return circlesByOwner.get(uid) ?? [];
    },
    async upsertShareGrant(grant) {
      shareGrants.set(`${grant.shareId}__${grant.viewerUid}`, grant);
    },
    async getCustomTemplate(templateId) {
      return customTemplates.get(templateId) ?? null;
    },
    async saveCustomTemplate(record) {
      customTemplates.set(record.templateId, record);
    },
    async getApiTokenByHash(tokenHash) {
      for (const rec of apiTokens.values()) {
        if (rec.tokenHash === tokenHash) return rec;
      }
      return null;
    },
    async listApiTokensForOwner(uid) {
      return Array.from(apiTokens.values()).filter((r) => r.ownerId === uid);
    },
    async createApiToken(record) {
      apiTokens.set(record.tokenId, structuredClone(record));
    },
    async revokeApiToken(tokenId, uid) {
      const rec = apiTokens.get(tokenId);
      if (!rec) return 'not_found';
      if (rec.ownerId !== uid) return 'forbidden';
      rec.revoked = true;
      return 'revoked';
    },
    async touchApiTokenLastUsed(tokenId, usedAt) {
      const rec = apiTokens.get(tokenId);
      if (rec) {
        rec.lastUsedAt = usedAt;
      }
    },
    async listBranchesForOwner(uid) {
      return Array.from(branches.values()).filter((b) => b.ownerId === uid);
    },
    async saveBranch(branch) {
      branches.set(`${branch.ownerId}__${branch.branchId}`, structuredClone(branch));
    },
    async deleteBranch(uid, branchId) {
      branches.delete(`${uid}__${branchId}`);
    },
    async saveCommit(commit) {
      commits.set(commit.commitId, structuredClone(commit));
    },
    async listCommitsForBranch(uid, branchId) {
      return Array.from(commits.values()).filter(
        (c) => c.ownerId === uid && c.branchId === branchId
      );
    },
    async listShareLinksForOwner(uid) {
      return Array.from(shareLinks.values()).filter((s) => s.ownerId === uid);
    },
    async createShareLink(link) {
      shareLinks.set(link.shareId, structuredClone(link));
    },
    async revokeShareLink(shareId) {
      const existing = shareLinks.get(shareId);
      if (existing) {
        existing.revoked = true;
      }
    },
  };

  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp({
      store,
      now: () => currentNow,
      verifyIdToken: async (token) => {
        const user = firebaseUsers[token];
        if (!user) throw new Error('Invalid Firebase token');
        return user;
      },
      fetchMutuals: async (actor) => ({
        actor,
        actorDid: 'did:plc:linnea',
        followsCount: 1,
        followersCount: 1,
        mutuals: [{ did: 'did:plc:peer', handle: 'peer.bsky.social' }],
        truncated: false,
      }),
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

  async function mintPat(
    firebaseToken: string,
    label: string,
    scopes: string[],
    expiresInDays = 30
  ) {
    const res = await fetch(`${baseUrl}/api/v1/tokens`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${firebaseToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ label, scopes, expiresInDays }),
    });
    expect(res.status).toBe(201);
    const body = CreateApiTokenResponseSchema.strict().parse(await res.json());
    return body;
  }

  describe('1. PAT Crypto, Lifecycle & Interactive-Only Guard (/api/v1/tokens)', () => {
    it('mints vf_pat_* tokens, stores only SHA-256 hash, never leaks tokenHash, and sorts newest first', async () => {
      currentNow = new Date('2026-06-15T12:00:00.000Z');
      const first = await mintPat('fb-owner', 'Older CI Token', ['profiles:read'], 10);

      expect(first.plaintextToken.startsWith(PAT_PREFIX)).toBe(true);
      expect(first.plaintextToken.length).toBe(PAT_PREFIX.length + 64);
      expect(first.token.ownerId).toBe(ownerUid);
      expect(first.token.revoked).toBe(false);
      expect(first.token.scopes).toEqual(['profiles:read']);
      expect('tokenHash' in first.token).toBe(false);

      const storedFirst = apiTokens.get(first.token.tokenId);
      expect(storedFirst).toBeDefined();
      expect(storedFirst?.tokenHash).toBe(hashApiToken(first.plaintextToken));
      expect(storedFirst?.tokenHash).not.toBe(first.plaintextToken);

      // Advance clock so second token is strictly newer
      currentNow = new Date('2026-06-15T12:05:00.000Z');
      const second = await mintPat('fb-owner', 'Newer Full Token', ['profiles:read', 'profiles:write'], 90);

      const listRes = await fetch(`${baseUrl}/api/v1/tokens`, {
        headers: { Authorization: `Bearer fb-owner` },
      });
      expect(listRes.status).toBe(200);
      const listRaw = await listRes.text();
      expect(listRaw).not.toContain('tokenHash');
      expect(listRaw).not.toContain(first.plaintextToken);
      expect(listRaw).not.toContain(second.plaintextToken);
      expect(listRaw).not.toContain(storedFirst!.tokenHash);

      const listed = ListApiTokensResponseSchema.strict().parse(JSON.parse(listRaw));
      expect(listed.tokens.length).toBeGreaterThanOrEqual(2);
      // Newest first
      expect(listed.tokens[0]?.tokenId).toBe(second.token.tokenId);
      expect(listed.tokens[1]?.tokenId).toBe(first.token.tokenId);
    });

    it('rejects PAT callers on GET/POST/DELETE /api/v1/tokens with 403 INTERACTIVE_AUTH_REQUIRED', async () => {
      const minted = await mintPat('fb-owner', 'Automation Bot', [
        'profiles:read',
        'profiles:write',
        'shares:read',
        'shares:write',
        'templates:write',
      ]);

      const getRes = await fetch(`${baseUrl}/api/v1/tokens`, {
        headers: { Authorization: `Bearer ${minted.plaintextToken}` },
      });
      expect(getRes.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await getRes.json()).code).toBe(
        'INTERACTIVE_AUTH_REQUIRED'
      );

      const postRes = await fetch(`${baseUrl}/api/v1/tokens`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${minted.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ label: 'Escalated', scopes: ['profiles:read'] }),
      });
      expect(postRes.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await postRes.json()).code).toBe(
        'INTERACTIVE_AUTH_REQUIRED'
      );

      const delRes = await fetch(`${baseUrl}/api/v1/tokens/${minted.token.tokenId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${minted.plaintextToken}` },
      });
      expect(delRes.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await delRes.json()).code).toBe(
        'INTERACTIVE_AUTH_REQUIRED'
      );
    });

    it('enforces owner-only revocation (403), missing token (404), and rejects revoked/expired/invalid PATs with 401', async () => {
      currentNow = new Date('2026-06-15T12:10:00.000Z');
      const shortLived = await mintPat('fb-owner', 'Revocable PAT', ['profiles:read'], 1);

      // Works while active and updates lastUsedAt
      const okRes = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${shortLived.plaintextToken}` },
      });
      expect(okRes.status).toBe(200);
      ListBranchesResponseSchema.strict().parse(await okRes.json());
      expect(apiTokens.get(shortLived.token.tokenId)?.lastUsedAt).toBe(currentNow.toISOString());

      // Other user cannot revoke owner's token
      const forbiddenDel = await fetch(`${baseUrl}/api/v1/tokens/${shortLived.token.tokenId}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer fb-other' },
      });
      expect(forbiddenDel.status).toBe(403);
      ErrorResponseSchema.strict().parse(await forbiddenDel.json());

      // Missing token -> 404
      const missingDel = await fetch(`${baseUrl}/api/v1/tokens/tok_doesnotexist`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer fb-owner' },
      });
      expect(missingDel.status).toBe(404);
      ErrorResponseSchema.strict().parse(await missingDel.json());

      // Owner revokes -> 200
      const revokeRes = await fetch(`${baseUrl}/api/v1/tokens/${shortLived.token.tokenId}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer fb-owner' },
      });
      expect(revokeRes.status).toBe(200);
      const revokedBody = RevokeApiTokenResponseSchema.strict().parse(await revokeRes.json());
      expect(revokedBody).toEqual({
        ok: true,
        tokenId: shortLived.token.tokenId,
        revoked: true,
      });

      // Revoked PAT rejected with 401
      const afterRevoke = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${shortLived.plaintextToken}` },
      });
      expect(afterRevoke.status).toBe(401);
      expect(ErrorResponseSchema.strict().parse(await afterRevoke.json()).code).toBe(
        'TOKEN_REVOKED'
      );

      // Expired PAT rejected with 401
      const expiring = await mintPat('fb-owner', 'Expiring PAT', ['profiles:read'], 1);
      currentNow = new Date('2026-06-17T00:00:00.000Z');
      const afterExpiry = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${expiring.plaintextToken}` },
      });
      expect(afterExpiry.status).toBe(401);
      expect(ErrorResponseSchema.strict().parse(await afterExpiry.json()).code).toBe(
        'TOKEN_EXPIRED'
      );

      // Malformed & unknown PATs rejected with 401
      const shortPat = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: 'Bearer vf_pat_tooshort' },
      });
      expect(shortPat.status).toBe(401);
      ErrorResponseSchema.strict().parse(await shortPat.json());

      const unknownPat = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${PAT_PREFIX}${'a'.repeat(64)}` },
      });
      expect(unknownPat.status).toBe(401);
      ErrorResponseSchema.strict().parse(await unknownPat.json());

      // Reset clock for subsequent tests
      currentNow = new Date('2026-06-15T12:00:00.000Z');
    });
  });

  describe('2. Fine-Grained Scope Enforcement Across /api/v1 & Existing Routes', () => {
    it('enforces profiles:read vs profiles:write, shares:read vs shares:write, and templates:write', async () => {
      currentNow = new Date('2026-06-15T12:00:00.000Z');
      const profilesReadPat = await mintPat('fb-owner', 'Profiles Read Only', ['profiles:read']);
      const sharesReadPat = await mintPat('fb-owner', 'Shares Read Only', ['shares:read']);
      const templatesWritePat = await mintPat('fb-owner', 'Templates Write Only', [
        'templates:write',
      ]);

      // profiles:read PAT CAN read branches & mutuals, CANNOT write branches or read shares or validate templates
      const canListBranches = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${profilesReadPat.plaintextToken}` },
      });
      expect(canListBranches.status).toBe(200);
      ListBranchesResponseSchema.strict().parse(await canListBranches.json());

      const canMutuals = await fetch(`${baseUrl}/api/atproto/mutuals/linnea.bsky.social`, {
        headers: { Authorization: `Bearer ${profilesReadPat.plaintextToken}` },
      });
      expect(canMutuals.status).toBe(200);

      const cannotPutBranch = await fetch(`${baseUrl}/api/v1/branches/main`, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${profilesReadPat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Master Profile',
          data: cloneProfile(SAMPLE_MAIN_PROFILE),
        }),
      });
      expect(cannotPutBranch.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await cannotPutBranch.json()).code).toBe(
        'INSUFFICIENT_SCOPE'
      );

      const cannotValidateTemplate = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${profilesReadPat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ engine: 'typst', sourceCode: '= Resume' }),
      });
      expect(cannotValidateTemplate.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await cannotValidateTemplate.json()).code).toBe(
        'INSUFFICIENT_SCOPE'
      );

      // Seed main branch + share link via Firebase token to test shares:read PAT
      const seedBranchRes = await fetch(`${baseUrl}/api/v1/branches/main`, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer fb-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: 'Master Profile',
          data: cloneProfile(SAMPLE_MAIN_PROFILE),
          commitMessage: 'Initial seed',
        }),
      });
      expect(seedBranchRes.status).toBe(200);
      UpsertBranchResponseSchema.strict().parse(await seedBranchRes.json());

      const seedShareRes = await fetch(`${baseUrl}/api/v1/shares`, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer fb-owner',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          branchId: 'main',
          label: 'Scope Test Share',
          audienceTier: 'public',
        }),
      });
      expect(seedShareRes.status).toBe(201);
      const seededShare = CreateShareLinkResponseSchema.strict().parse(await seedShareRes.json());

      // shares:read PAT CAN resolve /api/shares/:shareId and list /api/v1/shares
      const canResolveShare = await fetch(
        `${baseUrl}/api/shares/${seededShare.shareLink.shareId}`,
        { headers: { Authorization: `Bearer ${sharesReadPat.plaintextToken}` } }
      );
      expect(canResolveShare.status).toBe(200);
      RedactedShareResponseSchema.strict().parse(await canResolveShare.json());

      const canListShares = await fetch(`${baseUrl}/api/v1/shares`, {
        headers: { Authorization: `Bearer ${sharesReadPat.plaintextToken}` },
      });
      expect(canListShares.status).toBe(200);
      ListShareLinksResponseSchema.strict().parse(await canListShares.json());

      // shares:read PAT CANNOT POST /api/v1/shares or read /api/profiles/:uid/:branchId
      const cannotCreateShare = await fetch(`${baseUrl}/api/v1/shares`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sharesReadPat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          branchId: 'main',
          label: 'Blocked Share',
        }),
      });
      expect(cannotCreateShare.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await cannotCreateShare.json()).code).toBe(
        'INSUFFICIENT_SCOPE'
      );

      const cannotReadProfile = await fetch(`${baseUrl}/api/profiles/${ownerUid}/main`, {
        headers: { Authorization: `Bearer ${sharesReadPat.plaintextToken}` },
      });
      expect(cannotReadProfile.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await cannotReadProfile.json()).code).toBe(
        'INSUFFICIENT_SCOPE'
      );

      // profiles:read PAT CAN read /api/profiles/:uid/:branchId
      const canReadProfile = await fetch(`${baseUrl}/api/profiles/${ownerUid}/main`, {
        headers: { Authorization: `Bearer ${profilesReadPat.plaintextToken}` },
      });
      expect(canReadProfile.status).toBe(200);
      RedactedUserProfileResponseSchema.strict().parse(await canReadProfile.json());

      // templates:write PAT CAN validate & save templates, CANNOT read branches
      const canValidate = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${templatesWritePat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ engine: 'typst', sourceCode: '= Clean Template' }),
      });
      expect(canValidate.status).toBe(200);
      ValidateTemplateResponseSchema.strict().parse(await canValidate.json());

      const canSaveTemplate = await fetch(`${baseUrl}/api/templates`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${templatesWritePat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          templateId: 'pat-saved-template',
          name: 'PAT Template',
          engine: 'typst',
          sourceCode: '= PAT Saved Template',
        }),
      });
      expect(canSaveTemplate.status).toBe(200);
      SaveCustomTemplateResponseSchema.strict().parse(await canSaveTemplate.json());

      const cannotReadBranches = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${templatesWritePat.plaintextToken}` },
      });
      expect(cannotReadBranches.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await cannotReadBranches.json()).code).toBe(
        'INSUFFICIENT_SCOPE'
      );
    });
  });

  describe('3. Full /api/v1/branches Git-Like Versioning Lifecycle', () => {
    it('supports PUT create/update, GET list/single, POST fork, GET commits, GET diff, POST pull preview & apply, and DELETE', async () => {
      currentNow = new Date('2026-06-15T13:00:00.000Z');
      const pat = await mintPat('fb-other', 'Branch Workflow PAT', [
        'profiles:read',
        'profiles:write',
      ]);
      const authHeaders = {
        Authorization: `Bearer ${pat.plaintextToken}`,
        'Content-Type': 'application/json',
      };

      // 1. PUT /api/v1/branches/main (create)
      const baseProfile = cloneProfile(SAMPLE_MAIN_PROFILE);
      baseProfile.basics.name = 'Alice Researcher';
      const createMainRes = await fetch(`${baseUrl}/api/v1/branches/main`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Master CV',
          description: 'Primary source of truth',
          locale: 'en',
          templateId: 'typst-swiss-grid',
          data: baseProfile,
          commitMessage: 'Create main branch',
        }),
      });
      expect(createMainRes.status).toBe(200);
      const createdMain = UpsertBranchResponseSchema.strict().parse(await createMainRes.json());
      expect(createdMain.branch.branchId).toBe('main');
      expect(createdMain.branch.isMain).toBe(true);
      expect(createdMain.branch.headCommitId).toBe(createdMain.commit.commitId);
      expect(createdMain.commit.message).toBe('Create main branch');
      const originalCreatedAt = createdMain.branch.createdAt;

      // 2. PUT /api/v1/branches/main (update preserves createdAt & isMain, chains parentCommitId)
      currentNow = new Date('2026-06-15T13:05:00.000Z');
      const updatedMainProfile = cloneProfile(baseProfile);
      updatedMainProfile.basics.label = 'Staff Systems Researcher';
      const updateMainRes = await fetch(`${baseUrl}/api/v1/branches/main`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Master CV v2',
          data: updatedMainProfile,
          commitMessage: 'Update headline',
        }),
      });
      expect(updateMainRes.status).toBe(200);
      const updatedMain = UpsertBranchResponseSchema.strict().parse(await updateMainRes.json());
      expect(updatedMain.branch.createdAt).toBe(originalCreatedAt);
      expect(updatedMain.branch.isMain).toBe(true);
      expect(updatedMain.commit.parentCommitId).toBe(createdMain.commit.commitId);

      // 3. GET single & missing (404)
      const getMainRes = await fetch(`${baseUrl}/api/v1/branches/main`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(getMainRes.status).toBe(200);
      const gotMain = GetBranchResponseSchema.strict().parse(await getMainRes.json());
      expect(gotMain.branch.name).toBe('Master CV v2');

      const getMissingRes = await fetch(`${baseUrl}/api/v1/branches/nonexistent`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(getMissingRes.status).toBe(404);
      ErrorResponseSchema.strict().parse(await getMissingRes.json());

      // 4. POST /api/v1/branches/main/fork (201, plus 404 source missing, 409 conflict)
      const forkMissingSource = await fetch(`${baseUrl}/api/v1/branches/missing-src/fork`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ newBranchId: 'ai-lab', name: 'AI Lab' }),
      });
      expect(forkMissingSource.status).toBe(404);
      ErrorResponseSchema.strict().parse(await forkMissingSource.json());

      const forkRes = await fetch(`${baseUrl}/api/v1/branches/main/fork`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          newBranchId: 'systems-tailored',
          name: 'Systems Tailored Resume',
          description: 'Tailored for distributed systems roles',
        }),
      });
      expect(forkRes.status).toBe(201);
      const forked = UpsertBranchResponseSchema.strict().parse(await forkRes.json());
      expect(forked.branch.branchId).toBe('systems-tailored');
      expect(forked.branch.isMain).toBe(false);
      expect(forked.branch.parentBranchId).toBe('main');

      const forkConflict = await fetch(`${baseUrl}/api/v1/branches/main/fork`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          newBranchId: 'systems-tailored',
          name: 'Duplicate Fork',
        }),
      });
      expect(forkConflict.status).toBe(409);
      expect(ErrorResponseSchema.strict().parse(await forkConflict.json()).code).toBe(
        'BRANCH_ALREADY_EXISTS'
      );

      // 5. GET /api/v1/branches (lists main first + forked branch)
      const listRes = await fetch(`${baseUrl}/api/v1/branches`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(listRes.status).toBe(200);
      const listed = ListBranchesResponseSchema.strict().parse(await listRes.json());
      expect(listed.branches.map((b) => b.branchId)).toEqual(['main', 'systems-tailored']);

      // 6. GET /api/v1/branches/main/commits
      const commitsRes = await fetch(`${baseUrl}/api/v1/branches/main/commits`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(commitsRes.status).toBe(200);
      const mainCommits = ListCommitsResponseSchema.strict().parse(await commitsRes.json());
      expect(mainCommits.branchId).toBe('main');
      expect(mainCommits.commits.length).toBe(2);

      // 7. Add a new work experience in `main` AND tweak summary in `systems-tailored`, then diff
      const mainWithNewRole = cloneProfile(updatedMainProfile);
      mainWithNewRole.work.unshift({
        id: 'work-new-in-main',
        company: 'Quantum Fabric Corp',
        position: 'Principal Architect',
        startDate: '2026-01',
        highlights: ['Designed global consensus engine'],
      });
      const pushMainRes = await fetch(`${baseUrl}/api/v1/branches/main`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Master CV v2',
          data: mainWithNewRole,
          commitMessage: 'Add Principal Architect role',
        }),
      });
      expect(pushMainRes.status).toBe(200);
      UpsertBranchResponseSchema.strict().parse(await pushMainRes.json());

      const tailoredProfile = cloneProfile(forked.branch.data);
      tailoredProfile.basics.summary = 'Tailored distributed systems summary.';
      const updateTailoredRes = await fetch(`${baseUrl}/api/v1/branches/systems-tailored`, {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({
          name: 'Systems Tailored Resume',
          data: tailoredProfile,
          commitMessage: 'Tailor summary',
        }),
      });
      expect(updateTailoredRes.status).toBe(200);
      UpsertBranchResponseSchema.strict().parse(await updateTailoredRes.json());

      const diffRes = await fetch(`${baseUrl}/api/v1/branches/systems-tailored/diff`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(diffRes.status).toBe(200);
      const diffBody = BranchDiffResponseSchema.strict().parse(await diffRes.json());
      expect(diffBody.baseBranchId).toBe('main');
      expect(diffBody.targetBranchId).toBe('systems-tailored');
      expect(diffBody.diffs.some((d) => d.section === 'basics' && d.status === 'modified')).toBe(
        true
      );
      expect(
        diffBody.diffs.some(
          (d) => d.section === 'work' && d.itemId === 'work-new-in-main' && d.status === 'removed'
        )
      ).toBe(true);

      // 8. POST /api/v1/branches/:branchId/pull — 400 on main, preview on tailored, then selective apply
      const pullMainErr = await fetch(`${baseUrl}/api/v1/branches/main/pull`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      });
      expect(pullMainErr.status).toBe(400);
      ErrorResponseSchema.strict().parse(await pullMainErr.json());

      const pullPreviewRes = await fetch(`${baseUrl}/api/v1/branches/systems-tailored/pull`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({}),
      });
      expect(pullPreviewRes.status).toBe(200);
      const pullPreview = SelectivePullResponseSchema.strict().parse(await pullPreviewRes.json());
      expect(pullPreview.applied).toBe(false);
      expect(pullPreview.branch).toBeUndefined();
      expect(
        pullPreview.candidates.some(
          (c) =>
            c.section === 'work' &&
            c.itemId === 'work-new-in-main' &&
            c.changeType === 'new_in_main'
        )
      ).toBe(true);

      const pullApplyRes = await fetch(`${baseUrl}/api/v1/branches/systems-tailored/pull`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          selectedKeys: [{ section: 'work', itemId: 'work-new-in-main' }],
          commitMessage: 'Cherry-pick Principal Architect role from main',
        }),
      });
      expect(pullApplyRes.status).toBe(200);
      const pullApplied = SelectivePullResponseSchema.strict().parse(await pullApplyRes.json());
      expect(pullApplied.applied).toBe(true);
      expect(pullApplied.branch).toBeDefined();
      expect(pullApplied.commit?.message).toBe('Cherry-pick Principal Architect role from main');
      expect(
        pullApplied.branch?.data.work.some((w) => w.id === 'work-new-in-main')
      ).toBe(true);
      // Tailored summary remains intact (not overwritten!)
      expect(pullApplied.branch?.data.basics.summary).toBe('Tailored distributed systems summary.');

      // 9. DELETE non-main succeeds (200), deleting again returns 404, deleting main returns 400
      const deleteMainRes = await fetch(`${baseUrl}/api/v1/branches/main`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(deleteMainRes.status).toBe(400);
      expect(ErrorResponseSchema.strict().parse(await deleteMainRes.json()).code).toBe(
        'CANNOT_DELETE_MAIN'
      );

      const deleteTailoredRes = await fetch(`${baseUrl}/api/v1/branches/systems-tailored`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(deleteTailoredRes.status).toBe(200);
      expect(DeleteBranchResponseSchema.strict().parse(await deleteTailoredRes.json())).toEqual({
        ok: true,
        branchId: 'systems-tailored',
      });

      const deleteAgainRes = await fetch(`${baseUrl}/api/v1/branches/systems-tailored`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(deleteAgainRes.status).toBe(404);
      ErrorResponseSchema.strict().parse(await deleteAgainRes.json());
    });
  });

  describe('4. JSON Resume & BibTeX Import / Export Round-Trips', () => {
    it('exports & imports JSON Resume v1.0.0 with x-vibefolio extension losslessly', async () => {
      const pat = await mintPat('fb-owner', 'Import Export PAT', [
        'profiles:read',
        'profiles:write',
      ]);

      const exportRes = await fetch(`${baseUrl}/api/v1/branches/main/export/json-resume`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(exportRes.status).toBe(200);
      const exported = (await exportRes.json()) as Record<string, unknown>;
      expect(exported.$schema).toContain('jsonresume');
      expect(exported['x-vibefolio']).toBeDefined();

      const importRes = await fetch(`${baseUrl}/api/v1/branches/imported-jr/import/json-resume`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          jsonResume: exported,
          commitMessage: 'Round-trip JSON Resume import',
        }),
      });
      expect(importRes.status).toBe(200);
      const imported = UpsertBranchResponseSchema.strict().parse(await importRes.json());
      expect(imported.branch.branchId).toBe('imported-jr');
      expect(imported.branch.isMain).toBe(false);
      expect(imported.branch.data.basics.name).toBe(SAMPLE_MAIN_PROFILE.basics.name);
      expect(imported.branch.data.work.length).toBe(SAMPLE_MAIN_PROFILE.work.length);
      expect(imported.branch.data.grants.length).toBe(SAMPLE_MAIN_PROFILE.grants.length);
      expect(imported.commit.message).toBe('Round-trip JSON Resume import');
    });

    it('exports BibTeX as text/plain and imports BibTeX in append & replace modes (rejecting 0-entry input with 400)', async () => {
      const pat = await mintPat('fb-owner', 'BibTeX PAT', ['profiles:read', 'profiles:write']);

      const exportBibRes = await fetch(`${baseUrl}/api/v1/branches/main/export/bibtex`, {
        headers: { Authorization: `Bearer ${pat.plaintextToken}` },
      });
      expect(exportBibRes.status).toBe(200);
      expect(exportBibRes.headers.get('content-type')).toContain('text/plain');
      const bibText = await exportBibRes.text();
      expect(bibText).toContain('@');
      expect(bibText).toContain('title =');

      // Invalid/empty BibTeX -> 400
      const badBibRes = await fetch(`${baseUrl}/api/v1/branches/imported-jr/import/bibtex`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bibtex: 'not a valid bibtex entry at all',
          mode: 'append',
        }),
      });
      expect(badBibRes.status).toBe(400);
      expect(ErrorResponseSchema.strict().parse(await badBibRes.json()).code).toBe('EMPTY_BIBTEX');

      const sampleBibtex = `@article{chen2026verifiable,
  title = {Verifiable Field-Level Redaction for Academic CVs},
  author = {Linnea Chen and Alex Rivera},
  journal = {ACM Transactions on Privacy and Security},
  year = {2026},
  doi = {10.1145/1234567.1234568},
}`;

      // Append mode
      const beforeCount = (await store.getBranch(ownerUid, 'imported-jr'))!.data.publications
        .length;
      const appendRes = await fetch(`${baseUrl}/api/v1/branches/imported-jr/import/bibtex`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bibtex: sampleBibtex,
          mode: 'append',
          commitMessage: 'Append BibTeX publication',
        }),
      });
      expect(appendRes.status).toBe(200);
      const appended = ImportBibtexResponseSchema.strict().parse(await appendRes.json());
      expect(appended.importedCount).toBe(1);
      expect(appended.branch.data.publications.length).toBe(beforeCount + 1);
      expect(
        appended.branch.data.publications.some(
          (p) => p.title === 'Verifiable Field-Level Redaction for Academic CVs'
        )
      ).toBe(true);

      // Replace mode
      const replaceRes = await fetch(`${baseUrl}/api/v1/branches/imported-jr/import/bibtex`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${pat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          bibtex: sampleBibtex,
          mode: 'replace',
          commitMessage: 'Replace publications from BibTeX',
        }),
      });
      expect(replaceRes.status).toBe(200);
      const replaced = ImportBibtexResponseSchema.strict().parse(await replaceRes.json());
      expect(replaced.importedCount).toBe(1);
      expect(replaced.branch.data.publications).toHaveLength(1);
      expect(replaced.branch.data.publications[0]?.type).toBe('journal');
    });
  });

  describe('5. Programmatic Share Links (/api/v1/shares) & Resolution Lifecycle', () => {
    it('creates (201), lists (200), resolves via /api/shares/:shareId (200), revokes (200), and blocks post-revocation resolve (403)', async () => {
      currentNow = new Date('2026-06-15T14:00:00.000Z');
      const sharePat = await mintPat('fb-owner', 'Shares Manager PAT', [
        'shares:read',
        'shares:write',
      ]);
      const otherSharePat = await mintPat('fb-other', 'Other User Share PAT', [
        'shares:read',
        'shares:write',
      ]);

      // Creating share for missing branch -> 404
      const missingBranchShare = await fetch(`${baseUrl}/api/v1/shares`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sharePat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          branchId: 'no-such-branch',
          label: 'Broken Share',
        }),
      });
      expect(missingBranchShare.status).toBe(404);
      ErrorResponseSchema.strict().parse(await missingBranchShare.json());

      // Create share link -> 201
      const createRes = await fetch(`${baseUrl}/api/v1/shares`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sharePat.plaintextToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          branchId: 'main',
          label: 'Recruiter Blind Review Link',
          audienceTier: 'public',
          blindReview: true,
          maskOrganizations: true,
          expiresInDays: 14,
        }),
      });
      expect(createRes.status).toBe(201);
      const created = CreateShareLinkResponseSchema.strict().parse(await createRes.json());
      const { shareId } = created.shareLink;
      expect(created.shareUrl).toBe(`${baseUrl}/s/${shareId}`);
      expect(created.shareLink.ownerId).toBe(ownerUid);
      expect(created.shareLink.blindReview).toBe(true);
      expect(created.shareLink.maskOrganizations).toBe(true);
      expect(created.shareLink.revoked).toBe(false);

      // List share links -> 200
      const listRes = await fetch(`${baseUrl}/api/v1/shares`, {
        headers: { Authorization: `Bearer ${sharePat.plaintextToken}` },
      });
      expect(listRes.status).toBe(200);
      const listed = ListShareLinksResponseSchema.strict().parse(await listRes.json());
      expect(listed.shareLinks.some((s) => s.shareId === shareId)).toBe(true);

      // Resolve via /api/shares/:shareId -> 200 (redacted & anonymized)
      const resolveRes = await fetch(`${baseUrl}/api/shares/${shareId}`, {
        headers: { Authorization: `Bearer ${otherSharePat.plaintextToken}` },
      });
      expect(resolveRes.status).toBe(200);
      const resolved = RedactedShareResponseSchema.strict().parse(await resolveRes.json());
      expect(resolved.shareId).toBe(shareId);
      expect(resolved.blindReview).toBe(true);
      expect(resolved.ownerDisplayName).toBe('[Candidate]');
      expect(resolved.profile.basics.name).toBe('[Candidate]');

      // Non-owner cannot revoke -> 403
      const forbiddenRevoke = await fetch(`${baseUrl}/api/v1/shares/${shareId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${otherSharePat.plaintextToken}` },
      });
      expect(forbiddenRevoke.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await forbiddenRevoke.json()).code).toBe(
        'FORBIDDEN_SHARE'
      );

      // Missing share revoke -> 404
      const missingRevoke = await fetch(`${baseUrl}/api/v1/shares/shr_nonexistent123`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sharePat.plaintextToken}` },
      });
      expect(missingRevoke.status).toBe(404);
      ErrorResponseSchema.strict().parse(await missingRevoke.json());

      // Owner revokes -> 200
      const revokeRes = await fetch(`${baseUrl}/api/v1/shares/${shareId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${sharePat.plaintextToken}` },
      });
      expect(revokeRes.status).toBe(200);
      expect(RevokeShareLinkResponseSchema.strict().parse(await revokeRes.json())).toEqual({
        ok: true,
        shareId,
        revoked: true,
      });

      // Post-revocation resolve -> 403 SHARE_REVOKED
      const postRevokeResolve = await fetch(`${baseUrl}/api/shares/${shareId}`, {
        headers: { Authorization: `Bearer ${otherSharePat.plaintextToken}` },
      });
      expect(postRevokeResolve.status).toBe(403);
      expect(ErrorResponseSchema.strict().parse(await postRevokeResolve.json()).code).toBe(
        'SHARE_REVOKED'
      );
    });
  });
});
