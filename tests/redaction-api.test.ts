import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SAMPLE_CJK_PROFILE, SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';
import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_VISIBILITY_POLICY,
  type CareerProfile,
  type PublicProfileCard,
  type RedactedShareResponse,
  type ResumeBranch,
  type ShareLink,
  type SharingCircle,
  type VisibilityPolicy,
} from '../src/types/career';
import {
  buildAtprotoClientMetadata,
  fetchBlueskyMutuals,
  InvalidActorError,
  VIBEFOLIO_LEXICONS,
} from '../server/atproto';
import {
  applyBlindReview,
  redactAndAnonymizeProfile,
  redactProfileForAudience,
} from '../server/redaction';
import {
  createApp,
  type ServerStore,
  type ShareViewerGrantRecord,
  type VerifiedViewer,
} from '../server/index';

function makeCanaryProfile(): CareerProfile {
  const clone: CareerProfile = structuredClone(SAMPLE_MAIN_PROFILE);
  clone.basics.email = 'SECRET_EMAIL_444@private.example';
  clone.basics.phone = '+1-555-SECRET-999';
  clone.basics.url = 'https://linneachen.dev';
  clone.basics.photoUrl = 'https://cdn.example.com/SECRET_PHOTO_111.jpg';
  clone.basics.pronouns = 'SECRET_PRONOUNS_XYZ';
  clone.basics.location.address = 'SECRET_ADDR_777 Market St';
  clone.basics.location.postalCode = 'SECRET_POSTAL_666';
  if (!clone.education[0] || !clone.work[0] || !clone.work[1] || !clone.references[0]) {
    throw new Error('Expected sample profile to contain education, work, and references');
  }
  clone.education[0].score = 'SECRET_GPA_555';
  clone.work[0].compensation = 'SECRET_COMP_888';
  clone.work[1].compensation = 'SECRET_COMP_889';
  clone.references[0].email = 'SECRET_REF_EMAIL_333@example.edu';
  clone.projects.push({
    id: 'proj-secret-circle',
    name: 'SECRET_CIRCLE_PROJECT_222',
    description: 'Only mentors and recruiters circle may inspect this.',
    highlights: ['Confidential prototype'],
    keywords: ['Secret'],
  });
  return clone;
}

