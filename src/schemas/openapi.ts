import { z } from 'zod';
import {
  OpenAPIRegistry,
  OpenApiGeneratorV31,
  extendZodWithOpenApi,
} from '@asteasolutions/zod-to-openapi';
import {
  AudienceLevelSchema,
  CareerProfileSchema,
  CompileEngineSchema,
  DesignTokensSchema,
  LocaleCodeSchema,
  RedactedShareResponseSchema,
  RedactionSummarySchema,
  SanitizerFindingSchema,
  TemplateArchetypeSchema,
} from './career.js';

extendZodWithOpenApi(z);

// --- Shared API Request / Response Schemas ---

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

// --- OpenAPI 3.1.0 Registry & Generator ---

export function buildOpenApiDocument(serverUrl = 'https://vibefolio.cloud.run') {
  const registry = new OpenAPIRegistry();

  const bearerAuth = registry.registerComponent('securitySchemes', 'FirebaseBearerAuth', {
    type: 'http',
    scheme: 'bearer',
    bearerFormat: 'JWT',
    description: 'Firebase Authentication ID token obtained via Google Sign-In.',
  });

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

  registry.registerPath({
    method: 'get',
    path: '/client-metadata.json',
    summary: 'AT Protocol OAuth client metadata (DPoP bound)',
    tags: ['ATProto'],
    responses: {
      200: {
        description: 'ATProto OAuth client metadata JSON dynamically bound to the request origin.',
        content: { 'application/json': { schema: AtprotoClientMetadataSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/atproto/lexicons',
    summary: 'Custom VibeFolio ATProto Lexicon schemas',
    tags: ['ATProto'],
    responses: {
      200: {
        description: 'Lexicon JSON definitions for app.vibefolio.profile and app.vibefolio.template.',
        content: { 'application/json': { schema: AtprotoLexiconsResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/atproto/mutuals/{actor}',
    summary: 'Fetch Bluesky mutuals via direct AppView XRPC',
    tags: ['ATProto'],
    security: [{ [bearerAuth.name]: [] }],
    request: {
      params: z.object({ actor: z.string().min(1).max(256) }),
    },
    responses: {
      200: {
        description: 'Computed mutuals for the requested Bluesky handle or DID.',
        content: { 'application/json': { schema: BlueskyMutualsResponseSchema } },
      },
      400: {
        description: 'Invalid actor handle or DID.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      401: {
        description: 'Missing or invalid Firebase ID token.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/shares/{shareId}',
    summary: 'Resolve a protected share link with server-side field redaction & blind review',
    description:
      'Requires verified Google Sign-In. Enforces revocation, expiration, audience tier, sharing circles, field-level redaction, and optional blind-review anonymization, then upserts a server-owned ShareViewerGrant for live comments.',
    tags: ['Sharing'],
    security: [{ [bearerAuth.name]: [] }],
    request: {
      params: z.object({ shareId: SafeDocSlugSchema }),
    },
    responses: {
      200: {
        description: 'Server-redacted resume share response.',
        content: { 'application/json': { schema: RedactedShareResponseSchema } },
      },
      401: {
        description: 'Authentication required (Google Sign-In mandatory for viewing shares).',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      403: {
        description: 'Share link revoked or viewer outside allowed audience/circle.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      404: {
        description: 'Share link or target branch not found.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      410: {
        description: 'Share link expired.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/api/profiles/{targetUid}/{branchId}',
    summary: 'Fetch a user profile branch redacted for the authenticated viewer relationship',
    tags: ['Profiles'],
    security: [{ [bearerAuth.name]: [] }],
    request: {
      params: z.object({
        targetUid: SafeDocSlugSchema,
        branchId: SafeDocSlugSchema,
      }),
    },
    responses: {
      200: {
        description: 'Server-redacted profile branch for the viewer audience tier.',
        content: { 'application/json': { schema: RedactedUserProfileResponseSchema } },
      },
      401: {
        description: 'Authentication required.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      404: {
        description: 'Target branch not found.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/templates/validate',
    summary: 'Validate custom LaTeX or Typst template source against security sanitizer',
    tags: ['Templates'],
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: ValidateTemplateRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Sanitizer analysis result.',
        content: { 'application/json': { schema: ValidateTemplateResponseSchema } },
      },
      400: {
        description: 'Malformed request body.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      401: {
        description: 'Authentication required.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/api/templates',
    summary: 'Sanitize and save a custom Typst or LaTeX template server-side',
    tags: ['Templates'],
    security: [{ [bearerAuth.name]: [] }],
    request: {
      body: {
        required: true,
        content: { 'application/json': { schema: SaveCustomTemplateRequestSchema } },
      },
    },
    responses: {
      200: {
        description: 'Sanitized template persisted.',
        content: { 'application/json': { schema: SaveCustomTemplateResponseSchema } },
      },
      400: {
        description: 'Invalid payload or template blocked by security sanitizer.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      401: {
        description: 'Authentication required.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
      403: {
        description: 'Attempted to overwrite another user template.',
        content: { 'application/json': { schema: ErrorResponseSchema } },
      },
    },
  });

  const generator = new OpenApiGeneratorV31(registry.definitions);
  return generator.generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'VibeFolio API',
      version: '1.0.0',
      description:
        'Typed REST API for VibeFolio — server-enforced field-level resume redaction, authenticated share links, custom template sanitization, and ATProto/Bluesky XRPC bridge. Generated directly from canonical Zod schemas.',
    },
    servers: [{ url: serverUrl, description: 'VibeFolio Cloud Run origin' }],
  });
}
