import { z } from 'zod';
import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import {
  AudienceLevelSchema,
  BranchCommitSchema,
  CareerProfileSchema,
  CompileEngineSchema,
  DesignTokensSchema,
  ItemDiffEntrySchema,
  LocaleCodeSchema,
  PullCandidateSchema,
  RedactedShareResponseSchema,
  RedactionSummarySchema,
  ResumeBranchSchema,
  SanitizerFindingSchema,
  SectionKeySchema,
  ShareLinkSchema,
  TemplateArchetypeSchema,
  VisibilityPolicySchema,
} from './career.js';

extendZodWithOpenApi(z);

// --- Shared Primitives & Error Schema ---

export const SafeDocSlugSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-zA-Z0-9._-]+$/, 'Must contain only alphanumeric characters, dots, underscores, or hyphens')
  .refine((v) => !v.includes('..'), 'Path traversal segments are not allowed');

export const ErrorResponseSchema = z
  .object({
    error: z.string(),
    code: z.string().optional(),
    findings: z.array(SanitizerFindingSchema).optional(),
    issues: z.array(z.string()).optional(),
  })
  .openapi('ErrorResponse');

// --- System & ATProto Schemas ---

export const HealthResponseSchema = z
  .object({
    status: z.literal('ok'),
    service: z.literal('vibefolio'),
    timestamp: z.string(),
  })
  .openapi('HealthResponse');

export const AtprotoClientMetadataSchema = z
  .object({
    client_id: z.string().url(),
    client_name: z.string(),
    client_uri: z.string().url(),
    redirect_uris: z.array(z.string().url()),
    scope: z.string(),
    grant_types: z.array(z.string()),
    response_types: z.array(z.string()),
    token_endpoint_auth_method: z.literal('none'),
    application_type: z.literal('web'),
    dpop_bound_access_tokens: z.literal(true),
  })
  .openapi('AtprotoClientMetadata');

export const AtprotoLexiconsResponseSchema = z
  .object({
    lexicons: z.record(z.string(), z.unknown()),
  })
  .openapi('AtprotoLexiconsResponse');

export const BlueskyMutualProfileSchema = z
  .object({
    did: z.string(),
    handle: z.string(),
    displayName: z.string().optional(),
    avatar: z.string().optional(),
  })
  .openapi('BlueskyMutualProfile');

export const BlueskyMutualsResponseSchema = z
  .object({
    actor: z.string(),
    actorDid: z.string(),
    followsCount: z.number().int().nonnegative(),
    followersCount: z.number().int().nonnegative(),
    mutuals: z.array(BlueskyMutualProfileSchema),
    truncated: z.boolean(),
  })
  .openapi('BlueskyMutualsResponse');

export const RedactedUserProfileResponseSchema = z
  .object({
    ownerId: z.string(),
    ownerDisplayName: z.string(),
    branchId: z.string(),
    branchName: z.string(),
    templateId: z.string(),
    locale: LocaleCodeSchema,
    designTokens: DesignTokensSchema,
    viewerRelationship: z.object({
      isOwner: z.boolean(),
      level: AudienceLevelSchema,
      circleIds: z.array(z.string()),
    }),
    profile: CareerProfileSchema,
    redactionSummary: RedactionSummarySchema,
  })
  .openapi('RedactedUserProfileResponse');

// --- Template Schemas ---

export const ValidateTemplateRequestSchema = z
  .object({
    engine: CompileEngineSchema,
    sourceCode: z.string(),
  })
  .openapi('ValidateTemplateRequest');

export const ValidateTemplateResponseSchema = z
  .object({
    safe: z.boolean(),
    findings: z.array(SanitizerFindingSchema),
  })
  .openapi('ValidateTemplateResponse');

