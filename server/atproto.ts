export interface AtprotoClientMetadata {
  client_id: string;
  client_name: string;
  client_uri: string;
  redirect_uris: string[];
  scope: string;
  grant_types: string[];
  response_types: string[];
  token_endpoint_auth_method: 'none';
  application_type: 'web';
  dpop_bound_access_tokens: true;
}

export interface BlueskyProfileSummary {
  did: string;
  handle: string;
  displayName?: string;
  avatar?: string;
}

export interface BlueskyMutualsResult {
  actor: string;
  actorDid?: string;
  followsCount: number;
  followersCount: number;
  mutuals: BlueskyProfileSummary[];
  truncated: boolean;
}

export interface FetchBlueskyMutualsOptions {
  baseUrl?: string;
  maxPages?: number;
  pageLimit?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export class InvalidActorError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidActorError';
  }
}

const DEFAULT_BSKY_APPVIEW = 'https://public.api.bsky.app';
const DID_RE = /^did:[a-z0-9]+:[a-zA-Z0-9._:%-]+$/;
const HANDLE_RE = /^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/;

/**
 * Builds standard ATProto OAuth 2.0 + DPoP client metadata for a given origin.
 */
export function buildAtprotoClientMetadata(
  origin: string,
  metadataPath = '/client-metadata.json'
): AtprotoClientMetadata {
  const normalizedOrigin = origin.trim().replace(/\/+$/, '');
  const normalizedPath = metadataPath.startsWith('/') ? metadataPath : `/${metadataPath}`;

  return {
    client_id: `${normalizedOrigin}${normalizedPath}`,
    client_name: 'VibeFolio',
    client_uri: normalizedOrigin,
    redirect_uris: [`${normalizedOrigin}/atproto/callback`, `${normalizedOrigin}/`],
    scope: 'atproto transition:generic',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    application_type: 'web',
    dpop_bound_access_tokens: true,
  };
}

/**
 * Custom ATProto Lexicon v1 schemas for opt-in publishing of public resume snapshots
 * and sanitized community templates directly to a user's PDS via com.atproto.repo.putRecord.
 */
export const VIBEFOLIO_LEXICONS = {
  'app.vibefolio.profile': {
    lexicon: 1,
    id: 'app.vibefolio.profile',
    defs: {
      main: {
        type: 'record',
        key: 'any',
        description:
          'A redacted public resume/CV branch snapshot published opt-in by a VibeFolio user to their ATProto PDS.',
        record: {
          type: 'object',
          required: ['branchId', 'locale', 'templateId', 'profile', 'createdAt'],
          properties: {
            branchId: {
              type: 'string',
              maxLength: 128,
              description: 'Branch slug identifier (e.g. main, academic-cv).',
            },
            name: {
              type: 'string',
              maxLength: 120,
              description: 'Human-readable branch display title.',
            },
            locale: {
              type: 'string',
              maxLength: 32,
              description: 'BCP-47 locale tag (en, zh-Hans, zh-Hant, ja, ko).',
            },
            templateId: {
              type: 'string',
              maxLength: 128,
              description: 'Template ID used to typeset this snapshot.',
            },
            designTokens: {
              type: 'unknown',
              description: 'Visual DesignTokens separated from profile content.',
            },
            profile: {
              type: 'unknown',
              description: 'Publicly redacted CareerProfile JSON payload.',
            },
            createdAt: {
              type: 'string',
              format: 'datetime',
            },
            updatedAt: {
              type: 'string',
              format: 'datetime',
            },
          },
        },
      },
    },
  },
  'app.vibefolio.template': {
    lexicon: 1,
    id: 'app.vibefolio.template',
    defs: {
      main: {
        type: 'record',
        key: 'tid',
        description:
          'A sanitized custom Typst or LaTeX resume template published to the VibeFolio community via ATProto.',
        record: {
          type: 'object',
          required: ['name', 'engine', 'sourceCode', 'createdAt'],
          properties: {
            name: {
              type: 'string',
              maxLength: 120,
            },
            description: {
              type: 'string',
              maxLength: 500,
            },
            engine: {
              type: 'string',
              knownValues: ['typst', 'latex'],
              maxLength: 16,
            },
            archetype: {
              type: 'string',
              maxLength: 64,
            },
            sourceCode: {
              type: 'string',
              maxLength: 100000,
              description: 'Sanitized Typst or LaTeX template source.',
            },
            defaultTokens: {
              type: 'unknown',
            },
            forkedFrom: {
              type: 'string',
              maxLength: 256,
            },
            createdAt: {
              type: 'string',
              format: 'datetime',
            },
          },
        },
      },
    },
  },
} as const;