describe('Field-Level Visibility & Redaction Engine', () => {
  const richPolicy: VisibilityPolicy = {
    defaultLevel: 'public',
    sections: {
      references: { level: 'private' },
      grants: { level: 'followers' },
      service: { level: 'mutuals' },
      awards: { level: 'circles', circleIds: ['circle-mentors'] },
    },
    items: {
      'proj-secret-circle': { level: 'circles', circleIds: ['circle-mentors', 'circle-recruiters'] },
      'work-pacific': { level: 'private' },
      'talk-hk': { level: 'mutuals' },
    },
    sensitiveFields: {
      email: { level: 'followers' },
      phone: { level: 'private' },
      'location.address': { level: 'private' },
      'location.postalCode': { level: 'private' },
      url: { level: 'followers' },
      photoUrl: { level: 'mutuals' },
      pronouns: { level: 'circles', circleIds: ['circle-mentors'] },
      'education.score': { level: 'mutuals' },
      'work.compensation': { level: 'private' },
    },
  };

  it('enforces public tier strictly with zero leaks of restricted fields/items/sections', () => {
    const raw = makeCanaryProfile();
    const beforeSnapshot = JSON.stringify(raw);

    const result = redactProfileForAudience(raw, richPolicy, { viewerLevel: 'public' });
    const serialized = JSON.stringify(result.profile);

    // Pure function: never mutates input
    expect(JSON.stringify(raw)).toBe(beforeSnapshot);

    // Hidden sections
    expect(result.redactionSummary.hiddenSections).toEqual(
      expect.arrayContaining(['references', 'grants', 'service', 'awards'])
    );
    expect(result.profile.references).toEqual([]);
    expect(result.profile.grants).toEqual([]);
    expect(result.profile.service).toEqual([]);
    expect(result.profile.awards).toEqual([]);

    // Hidden items
    expect(result.redactionSummary.hiddenItemCount).toBe(3);
    expect(result.profile.projects.some((p) => p.id === 'proj-secret-circle')).toBe(false);
    expect(result.profile.work.some((w) => w.id === 'work-pacific')).toBe(false);
    expect(result.profile.talks.some((t) => t.id === 'talk-hk')).toBe(false);

    // Zero leaks across entire serialized JSON
    for (const secret of [
      'SECRET_EMAIL_444',
      'SECRET_999',
      'SECRET_PHOTO_111',
      'SECRET_PRONOUNS_XYZ',
      'SECRET_ADDR_777',
      'SECRET_POSTAL_666',
      'SECRET_GPA_555',
      'SECRET_COMP_888',
      'SECRET_COMP_889',
      'SECRET_REF_EMAIL_333',
      'SECRET_CIRCLE_PROJECT_222',
      'Pacific Data Systems',
    ]) {
      expect(serialized).not.toContain(secret);
    }

    expect(result.redactionSummary.redactedFields).toEqual(
      expect.arrayContaining([
        'email',
        'phone',
        'location.address',
        'location.postalCode',
        'url',
        'photoUrl',
        'pronouns',
        'education.score',
        'work.compensation',
      ])
    );
  });

  it('enforces followers tier (reveals email, url, grants; still hides mutuals, circles, private)', () => {
    const raw = makeCanaryProfile();
    const result = redactProfileForAudience(raw, richPolicy, { viewerLevel: 'followers' });
    const serialized = JSON.stringify(result.profile);

    expect(result.profile.basics.email).toBe('SECRET_EMAIL_444@private.example');
    expect(result.profile.basics.url).toBe('https://linneachen.dev');
    expect(result.profile.grants.length).toBeGreaterThan(0);

    // Still hidden
    expect(result.profile.service).toEqual([]);
    expect(result.profile.awards).toEqual([]);
    expect(serialized).not.toContain('SECRET_GPA_555');
    expect(serialized).not.toContain('SECRET_PHOTO_111');
    expect(serialized).not.toContain('SECRET_COMP_888');
    expect(serialized).not.toContain('SECRET_999');
    expect(serialized).not.toContain('SECRET_CIRCLE_PROJECT_222');
  });

  it('enforces mutuals tier (reveals followers + mutuals; still hides circles & private)', () => {
    const raw = makeCanaryProfile();
    const result = redactProfileForAudience(raw, richPolicy, { viewerLevel: 'mutuals' });
    const serialized = JSON.stringify(result.profile);

    expect(result.profile.basics.email).toBe('SECRET_EMAIL_444@private.example');
    expect(result.profile.basics.photoUrl).toBe('https://cdn.example.com/SECRET_PHOTO_111.jpg');
    expect(result.profile.education[0]?.score).toBe('SECRET_GPA_555');
    expect(result.profile.service.length).toBeGreaterThan(0);
    expect(result.profile.talks.some((t) => t.id === 'talk-hk')).toBe(true);

    // Circles & private remain hidden
    expect(result.profile.awards).toEqual([]);
    expect(serialized).not.toContain('SECRET_PRONOUNS_XYZ');
    expect(serialized).not.toContain('SECRET_CIRCLE_PROJECT_222');
    expect(serialized).not.toContain('SECRET_COMP_888');
    expect(serialized).not.toContain('SECRET_ADDR_777');
    expect(serialized).not.toContain('SECRET_REF_EMAIL_333');
  });

  it('enforces custom circles accurately (grants only matching circles, rejects non-matching)', () => {
    const raw = makeCanaryProfile();

    const mentorResult = redactProfileForAudience(raw, richPolicy, {
      viewerLevel: 'circles',
      viewerCircleIds: ['circle-mentors'],
    });
    expect(mentorResult.profile.awards.length).toBeGreaterThan(0);
    expect(mentorResult.profile.basics.pronouns).toBe('SECRET_PRONOUNS_XYZ');
    expect(mentorResult.profile.projects.some((p) => p.id === 'proj-secret-circle')).toBe(true);
    // Still cannot see followers/mutuals/private
    expect(mentorResult.profile.basics.email).toBe('');
    expect(JSON.stringify(mentorResult.profile)).not.toContain('SECRET_COMP_888');

    const recruiterResult = redactProfileForAudience(raw, richPolicy, {
      viewerLevel: 'circles',
      viewerCircleIds: ['circle-recruiters'],
    });
    expect(recruiterResult.profile.projects.some((p) => p.id === 'proj-secret-circle')).toBe(true);
    expect(recruiterResult.profile.awards).toEqual([]);
    expect(recruiterResult.profile.basics.pronouns).toBeUndefined();

    const unrelatedCircleResult = redactProfileForAudience(raw, richPolicy, {
      viewerLevel: 'circles',
      viewerCircleIds: ['circle-other'],
    });
    expect(unrelatedCircleResult.profile.projects.some((p) => p.id === 'proj-secret-circle')).toBe(
      false
    );
    expect(unrelatedCircleResult.profile.awards).toEqual([]);
  });

  it('reveals private fields ONLY when isOwner is true (never for non-owner viewerLevel: private)', () => {
    const raw = makeCanaryProfile();

    const nonOwnerPrivate = redactProfileForAudience(raw, richPolicy, {
      isOwner: false,
      viewerLevel: 'private',
    });
    expect(JSON.stringify(nonOwnerPrivate.profile)).not.toContain('SECRET_COMP_888');
    expect(nonOwnerPrivate.profile.references).toEqual([]);

    const ownerView = redactProfileForAudience(raw, richPolicy, {
      isOwner: true,
      viewerLevel: 'private',
    });
    expect(ownerView.profile.work[0]?.compensation).toBe('SECRET_COMP_888');
    expect(ownerView.profile.basics.phone).toBe('+1-555-SECRET-999');
    expect(ownerView.profile.references.length).toBe(1);
    expect(ownerView.redactionSummary.hiddenSections).toEqual([]);
    expect(ownerView.redactionSummary.hiddenItemCount).toBe(0);
    expect(ownerView.redactionSummary.redactedFields).toEqual([]);
  });
});