export const SaveCustomTemplateRequestSchema = z
  .object({
    templateId: SafeDocSlugSchema,
    authorName: z.string().max(120).optional(),
    name: z.string().trim().min(1).max(120),
    description: z.string().max(500).optional().default(''),
    engine: CompileEngineSchema,
    archetype: TemplateArchetypeSchema.optional().default('classic-single'),
    sourceCode: z.string().min(1).max(100_000),
    defaultTokens: z.record(z.string(), z.unknown()).optional(),
    isPublic: z.boolean().optional().default(false),
    forkedFrom: z.string().max(128).optional(),
  })
  .openapi('SaveCustomTemplateRequest');

export const StoredCustomTemplateRecordSchema = z
  .object({
    templateId: z.string(),
    ownerId: z.string(),
    authorName: z.string(),
    name: z.string(),
    description: z.string(),
    engine: CompileEngineSchema,
    archetype: z.string(),
    sourceCode: z.string(),
    defaultTokens: z.record(z.string(), z.unknown()).optional(),
    isPublic: z.boolean(),
    forkedFrom: z.string().optional(),
    sanitizedAt: z.string(),
    updatedAt: z.string(),
  })
  .openapi('StoredCustomTemplateRecord');

export const SaveCustomTemplateResponseSchema = z
  .object({
    ok: z.literal(true),
    template: StoredCustomTemplateRecordSchema,
    findings: z.array(SanitizerFindingSchema),
  })
  .openapi('SaveCustomTemplateResponse');

// --- Personal Access Tokens (/api/v1/tokens) ---

export const ApiTokenScopeSchema = z
  .enum([
    'profiles:read',
    'profiles:write',
    'shares:read',
    'shares:write',
    'templates:write',
  ])
  .openapi('ApiTokenScope');

export const ApiTokenMetadataSchema = z
  .object({
    tokenId: z.string(),
    ownerId: z.string(),
    label: z.string(),
    tokenPrefix: z.string(),
    scopes: z.array(ApiTokenScopeSchema),
    revoked: z.boolean(),
    expiresAt: z.string(),
    createdAt: z.string(),
    lastUsedAt: z.string().optional(),
  })
  .openapi('ApiTokenMetadata');

export const CreateApiTokenRequestSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    scopes: z
      .array(ApiTokenScopeSchema)
      .min(1)
      .max(5)
      .refine((items) => new Set(items).size === items.length, 'Duplicate scopes are not allowed'),
    expiresInDays: z.number().int().min(1).max(365).optional().default(90),
  })
  .openapi('CreateApiTokenRequest');

export const CreateApiTokenResponseSchema = z
  .object({
    token: ApiTokenMetadataSchema,
    plaintextToken: z.string().describe('Displayed once at creation time; never stored in plaintext.'),
  })
  .openapi('CreateApiTokenResponse');

export const ListApiTokensResponseSchema = z
  .object({
    tokens: z.array(ApiTokenMetadataSchema),
  })
  .openapi('ListApiTokensResponse');

export const RevokeApiTokenResponseSchema = z
  .object({
    ok: z.literal(true),
    tokenId: z.string(),
    revoked: z.literal(true),
  })
  .openapi('RevokeApiTokenResponse');

// --- Programmatic Branches & Versioning (/api/v1/branches) ---

export const ListBranchesResponseSchema = z
  .object({
    branches: z.array(ResumeBranchSchema),
  })
  .openapi('ListBranchesResponse');

export const GetBranchResponseSchema = z
  .object({
    branch: ResumeBranchSchema,
  })
  .openapi('GetBranchResponse');

export const UpsertBranchRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().max(500).optional(),
    locale: LocaleCodeSchema.optional(),
    templateId: SafeDocSlugSchema.optional(),
    designTokens: DesignTokensSchema.optional(),
    data: CareerProfileSchema,
    visibility: VisibilityPolicySchema.optional(),
    commitMessage: z.string().trim().min(1).max(300).optional().default('API update'),
  })
  .openapi('UpsertBranchRequest');

export const UpsertBranchResponseSchema = z
  .object({
    branch: ResumeBranchSchema,
    commit: BranchCommitSchema,
  })
  .openapi('UpsertBranchResponse');