interface RawBskyActor {
  did?: string;
  handle?: string;
  displayName?: string;
  avatar?: string;
}

interface RawBskyGraphPage {
  subject?: { did?: string; handle?: string };
  follows?: RawBskyActor[];
  followers?: RawBskyActor[];
  cursor?: string;
}

export function normalizeAtprotoActor(raw: string): string {
  const cleaned = raw.trim().replace(/^@+/, '');
  if (!cleaned || cleaned.length > 256) {
    throw new InvalidActorError('Actor handle or DID is required.');
  }
  if (!DID_RE.test(cleaned) && !HANDLE_RE.test(cleaned)) {
    throw new InvalidActorError(
      'Invalid Bluesky actor: expected a handle (e.g. alice.bsky.social) or DID (did:plc:...).'
    );
  }
  return cleaned;
}

async function fetchXrpcGraphPages(
  endpoint: 'app.bsky.graph.getFollows' | 'app.bsky.graph.getFollowers',
  listKey: 'follows' | 'followers',
  actor: string,
  options: Required<FetchBlueskyMutualsOptions>
): Promise<{ subjectDid?: string; actors: BlueskyProfileSummary[]; truncated: boolean }> {
  const collected = new Map<string, BlueskyProfileSummary>();
  let cursor: string | undefined;
  let subjectDid: string | undefined;
  let truncated = false;

  for (let page = 0; page < options.maxPages; page++) {
    const url = new URL(`/xrpc/${endpoint}`, options.baseUrl);
    url.searchParams.set('actor', actor);
    url.searchParams.set('limit', String(options.pageLimit));
    if (cursor) {
      url.searchParams.set('cursor', cursor);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs);

    let response: Response;
    try {
      response = await options.fetchImpl(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      const isAbort = err instanceof Error && err.name === 'AbortError';
      throw new Error(
        isAbort
          ? `Bluesky XRPC request timed out after ${options.timeoutMs}ms`
          : `Bluesky XRPC request failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error(`Bluesky XRPC ${endpoint} returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as RawBskyGraphPage;
    if (!subjectDid && data.subject?.did) {
      subjectDid = data.subject.did;
    }

    const items = data[listKey] ?? [];
    for (const item of items) {
      if (item.did && item.handle) {
        collected.set(item.did, {
          did: item.did,
          handle: item.handle,
          ...(item.displayName ? { displayName: item.displayName } : {}),
          ...(item.avatar ? { avatar: item.avatar } : {}),
        });
      }
    }

    if (!data.cursor || items.length === 0) {
      cursor = undefined;
      break;
    }

    cursor = data.cursor;
    if (page === options.maxPages - 1) {
      truncated = true;
    }
  }

  return {
    subjectDid,
    actors: Array.from(collected.values()),
    truncated,
  };
}

/**
 * Fetches mutual follows for a Bluesky handle or DID using direct public AppView XRPC
 * (`app.bsky.graph.getFollows` and `app.bsky.graph.getFollowers`) with pagination cap & timeout.
 */
export async function fetchBlueskyMutuals(
  actorHandleOrDid: string,
  options?: FetchBlueskyMutualsOptions
): Promise<BlueskyMutualsResult> {
  const actor = normalizeAtprotoActor(actorHandleOrDid);
  const resolved: Required<FetchBlueskyMutualsOptions> = {
    baseUrl: options?.baseUrl ?? DEFAULT_BSKY_APPVIEW,
    maxPages: Math.max(1, Math.min(options?.maxPages ?? 5, 20)),
    pageLimit: Math.max(1, Math.min(options?.pageLimit ?? 100, 100)),
    timeoutMs: Math.max(500, Math.min(options?.timeoutMs ?? 8000, 30000)),
    fetchImpl: options?.fetchImpl ?? fetch,
  };

  const [followsResult, followersResult] = await Promise.all([
    fetchXrpcGraphPages('app.bsky.graph.getFollows', 'follows', actor, resolved),
    fetchXrpcGraphPages('app.bsky.graph.getFollowers', 'followers', actor, resolved),
  ]);

  const followerDids = new Set(followersResult.actors.map((a) => a.did));
  const mutuals = followsResult.actors
    .filter((a) => followerDids.has(a.did))
    .sort((a, b) => a.handle.localeCompare(b.handle));

  return {
    actor,
    actorDid: followsResult.subjectDid ?? followersResult.subjectDid,
    followsCount: followsResult.actors.length,
    followersCount: followersResult.actors.length,
    mutuals,
    truncated: followsResult.truncated || followersResult.truncated,
  };
}
