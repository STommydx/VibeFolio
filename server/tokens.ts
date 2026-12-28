import crypto from 'node:crypto';
import type { ApiTokenMetadata, ApiTokenScope } from '../src/schemas/openapi.js';

export const PAT_PREFIX = 'vf_pat_';

export const ALL_API_TOKEN_SCOPES: readonly ApiTokenScope[] = [
  'profiles:read',
  'profiles:write',
  'shares:read',
  'shares:write',
  'templates:write',
];

export interface StoredApiTokenRecord extends ApiTokenMetadata {
  tokenHash: string;
}

export function isPersonalAccessToken(rawToken: string): boolean {
  return rawToken.startsWith(PAT_PREFIX) && rawToken.length >= PAT_PREFIX.length + 32;
}

export function hashApiToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateApiTokenId(): string {
  return `tok_${crypto.randomBytes(12).toString('hex')}`;
}

export function mintPersonalAccessToken(params: {
  ownerId: string;
  label: string;
  scopes: ApiTokenScope[];
  expiresInDays: number;
  now: Date;
}): { record: StoredApiTokenRecord; metadata: ApiTokenMetadata; plaintextToken: string } {
  const secretHex = crypto.randomBytes(32).toString('hex');
  const plaintextToken = `${PAT_PREFIX}${secretHex}`;
  const tokenHash = hashApiToken(plaintextToken);
  const tokenId = generateApiTokenId();
  const tokenPrefix = `${plaintextToken.slice(0, 14)}...`;
  const createdAt = params.now.toISOString();
  const expiresAt = new Date(
    params.now.getTime() + params.expiresInDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const metadata: ApiTokenMetadata = {
    tokenId,
    ownerId: params.ownerId,
    label: params.label.trim(),
    tokenPrefix,
    scopes: [...params.scopes],
    revoked: false,
    expiresAt,
    createdAt,
  };

  const record: StoredApiTokenRecord = {
    ...metadata,
    tokenHash,
  };

  return { record, metadata, plaintextToken };
}

export function stripTokenHash(record: StoredApiTokenRecord): ApiTokenMetadata {
  const { tokenHash: _ignored, ...metadata } = record;
  return metadata;
}

export function isTokenActive(record: StoredApiTokenRecord, now: Date): {
  valid: boolean;
  reason?: 'REVOKED' | 'EXPIRED';
} {
  if (record.revoked) {
    return { valid: false, reason: 'REVOKED' };
  }
  const expiresMs = Date.parse(record.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= now.getTime()) {
    return { valid: false, reason: 'EXPIRED' };
  }
  return { valid: true };
}

export function hasRequiredScope(
  authMethod: 'firebase' | 'pat',
  grantedScopes: readonly ApiTokenScope[] | undefined,
  requiredScope: ApiTokenScope
): boolean {
  if (authMethod === 'firebase') return true;
  if (!grantedScopes) return false;
  return grantedScopes.includes(requiredScope);
}