export const DeleteBranchResponseSchema = z
  .object({
    ok: z.literal(true),
    branchId: z.string(),
  })
  .openapi('DeleteBranchResponse');

export const ForkBranchRequestSchema = z
  .object({
    newBranchId: SafeDocSlugSchema.refine((id) => id !== 'main', 'Cannot fork into "main"'),
    name: z.string().trim().min(1).max(120),
    description: z.string().max(500).optional(),
  })
  .openapi('ForkBranchRequest');

export const ListCommitsResponseSchema = z
  .object({
    branchId: z.string(),
    commits: z.array(BranchCommitSchema),
  })
  .openapi('ListCommitsResponse');

export const BranchDiffResponseSchema = z
  .object({
    baseBranchId: z.string(),
    targetBranchId: z.string(),
    diffs: z.array(ItemDiffEntrySchema),
  })
  .openapi('BranchDiffResponse');

export const SelectivePullRequestSchema = z
  .object({
    selectedKeys: z
      .array(
        z.object({
          section: SectionKeySchema,
          itemId: z.string().min(1).max(128),
        })
      )
      .optional(),
    commitMessage: z.string().trim().min(1).max(300).optional(),
  })
  .openapi('SelectivePullRequest');

export const SelectivePullResponseSchema = z
  .object({
    applied: z.boolean(),
    candidates: z.array(PullCandidateSchema),
    branch: ResumeBranchSchema.optional(),
    commit: BranchCommitSchema.optional(),
  })
  .openapi('SelectivePullResponse');

export const ImportJsonResumeRequestSchema = z
  .object({
    jsonResume: z.record(z.string(), z.unknown()),
    commitMessage: z.string().trim().min(1).max(300).optional().default('Imported JSON Resume via API'),
  })
  .openapi('ImportJsonResumeRequest');

export const ImportBibtexRequestSchema = z
  .object({
    bibtex: z.string().min(1).max(200_000),
    mode: z.enum(['append', 'replace']).optional().default('append'),
    commitMessage: z.string().trim().min(1).max(300).optional().default('Imported BibTeX publications via API'),
  })
  .openapi('ImportBibtexRequest');

export const ImportBibtexResponseSchema = z
  .object({
    importedCount: z.number().int().nonnegative(),
    branch: ResumeBranchSchema,
    commit: BranchCommitSchema,
  })
  .openapi('ImportBibtexResponse');

// --- Programmatic Share Links (/api/v1/shares) ---

export const ListShareLinksResponseSchema = z
  .object({
    shareLinks: z.array(ShareLinkSchema),
  })
  .openapi('ListShareLinksResponse');

export const CreateShareLinkRequestSchema = z
  .object({
    branchId: SafeDocSlugSchema,
    templateId: SafeDocSlugSchema.optional(),
    label: z.string().trim().min(1).max(120),
    audienceTier: AudienceLevelSchema.optional().default('public'),
    allowedCircleIds: z.array(SafeDocSlugSchema).max(50).optional().default([]),
    blindReview: z.boolean().optional().default(false),
    maskOrganizations: z.boolean().optional().default(false),
    expiresInDays: z.number().int().min(1).max(365).optional().default(7),
  })
  .openapi('CreateShareLinkRequest');

export const CreateShareLinkResponseSchema = z
  .object({
    shareLink: ShareLinkSchema,
    shareUrl: z.string().url(),
  })
  .openapi('CreateShareLinkResponse');

export const RevokeShareLinkResponseSchema = z
  .object({
    ok: z.literal(true),
    shareId: z.string(),
    revoked: z.literal(true),
  })
  .openapi('RevokeShareLinkResponse');