describe('Blind-Review Anonymization Engine', () => {
  it('anonymizes identity, contact info, graduation years, self-author citations, and references with zero leaks', () => {
    const raw = makeCanaryProfile();
    const { profile, redactionSummary } = applyBlindReview(raw, false);
    const serialized = JSON.stringify(profile);

    expect(redactionSummary.anonymized).toBe(true);
    expect(profile.basics.name).toBe('[Candidate]');
    expect(profile.basics.nativeName).toBeUndefined();
    expect(profile.basics.email).toBe('');
    expect(profile.basics.phone).toBeUndefined();
    expect(profile.basics.url).toBeUndefined();
    expect(profile.basics.photoUrl).toBeUndefined();
    expect(profile.basics.pronouns).toBeUndefined();
    expect(profile.basics.location.address).toBeUndefined();
    expect(profile.basics.location.postalCode).toBeUndefined();
    expect(profile.basics.profiles).toEqual([]);
    expect(profile.references).toEqual([]);

    // Education graduation dates stripped
    for (const edu of profile.education) {
      expect(edu.startDate).toBe('[Redacted]');
      expect(edu.endDate).toBe('[Redacted]');
    }

    // Publications & patents replace self-name with [Candidate], keeping co-authors
    expect(profile.publications[0]?.authors).toEqual([
      '[Candidate]',
      'Kenji Takahashi',
      'Elena Rostova',
    ]);
    expect(profile.publications[1]?.authors).toEqual(['[Candidate]', 'Marcus Vance']);
    expect(profile.patents[0]?.inventors).toEqual(['[Candidate]', 'Kenji Takahashi']);

    // Zero leaks across serialized output
    for (const forbidden of [
      'Dr. Linnea Chen',
      'Linnea Chen',
      '陳思涵',
      'SECRET_EMAIL_444',
      'SECRET_999',
      'SECRET_PHOTO_111',
      'SECRET_PRONOUNS_XYZ',
      'SECRET_ADDR_777',
      'SECRET_POSTAL_666',
      'linneachen.dev',
      'linnea.bsky.social',
      '0000-0002-1825-0097',
      'github.com/linneachen',
      '2013-09',
      '2017-06',
      '2009-09',
      '2013-06',
      'SECRET_REF_EMAIL_333',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
  });

  it('deterministically masks employers ([Organization A/B/C]) and universities ([Institution 1/2/3]) across work/education/teaching/advising', () => {
    const raw = makeCanaryProfile();
    const { profile } = applyBlindReview(raw, true);
    const serialized = JSON.stringify(profile);

    expect(profile.work[0]?.company).toBe('[Organization A]');
    expect(profile.work[1]?.company).toBe('[Organization B]');
    expect(profile.work[2]?.company).toBe('[Organization C]');
    expect(profile.work[0]?.url).toBeUndefined();
    expect(profile.work[1]?.url).toBeUndefined();

    // Stanford University maps to [Institution 1] consistently across education, teaching, and advising
    expect(profile.education[0]?.institution).toBe('[Institution 1]');
    expect(profile.education[1]?.institution).toBe('[Institution 2]');
    expect(profile.teaching[0]?.institution).toContain('[Institution 1]');
    expect(profile.advising[0]?.institution).toBe('[Institution 1]');

    // Zero leaks of real company or university names (Latin or CJK) anywhere
    for (const org of [
      'Helix Compute Labs',
      'helixcompute.example.com',
      'Kuroshio Cloud Research',
      '黒潮クラウド研究所',
      'kuroshio.example.jp',
      'Pacific Data Systems',
      'Stanford University',
      'HKUST',
      'Hong Kong University of Science and Technology',
    ]) {
      expect(serialized).not.toContain(org);
    }
  });

  it('scrubs bilingual CJK candidate names cleanly in blind review', () => {
    const { profile } = redactAndAnonymizeProfile(
      SAMPLE_CJK_PROFILE,
      DEFAULT_VISIBILITY_POLICY,
      { viewerLevel: 'public' },
      { blindReview: true, maskOrganizations: true }
    );
    const serialized = JSON.stringify(profile);
    expect(profile.basics.name).toBe('[Candidate]');
    expect(serialized).not.toContain('陳思涵');
    expect(serialized).not.toContain('Linnea Chen');
    expect(serialized).not.toContain('Stanford University');
    expect(serialized).not.toContain('Helix Compute Labs');
    expect(serialized).not.toContain('$410,000');
  });
});

describe('ATProto OAuth Metadata, Lexicons & Direct XRPC Mutuals', () => {
  it('builds valid ATProto OAuth client metadata with DPoP enabled', () => {
    const meta = buildAtprotoClientMetadata('https://vibefolio.cloud.run/');
    expect(meta.client_id).toBe('https://vibefolio.cloud.run/client-metadata.json');
    expect(meta.client_name).toBe('VibeFolio');
    expect(meta.client_uri).toBe('https://vibefolio.cloud.run');
    expect(meta.redirect_uris).toContain('https://vibefolio.cloud.run/atproto/callback');
    expect(meta.scope).toBe('atproto transition:generic');
    expect(meta.grant_types).toEqual(['authorization_code', 'refresh_token']);
    expect(meta.response_types).toEqual(['code']);
    expect(meta.token_endpoint_auth_method).toBe('none');
    expect(meta.dpop_bound_access_tokens).toBe(true);
  });

  it('exports valid app.vibefolio.profile and app.vibefolio.template Lexicon JSON schemas', () => {
    expect(VIBEFOLIO_LEXICONS['app.vibefolio.profile'].lexicon).toBe(1);
    expect(VIBEFOLIO_LEXICONS['app.vibefolio.profile'].id).toBe('app.vibefolio.profile');
    expect(VIBEFOLIO_LEXICONS['app.vibefolio.profile'].defs.main.type).toBe('record');

    expect(VIBEFOLIO_LEXICONS['app.vibefolio.template'].lexicon).toBe(1);
    expect(VIBEFOLIO_LEXICONS['app.vibefolio.template'].id).toBe('app.vibefolio.template');
    expect(VIBEFOLIO_LEXICONS['app.vibefolio.template'].defs.main.type).toBe('record');
  });

  it('computes Bluesky mutuals via direct XRPC with pagination cap and validates actor input', async () => {
    await expect(fetchBlueskyMutuals('not valid actor!')).rejects.toBeInstanceOf(InvalidActorError);

    const mockFetch: typeof fetch = async (input) => {
      const url = new URL(String(input));
      const cursor = url.searchParams.get('cursor');

      if (url.pathname.endsWith('app.bsky.graph.getFollows')) {
        if (!cursor) {
          return new Response(
            JSON.stringify({
              subject: { did: 'did:plc:linnea' },
              follows: [
                { did: 'did:plc:alice', handle: 'alice.bsky.social', displayName: 'Alice' },
                { did: 'did:plc:bob', handle: 'bob.bsky.social', displayName: 'Bob' },
              ],
              cursor: 'page-2',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            follows: [{ did: 'did:plc:carol', handle: 'carol.bsky.social' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      if (url.pathname.endsWith('app.bsky.graph.getFollowers')) {
        return new Response(
          JSON.stringify({
            subject: { did: 'did:plc:linnea' },
            followers: [
              { did: 'did:plc:carol', handle: 'carol.bsky.social' },
              { did: 'did:plc:alice', handle: 'alice.bsky.social' },
              { did: 'did:plc:dave', handle: 'dave.bsky.social' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      return new Response('Not Found', { status: 404 });
    };

    const res = await fetchBlueskyMutuals('@linnea.bsky.social', {
      fetchImpl: mockFetch,
      maxPages: 5,
    });

    expect(res.actor).toBe('linnea.bsky.social');
    expect(res.actorDid).toBe('did:plc:linnea');
    expect(res.followsCount).toBe(3);
    expect(res.followersCount).toBe(3);
    expect(res.truncated).toBe(false);
    expect(res.mutuals.map((m) => m.did)).toEqual(['did:plc:alice', 'did:plc:carol']);
  });
});

describe('Cloud Run Express API Endpoints', () => {
  const fixedNow = new Date('2026-06-15T12:00:00.000Z');
  const ownerId = 'owner-linnea';
  const grantedRecords = new Map<string, ShareViewerGrantRecord>();

  const tokens: Record<string, VerifiedViewer> = {
    'tok-owner': { uid: ownerId, email: 'linnea@example.edu', name: 'Dr. Linnea Chen' },
    'tok-stranger': { uid: 'viewer-stranger', email: 'stranger@example.com', name: 'Stranger' },
    'tok-follower': { uid: 'viewer-follower', email: 'follower@example.com', name: 'Follower' },
    'tok-mutual': { uid: 'viewer-mutual', email: 'mutual@example.com', name: 'Mutual' },
    'tok-mentor': { uid: 'viewer-mentor', email: 'mentor@example.com', name: 'Mentor' },
    'tok-bsky-circle': { uid: 'viewer-bsky', email: 'bsky@example.com', name: 'Bsky Friend' },
  };

  const mainBranch: ResumeBranch = {
    ownerId,
    branchId: 'main',
    name: 'Master Profile',
    isMain: true,
    headCommitId: 'cmt-1',
    locale: 'en',
    templateId: 'typst-swiss-grid',
    designTokens: DEFAULT_DESIGN_TOKENS,
    data: makeCanaryProfile(),
    visibility: {
      defaultLevel: 'public',
      sections: {
        references: { level: 'private' },
        awards: { level: 'circles', circleIds: ['circle-mentors'] },
      },
      items: {
        'proj-secret-circle': { level: 'circles', circleIds: ['circle-mentors', 'circle-bsky'] },
      },
      sensitiveFields: {
        email: { level: 'followers' },
        phone: { level: 'private' },
        'location.address': { level: 'private' },
        'location.postalCode': { level: 'private' },
        'education.score': { level: 'mutuals' },
        'work.compensation': { level: 'private' },
      },
    },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
  };

  const shareLinks: Record<string, ShareLink> = {
    'share-public-ok': {
      shareId: 'share-public-ok',
      ownerId,
      branchId: 'main',
      templateId: 'typst-swiss-grid',
      label: 'Public Recruiter Snapshot',
      audienceTier: 'public',
      allowedCircleIds: [],
      blindReview: false,
      maskOrganizations: false,
      revoked: false,
      expiresAt: '2026-07-01T00:00:00.000Z',
      createdAt: '2026-06-01T00:00:00.000Z',
    },
    'share-blind-ok': {
      shareId: 'share-blind-ok',
      ownerId,
      branchId: 'main',
      templateId: 'latex-academic-cv',
      label: 'Double-Blind Review',
      audienceTier: 'public',
      allowedCircleIds: [],
      blindReview: true,
      maskOrganizations: true,
      revoked: false,
      expiresAt: '2026-07-01T00:00:00.000Z',
      createdAt: '2026-06-01T00:00:00.000Z',
    },
    'share-revoked': {
      shareId: 'share-revoked',
      ownerId,
      branchId: 'main',
      templateId: 'typst-swiss-grid',
      label: 'Revoked Link',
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
      label: 'Expired Link',
      audienceTier: 'public',
      allowedCircleIds: [],
      blindReview: false,
      maskOrganizations: false,
      revoked: false,
      expiresAt: '2026-06-01T00:00:00.000Z',
      createdAt: '2026-05-01T00:00:00.000Z',
    },
    'share-mentors-only': {
      shareId: 'share-mentors-only',
      ownerId,
      branchId: 'main',
      templateId: 'typst-swiss-grid',
      label: 'Mentors Circle Share',
      audienceTier: 'circles',
      allowedCircleIds: ['circle-mentors', 'circle-bsky'],
      blindReview: false,
      maskOrganizations: false,
      revoked: false,
      expiresAt: '2026-07-01T00:00:00.000Z',
      createdAt: '2026-06-01T00:00:00.000Z',
    },
  };

  const follows = new Set<string>([
    `viewer-follower__${ownerId}`,
    `viewer-mutual__${ownerId}`,
    `${ownerId}__viewer-mutual`,
  ]);

  const circles: SharingCircle[] = [
    {
      circleId: 'circle-mentors',
      ownerId,
      name: 'Mentors',
      source: 'manual',
      memberUids: ['viewer-mentor'],
      memberEmails: [],
      memberAtprotoDids: [],
      updatedAt: '2026-06-01T00:00:00.000Z',
    },
    {
      circleId: 'circle-bsky',
      ownerId,
      name: 'Bluesky Mutuals',
      source: 'bluesky-mutuals',
      memberUids: [],
      memberEmails: [],
      memberAtprotoDids: ['did:plc:bskyfriend'],
      updatedAt: '2026-06-01T00:00:00.000Z',
    },
  ];

  const publicProfiles: Record<string, PublicProfileCard> = {
    [ownerId]: {
      uid: ownerId,
      displayName: 'Dr. Linnea Chen',
      handle: 'linnea',
      updatedAt: '2026-06-01T00:00:00.000Z',
    },
    'viewer-bsky': {
      uid: 'viewer-bsky',
      displayName: 'Bsky Friend',
      atprotoDid: 'did:plc:bskyfriend',
      updatedAt: '2026-06-01T00:00:00.000Z',
    },
  };

  const verifiedAtprotoDids: Record<string, string> = {
    'viewer-bsky': 'did:plc:bskyfriend',
  };

  const fakeStore: ServerStore = {
    async getShareLink(shareId) {
      return shareLinks[shareId] ?? null;
    },
    async getBranch(uid, branchId) {
      if (uid === ownerId && branchId === 'main') return mainBranch;
      return null;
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
      grantedRecords.set(`${grant.shareId}__${grant.viewerUid}`, grant);
    },
  };

  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp({
      store: fakeStore,
      now: () => fixedNow,
      verifyIdToken: async (token) => {
        const user = tokens[token];
        if (!user) throw new Error('Invalid token');
        return user;
      },
      fetchMutuals: async (actor) => {
        if (actor === 'bad!actor') throw new InvalidActorError('Invalid actor');
        return {
          actor,
          actorDid: 'did:plc:linnea',
          followsCount: 1,
          followersCount: 1,
          mutuals: [{ did: 'did:plc:bskyfriend', handle: 'friend.bsky.social' }],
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

  it('serves GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; service: string };
    expect(body.status).toBe('ok');
    expect(body.service).toBe('vibefolio');
  });

  it('serves dynamic ATProto OAuth client metadata on both /client-metadata.json and /.well-known/atproto-client-metadata.json', async () => {
    const r1 = await fetch(`${baseUrl}/client-metadata.json`, {
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'vibefolio.cloud.run',
      },
    });
    expect(r1.status).toBe(200);
    const m1 = (await r1.json()) as Record<string, unknown>;
    expect(m1.client_id).toBe('https://vibefolio.cloud.run/client-metadata.json');
    expect(m1.client_uri).toBe('https://vibefolio.cloud.run');
    expect(m1.scope).toBe('atproto transition:generic');
    expect(m1.token_endpoint_auth_method).toBe('none');
    expect(m1.dpop_bound_access_tokens).toBe(true);

    const r2 = await fetch(`${baseUrl}/.well-known/atproto-client-metadata.json`, {
      headers: {
        'x-forwarded-proto': 'https',
        'x-forwarded-host': 'vibefolio.cloud.run',
      },
    });
    expect(r2.status).toBe(200);
    const m2 = (await r2.json()) as Record<string, unknown>;
    expect(m2.client_id).toBe(
      'https://vibefolio.cloud.run/.well-known/atproto-client-metadata.json'
    );
    expect(m2.dpop_bound_access_tokens).toBe(true);

    const rLex = await fetch(`${baseUrl}/api/atproto/lexicons`);
    expect(rLex.status).toBe(200);
    const lexBody = (await rLex.json()) as { lexicons: Record<string, unknown> };
    expect(lexBody.lexicons['app.vibefolio.profile']).toBeDefined();
    expect(lexBody.lexicons['app.vibefolio.template']).toBeDefined();
  });

  it('rejects unauthenticated and invalid-token share-link requests with 401 (LOCKED Q10)', async () => {
    const noAuth = await fetch(`${baseUrl}/api/shares/share-public-ok`);
    expect(noAuth.status).toBe(401);

    const badToken = await fetch(`${baseUrl}/api/shares/share-public-ok`, {
      headers: { Authorization: 'Bearer forged-token' },
    });
    expect(badToken.status).toBe(401);
  });

  it('enforces 404 missing, 403 revoked, 410 expired, and 403 unauthorized circle on share links', async () => {
    const missing = await fetch(`${baseUrl}/api/shares/does-not-exist`, {
      headers: { Authorization: 'Bearer tok-stranger' },
    });
    expect(missing.status).toBe(404);

    const revoked = await fetch(`${baseUrl}/api/shares/share-revoked`, {
      headers: { Authorization: 'Bearer tok-stranger' },
    });
    expect(revoked.status).toBe(403);

    const expired = await fetch(`${baseUrl}/api/shares/share-expired`, {
      headers: { Authorization: 'Bearer tok-stranger' },
    });
    expect(expired.status).toBe(410);

    const deniedCircle = await fetch(`${baseUrl}/api/shares/share-mentors-only`, {
      headers: { Authorization: 'Bearer tok-stranger' },
    });
    expect(deniedCircle.status).toBe(403);
  });

  it('returns 200 redacted share response, upserts shareGrants, and leaks zero private secrets', async () => {
    const res = await fetch(`${baseUrl}/api/shares/share-public-ok`, {
      headers: { Authorization: 'Bearer tok-stranger' },
    });
    expect(res.status).toBe(200);
    const rawText = await res.text();
    const payload = JSON.parse(rawText) as RedactedShareResponse;

    expect(payload.shareId).toBe('share-public-ok');
    expect(payload.blindReview).toBe(false);
    expect(payload.profile.basics.name).toBe('Dr. Linnea Chen');
    expect(payload.profile.basics.email).toBe('');
    expect(payload.profile.references).toEqual([]);

    // Zero leaks in entire HTTP JSON payload
    for (const secret of [
      'SECRET_EMAIL_444',
      'SECRET_999',
      'SECRET_ADDR_777',
      'SECRET_POSTAL_666',
      'SECRET_GPA_555',
      'SECRET_COMP_888',
      'SECRET_REF_EMAIL_333',
      'SECRET_CIRCLE_PROJECT_222',
    ]) {
      expect(rawText).not.toContain(secret);
    }

    // Server-owned viewer grant was upserted for live review comments
    const grant = grantedRecords.get('share-public-ok__viewer-stranger');
    expect(grant).toBeDefined();
    expect(grant?.ownerId).toBe(ownerId);
    expect(grant?.expiresAt).toBe('2026-07-01T00:00:00.000Z');
  });

  it('returns 200 blind-review + org-masked share response with zero identity or org leaks', async () => {
    const res = await fetch(`${baseUrl}/api/shares/share-blind-ok`, {
      headers: { Authorization: 'Bearer tok-stranger' },
    });
    expect(res.status).toBe(200);
    const rawText = await res.text();
    const payload = JSON.parse(rawText) as RedactedShareResponse;

    expect(payload.blindReview).toBe(true);
    expect(payload.maskOrganizations).toBe(true);
    expect(payload.ownerDisplayName).toBe('[Candidate]');
    expect(payload.profile.basics.name).toBe('[Candidate]');
    expect(payload.profile.work[0]?.company).toBe('[Organization A]');
    expect(payload.profile.education[0]?.institution).toBe('[Institution 1]');
    expect(payload.redactionSummary.anonymized).toBe(true);

    for (const forbidden of [
      'Linnea Chen',
      '陳思涵',
      'SECRET_EMAIL_444',
      'SECRET_999',
      'SECRET_COMP_888',
      'Helix Compute Labs',
      'Stanford University',
      'linneachen.dev',
      '2013-09',
      '2017-06',
    ]) {
      expect(rawText).not.toContain(forbidden);
    }
  });

  it('grants circle-restricted share link access to matching circle members (by UID and by ATProto DID)', async () => {
    const mentorRes = await fetch(`${baseUrl}/api/shares/share-mentors-only`, {
      headers: { Authorization: 'Bearer tok-mentor' },
    });
    expect(mentorRes.status).toBe(200);
    const mentorBody = (await mentorRes.json()) as RedactedShareResponse;
    expect(mentorBody.profile.awards.length).toBeGreaterThan(0);
    expect(mentorBody.profile.projects.some((p) => p.id === 'proj-secret-circle')).toBe(true);

    // Bluesky mutual matched via publicProfiles/{viewerUid}.atprotoDid
    const bskyRes = await fetch(`${baseUrl}/api/shares/share-mentors-only`, {
      headers: { Authorization: 'Bearer tok-bsky-circle' },
    });
    expect(bskyRes.status).toBe(200);
    const bskyBody = (await bskyRes.json()) as RedactedShareResponse;
    expect(bskyBody.profile.projects.some((p) => p.id === 'proj-secret-circle')).toBe(true);
    // Not in circle-mentors, so awards remain hidden
    expect(bskyBody.profile.awards).toEqual([]);
  });

  it('computes viewer relationships accurately on GET /api/profiles/:targetUid/:branchId', async () => {
    const unauth = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`);
    expect(unauth.status).toBe(401);

    const followerRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
      headers: { Authorization: 'Bearer tok-follower' },
    });
    expect(followerRes.status).toBe(200);
    const followerBody = (await followerRes.json()) as {
      viewerRelationship: { level: string; isOwner: boolean };
      profile: CareerProfile;
    };
    expect(followerBody.viewerRelationship.level).toBe('followers');
    expect(followerBody.profile.basics.email).toBe('SECRET_EMAIL_444@private.example');
    expect(followerBody.profile.education[0]?.score).toBeUndefined();
    expect(followerBody.profile.work[0]?.compensation).toBeUndefined();

    const mutualRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
      headers: { Authorization: 'Bearer tok-mutual' },
    });
    expect(mutualRes.status).toBe(200);
    const mutualBody = (await mutualRes.json()) as {
      viewerRelationship: { level: string; isOwner: boolean };
      profile: CareerProfile;
    };
    expect(mutualBody.viewerRelationship.level).toBe('mutuals');
    expect(mutualBody.profile.education[0]?.score).toBe('SECRET_GPA_555');
    expect(mutualBody.profile.work[0]?.compensation).toBeUndefined();

    const ownerRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
      headers: { Authorization: 'Bearer tok-owner' },
    });
    expect(ownerRes.status).toBe(200);
    const ownerBody = (await ownerRes.json()) as {
      viewerRelationship: { level: string; isOwner: boolean };
      profile: CareerProfile;
    };
    expect(ownerBody.viewerRelationship.isOwner).toBe(true);
    expect(ownerBody.profile.work[0]?.compensation).toBe('SECRET_COMP_888');
    expect(ownerBody.profile.references.length).toBe(1);
  });

  it('validates custom templates on POST /api/templates/validate and requires auth', async () => {
    const unauth = await fetch(`${baseUrl}/api/templates/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ engine: 'latex', sourceCode: '\\documentclass{article}' }),
    });
    expect(unauth.status).toBe(401);

    const hostile = await fetch(`${baseUrl}/api/templates/validate`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        engine: 'latex',
        sourceCode: '\\documentclass{article}\n\\immediate\\write18{cat /etc/passwd}',
      }),
    });
    expect(hostile.status).toBe(200);
    const hostileBody = (await hostile.json()) as { safe: boolean; findings: Array<{ code: string }> };
    expect(hostileBody.safe).toBe(false);
    expect(hostileBody.findings.some((f) => f.code === 'TEX_SHELL_ESCAPE')).toBe(true);

    const safeRes = await fetch(`${baseUrl}/api/templates/validate`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-owner',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        engine: 'typst',
        sourceCode: '#set page(margin: 1in)\n= Candidate Resume',
      }),
    });
    expect(safeRes.status).toBe(200);
    const safeBody = (await safeRes.json()) as { safe: boolean; findings: unknown[] };
    expect(safeBody.safe).toBe(true);
    expect(safeBody.findings).toEqual([]);
  });

  it('protects GET /api/atproto/mutuals/:actor with Firebase auth and returns mutuals', async () => {
    const unauth = await fetch(`${baseUrl}/api/atproto/mutuals/linnea.bsky.social`);
    expect(unauth.status).toBe(401);

    const okRes = await fetch(`${baseUrl}/api/atproto/mutuals/linnea.bsky.social`, {
      headers: { Authorization: 'Bearer tok-owner' },
    });
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { mutuals: Array<{ handle: string }> };
    expect(body.mutuals).toHaveLength(1);
    expect(body.mutuals[0]?.handle).toBe('friend.bsky.social');

    const badRes = await fetch(`${baseUrl}/api/atproto/mutuals/bad!actor`, {
      headers: { Authorization: 'Bearer tok-owner' },
    });
    expect(badRes.status).toBe(400);
  });
});
