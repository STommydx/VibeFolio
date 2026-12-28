import { auth } from './firebase';
import {
  CreateApiTokenRequestSchema,
  CreateApiTokenResponseSchema,
  ErrorResponseSchema,
  ListApiTokensResponseSchema,
  RevokeApiTokenResponseSchema,
  type ApiTokenMetadata,
  type CreateApiTokenRequest,
  type CreateApiTokenResponse,
} from '../schemas/openapi';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to manage Personal Access Tokens.');
  }
  const idToken = await user.getIdToken();
  return {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };
}

function extractApiErrorMessage(res: Response, body: unknown, fallback: string): string {
  const parsed = ErrorResponseSchema.safeParse(body);
  if (parsed.success) {
    const issues = parsed.data.issues;
    if (issues && issues.length > 0) {
      return `${parsed.data.error}: ${issues.join('; ')}`;
    }
    return parsed.data.error;
  }
  return `${fallback} (${res.status})`;
}

export async function listApiTokens(): Promise<ApiTokenMetadata[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/tokens', {
    method: 'GET',
    headers,
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(res, body, 'Failed to load Personal Access Tokens'));
  }
  const parsed = ListApiTokensResponseSchema.parse(body);
  return parsed.tokens;
}

export async function createApiToken(
  input: CreateApiTokenRequest
): Promise<CreateApiTokenResponse> {
  const payload = CreateApiTokenRequestSchema.parse(input);
  const headers = await getAuthHeaders();
  const res = await fetch('/api/v1/tokens', {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(res, body, 'Failed to mint Personal Access Token'));
  }
  return CreateApiTokenResponseSchema.parse(body);
}

export async function revokeApiToken(tokenId: string): Promise<void> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/v1/tokens/${encodeURIComponent(tokenId)}`, {
    method: 'DELETE',
    headers,
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(extractApiErrorMessage(res, body, 'Failed to revoke Personal Access Token'));
  }
  RevokeApiTokenResponseSchema.parse(body);
}