// --- Exported Inferred DTO Types ---

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type AtprotoClientMetadata = z.infer<typeof AtprotoClientMetadataSchema>;
export type BlueskyMutualsResponse = z.infer<typeof BlueskyMutualsResponseSchema>;
export type RedactedUserProfileResponse = z.infer<typeof RedactedUserProfileResponseSchema>;
export type ValidateTemplateRequest = z.infer<typeof ValidateTemplateRequestSchema>;
export type ValidateTemplateResponse = z.infer<typeof ValidateTemplateResponseSchema>;
export type SaveCustomTemplateRequest = z.infer<typeof SaveCustomTemplateRequestSchema>;
export type StoredCustomTemplateRecord = z.infer<typeof StoredCustomTemplateRecordSchema>;
export type SaveCustomTemplateResponse = z.infer<typeof SaveCustomTemplateResponseSchema>;

export type ApiTokenScope = z.infer<typeof ApiTokenScopeSchema>;
export type ApiTokenMetadata = z.infer<typeof ApiTokenMetadataSchema>;
export type CreateApiTokenRequest = z.infer<typeof CreateApiTokenRequestSchema>;
export type CreateApiTokenResponse = z.infer<typeof CreateApiTokenResponseSchema>;
export type ListApiTokensResponse = z.infer<typeof ListApiTokensResponseSchema>;
export type RevokeApiTokenResponse = z.infer<typeof RevokeApiTokenResponseSchema>;

export type ListBranchesResponse = z.infer<typeof ListBranchesResponseSchema>;
export type GetBranchResponse = z.infer<typeof GetBranchResponseSchema>;
export type UpsertBranchRequest = z.infer<typeof UpsertBranchRequestSchema>;
export type UpsertBranchResponse = z.infer<typeof UpsertBranchResponseSchema>;
export type DeleteBranchResponse = z.infer<typeof DeleteBranchResponseSchema>;
export type ForkBranchRequest = z.infer<typeof ForkBranchRequestSchema>;
export type ListCommitsResponse = z.infer<typeof ListCommitsResponseSchema>;
export type BranchDiffResponse = z.infer<typeof BranchDiffResponseSchema>;
export type SelectivePullRequest = z.infer<typeof SelectivePullRequestSchema>;
export type SelectivePullResponse = z.infer<typeof SelectivePullResponseSchema>;
export type ImportJsonResumeRequest = z.infer<typeof ImportJsonResumeRequestSchema>;
export type ImportBibtexRequest = z.infer<typeof ImportBibtexRequestSchema>;
export type ImportBibtexResponse = z.infer<typeof ImportBibtexResponseSchema>;
export type ListShareLinksResponse = z.infer<typeof ListShareLinksResponseSchema>;
export type CreateShareLinkRequest = z.infer<typeof CreateShareLinkRequestSchema>;
export type CreateShareLinkResponse = z.infer<typeof CreateShareLinkResponseSchema>;
export type RevokeShareLinkResponse = z.infer<typeof RevokeShareLinkResponseSchema>;

// --- OpenAPI 3.1.0 Registry & Generator ---

export function buildOpenApiDocument(serverUrl = 'https://vibefolio.cloud.run') {
  const registry = new OpenAPIRegistry();

  const bearerAuth = registry.registerComponent('securitySchemes', 'FirebaseBearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Firebase Authentication ID token obtained via Google Sign-In.',
  });

  const patAuth = registry.registerComponent('securitySchemes', 'PersonalAccessTokenAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'vf_pat_*',
    description:
      'Scoped, revocable Personal Access Token (vf_pat_...) minted via POST /api/v1/tokens. Stored server-side as SHA-256 hash only.',
  });

  const anyAuth = [{ [bearerAuth.name]: [] }, { [patAuth.name]: [] }];
  const firebaseOnlyAuth = [{ [bearerAuth.name]: [] }];

  // System
  registry.registerPath({
    method: 'get',
    path: '/api/health',
    summary: 'Service health check',
    tags: ['System'],
    responses: {
      200: {
        description: 'Service is healthy.',
        content: { 'application/json': { schema: HealthResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/openapi.json',
    summary: 'OpenAPI 3.1 specification generated directly from Zod schemas',
    tags: ['System'],
    responses: {
      200: {
        description: 'OpenAPI 3.1.0 JSON document.',
        content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } },
      },
    },
  });

  // Personal Access Tokens (Interactive Google Sign-In ONLY)
  registry.registerPath({
    method: 'get',
    path: '/api/v1/tokens',
    summary: 'List Personal Access Tokens (metadata only, never hashes)',
    tags: ['API Tokens'],
    security: firebaseOnlyAuth,
    responses: {
      200: {
        description: 'Active and revoked tokens for the signed-in user.',
        content: { 'application/json': { schema: ListApiTokensResponseSchema } },
      },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'PATs cannot manage PATs; interactive Google Sign-In required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/tokens',
    summary: 'Mint a new scoped Personal Access Token (plaintext returned once)',
    tags: ['API Tokens'],
    security: firebaseOnlyAuth,
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: CreateApiTokenRequestSchema } },
      },
    },
    responses: {
      201: {
        description: 'Token minted; store plaintextToken securely as it will not be shown again.',
        content: { 'application/json': { schema: CreateApiTokenResponseSchema } },
      },
      400: { description: 'Invalid label, scopes, or expiry.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Interactive Google Sign-In required to mint PATs.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/tokens/{tokenId}',
    summary: 'Revoke a Personal Access Token immediately',
    tags: ['API Tokens'],
    security: firebaseOnlyAuth,
    request: { params: z.object({ tokenId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'Token revoked.', content: { 'application/json': { schema: RevokeApiTokenResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Interactive Google Sign-In required or not token owner.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Token not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  // Programmatic Branches & Versioning (/api/v1/branches)
  registry.registerPath({
    method: 'get',
    path: '/api/v1/branches',
    summary: 'List all resume branches owned by the authenticated user (scope: profiles:read)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    responses: {
      200: { description: 'Owned branches.', content: { 'application/json': { schema: ListBranchesResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/branches/{branchId}',
    summary: 'Fetch a single owned resume branch (scope: profiles:read)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: { params: z.object({ branchId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'Branch data.', content: { 'application/json': { schema: GetBranchResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'put',
    path: '/api/v1/branches/{branchId}',
    summary: 'Create or update a resume branch and record a commit snapshot (scope: profiles:write)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: {
      params: z.object({ branchId: SafeDocSlugSchema }),
      body: { required: true, content: { 'application/json': { schema: UpsertBranchRequestSchema } } },
    },
    responses: {
      200: { description: 'Branch saved with new commit snapshot.', content: { 'application/json': { schema: UpsertBranchResponseSchema } } },
      400: { description: 'Validation error.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/branches/{branchId}',
    summary: 'Delete a non-main tailored branch (scope: profiles:write)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: { params: z.object({ branchId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'Branch deleted.', content: { 'application/json': { schema: DeleteBranchResponseSchema } } },
      400: { description: 'Cannot delete main branch.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/branches/{branchId}/fork',
    summary: 'Fork a new tailored resume branch from an existing branch (scope: profiles:write)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: {
      params: z.object({ branchId: SafeDocSlugSchema }),
      body: { required: true, content: { 'application/json': { schema: ForkBranchRequestSchema } } },
    },
    responses: {
      201: { description: 'Forked branch and initial commit.', content: { 'application/json': { schema: UpsertBranchResponseSchema } } },
      400: { description: 'Invalid target branch ID.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Source branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      409: { description: 'Target branch already exists.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/branches/{branchId}/commits',
    summary: 'List immutable commit snapshots for a branch (scope: profiles:read)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: { params: z.object({ branchId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'Commit history.', content: { 'application/json': { schema: ListCommitsResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/branches/{branchId}/diff',
    summary: 'Compute structural diff between a branch and another branch (default: main) (scope: profiles:read)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: {
      params: z.object({ branchId: SafeDocSlugSchema }),
      query: z.object({ against: SafeDocSlugSchema.optional() }),
    },
    responses: {
      200: { description: 'Field- and item-level diff entries.', content: { 'application/json': { schema: BranchDiffResponseSchema } } },
      404: { description: 'Base or target branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/branches/{branchId}/pull',
    summary: 'Preview or apply selective cherry-pick updates from main into a branch (scope: profiles:write)',
    tags: ['Branches (v1)'],
    security: anyAuth,
    request: {
      params: z.object({ branchId: SafeDocSlugSchema }),
      body: { required: false, content: { 'application/json': { schema: SelectivePullRequestSchema } } },
    },
    responses: {
      200: { description: 'Pull candidates (preview) or updated branch & commit (when selectedKeys provided).', content: { 'application/json': { schema: SelectivePullResponseSchema } } },
      400: { description: 'Cannot pull main into itself or invalid payload.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Main or target branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  // Structured Import / Export
  registry.registerPath({
    method: 'get',
    path: '/api/v1/branches/{branchId}/export/json-resume',
    summary: 'Export branch as JSON Resume v1.0.0 with x-vibefolio academic extension (scope: profiles:read)',
    tags: ['Import / Export (v1)'],
    security: anyAuth,
    request: { params: z.object({ branchId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'JSON Resume v1.0.0 payload.', content: { 'application/json': { schema: z.record(z.string(), z.unknown()) } } },
      404: { description: 'Branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/branches/{branchId}/import/json-resume',
    summary: 'Import JSON Resume v1.0.0 payload into a branch with commit snapshot (scope: profiles:write)',
    tags: ['Import / Export (v1)'],
    security: anyAuth,
    request: {
      params: z.object({ branchId: SafeDocSlugSchema }),
      body: { required: true, content: { 'application/json': { schema: ImportJsonResumeRequestSchema } } },
    },
    responses: {
      200: { description: 'Imported branch & commit.', content: { 'application/json': { schema: UpsertBranchResponseSchema } } },
      400: { description: 'Invalid JSON Resume payload.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/v1/branches/{branchId}/export/bibtex',
    summary: 'Export branch academic publications as BibTeX (.bib) (scope: profiles:read)',
    tags: ['Import / Export (v1)'],
    security: anyAuth,
    request: { params: z.object({ branchId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'BibTeX entries.', content: { 'text/plain': { schema: z.string() } } },
      404: { description: 'Branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/branches/{branchId}/import/bibtex',
    summary: 'Parse BibTeX entries and merge/replace publications on a branch (scope: profiles:write)',
    tags: ['Import / Export (v1)'],
    security: anyAuth,
    request: {
      params: z.object({ branchId: SafeDocSlugSchema }),
      body: { required: true, content: { 'application/json': { schema: ImportBibtexRequestSchema } } },
    },
    responses: {
      200: { description: 'Updated branch & commit.', content: { 'application/json': { schema: ImportBibtexResponseSchema } } },
      400: { description: 'Invalid or empty BibTeX.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  // Programmatic Share Links (/api/v1/shares)
  registry.registerPath({
    method: 'get',
    path: '/api/v1/shares',
    summary: 'List share links owned by the authenticated user (scope: shares:read)',
    tags: ['Sharing'],
    security: anyAuth,
    responses: {
      200: { description: 'Owned share links.', content: { 'application/json': { schema: ListShareLinksResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/v1/shares',
    summary: 'Create a revocable, expiring share link scoped to a branch & policy (scope: shares:write)',
    tags: ['Sharing'],
    security: anyAuth,
    request: {
      body: { required: true, content: { 'application/json': { schema: CreateShareLinkRequestSchema } } },
    },
    responses: {
      201: { description: 'Created share link.', content: { 'application/json': { schema: CreateShareLinkResponseSchema } } },
      400: { description: 'Invalid request.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Target branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'delete',
    path: '/api/v1/shares/{shareId}',
    summary: 'Revoke a share link immediately (scope: shares:write)',
    tags: ['Sharing'],
    security: anyAuth,
    request: { params: z.object({ shareId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'Share link revoked.', content: { 'application/json': { schema: RevokeShareLinkResponseSchema } } },
      403: { description: 'Not share link owner or insufficient scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Share link not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  // Existing Redacted Share & Profile Resolution Endpoints
  registry.registerPath({
    method: 'get',
    path: '/api/shares/{shareId}',
    summary: 'Resolve a protected share link with server-side field redaction & blind review (scope: shares:read)',
    tags: ['Sharing'],
    security: anyAuth,
    request: { params: z.object({ shareId: SafeDocSlugSchema }) },
    responses: {
      200: { description: 'Server-redacted resume share response.', content: { 'application/json': { schema: RedactedShareResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Share link revoked, insufficient scope, or outside allowed audience/circle.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Share link or target branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      410: { description: 'Share link expired.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/profiles/{targetUid}/{branchId}',
    summary: 'Fetch a user profile branch redacted for the authenticated viewer relationship (scope: profiles:read)',
    tags: ['Profiles'],
    security: anyAuth,
    request: {
      params: z.object({ targetUid: SafeDocSlugSchema, branchId: SafeDocSlugSchema }),
    },
    responses: {
      200: { description: 'Server-redacted profile branch.', content: { 'application/json': { schema: RedactedUserProfileResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient token scope.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      404: { description: 'Target branch not found.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  // Templates
  registry.registerPath({
    method: 'post',
    path: '/api/templates/validate',
    summary: 'Validate custom LaTeX or Typst template source against security sanitizer (scope: templates:write)',
    tags: ['Templates'],
    security: anyAuth,
    request: {
      body: { required: true, content: { 'application/json': { schema: ValidateTemplateRequestSchema } } },
    },
    responses: {
      200: { description: 'Sanitizer analysis result.', content: { 'application/json': { schema: ValidateTemplateResponseSchema } } },
      400: { description: 'Malformed request body.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/templates',
    summary: 'Sanitize and save a custom Typst or LaTeX template server-side (scope: templates:write)',
    tags: ['Templates'],
    security: anyAuth,
    request: {
      body: { required: true, content: { 'application/json': { schema: SaveCustomTemplateRequestSchema } } },
    },
    responses: {
      200: { description: 'Sanitized template persisted.', content: { 'application/json': { schema: SaveCustomTemplateResponseSchema } } },
      400: { description: 'Invalid payload or blocked by security sanitizer.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      403: { description: 'Insufficient scope or attempted cross-owner overwrite.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  // ATProto
  registry.registerPath({
    method: 'get',
    path: '/client-metadata.json',
    summary: 'AT Protocol OAuth client metadata (DPoP bound)',
    tags: ['ATProto'],
    responses: {
      200: { description: 'ATProto OAuth client metadata JSON.', content: { 'application/json': { schema: AtprotoClientMetadataSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/atproto/lexicons',
    summary: 'Custom VibeFolio ATProto Lexicon schemas',
    tags: ['ATProto'],
    responses: {
      200: { description: 'Lexicon definitions.', content: { 'application/json': { schema: AtprotoLexiconsResponseSchema } } },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/atproto/mutuals/{actor}',
    summary: 'Fetch Bluesky mutuals via direct AppView XRPC (scope: profiles:read)',
    tags: ['ATProto'],
    security: anyAuth,
    request: { params: z.object({ actor: z.string().min(1).max(256) }) },
    responses: {
      200: { description: 'Computed mutuals.', content: { 'application/json': { schema: BlueskyMutualsResponseSchema } } },
      400: { description: 'Invalid actor handle or DID.', content: { 'application/json': { schema: ErrorResponseSchema } } },
      401: { description: 'Authentication required.', content: { 'application/json': { schema: ErrorResponseSchema } } },
    },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'VibeFolio API',
      version: '1.1.0',
      description:
        'Typed programmatic REST API for VibeFolio — scoped Personal Access Tokens (PATs), Git-like resume branch CRUD/fork/diff/pull, JSON Resume & BibTeX import/export, server-enforced field-level redaction & share links, template sanitization, and ATProto/Bluesky XRPC bridge.',
    },
    servers: [{ url: serverUrl, description: 'VibeFolio Cloud Run origin' }],
  });
}
