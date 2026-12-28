import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import type { z } from 'zod';

import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_VISIBILITY_POLICY,
  type CareerProfile,
  type ResumeBranch,
  type ShareLink,
  type VisibilityPolicy,
} from '../src/types/career.js';
import type { VisibilityPolicySchema } from '../src/schemas/career.js';
import {
  CreateApiTokenRequestSchema,
  CreateShareLinkRequestSchema,
  ForkBranchRequestSchema,
  ImportBibtexRequestSchema,
  ImportJsonResumeRequestSchema,
  SafeDocSlugSchema,
  SelectivePullRequestSchema,
  UpsertBranchRequestSchema,
  type ApiTokenScope,
} from '../src/schemas/openapi.js';
import {
  applySelectivePull,
  computePullCandidates,
  createCommitSnapshot,
  diffProfiles,
  forkBranch,
} from '../src/lib/versioning.js';
import {
  exportJsonResume,
  exportPublicationsToBibtex,
  importJsonResume,
  parseBibtex,
} from '../src/lib/importers.js';
import { mintPersonalAccessToken, stripTokenHash } from './tokens.js';
import type { AuthenticatedRequest, ServerStore } from './index.js';

export interface V1RoutesDeps {
  store: ServerStore;
  now: () => Date;
  requireAuth: (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ) => void | Promise<void>;
  requireScope: (
    scope: ApiTokenScope
  ) => (req: AuthenticatedRequest, res: Response, next: NextFunction) => void;
  deriveRequestOrigin: (req: Request) => string;
}

function getParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

function formatZodIssues(issues: readonly z.ZodIssue[]): string[] {
  return issues.map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`);
}

function normalizeVisibilityPolicy(
  policy: z.infer<typeof VisibilityPolicySchema>
): VisibilityPolicy {
  return {
    defaultLevel: policy.defaultLevel,
    sections: { ...policy.sections } as VisibilityPolicy['sections'],
    items: { ...policy.items },
    sensitiveFields: { ...policy.sensitiveFields } as VisibilityPolicy['sensitiveFields'],
  };
}

function sanitizeShareLinkForResponse(link: ShareLink): ShareLink {
  const {
    shareId,
    ownerId,
    branchId,
    templateId,
    label,
    audienceTier,
    allowedCircleIds,
    blindReview,
    maskOrganizations,
    revoked,
    expiresAt,
    createdAt,
  } = link;
  return {
    shareId,
    ownerId,
    branchId,
    templateId,
    label,
    audienceTier,
    allowedCircleIds: [...allowedCircleIds],
    blindReview,
    maskOrganizations,
    revoked,
    expiresAt,
    createdAt,
  };
}

function generateShareId(): string {
  return `shr_${crypto.randomBytes(12).toString('hex')}`;
}

export function registerV1Routes(app: Express, deps: V1RoutesDeps): void {
  const { store, now, requireAuth, requireScope, deriveRequestOrigin } = deps;

  function requireInteractiveAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): void {
    const viewer = req.viewer;
    if (!viewer) {
      res.status(401).json({
        error: 'Authentication required.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    if (viewer.authMethod !== 'firebase') {
      res.status(403).json({
        error: 'Interactive Google Sign-In is required to manage Personal Access Tokens.',
        code: 'INTERACTIVE_AUTH_REQUIRED',
      });
      return;
    }
    next();
  }

  // Always prevent caching of authenticated /api/v1 responses
  app.use('/api/v1', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // =========================================================================
  // Personal Access Tokens (/api/v1/tokens) — Interactive Firebase Auth ONLY
  // =========================================================================

  app.get(
    '/api/v1/tokens',
    requireAuth,
    requireInteractiveAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      if (!store.listApiTokensForOwner) {
        res.status(501).json({
          error: 'Personal Access Token storage unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const records = await store.listApiTokensForOwner(viewer.uid);
      const tokens = records
        .map(stripTokenHash)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      res.json({ tokens });
    }
  );

  app.post(
    '/api/v1/tokens',
    requireAuth,
    requireInteractiveAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const parsed = CreateApiTokenRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid Personal Access Token request.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      if (!store.createApiToken) {
        res.status(501).json({
          error: 'Personal Access Token storage unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const { record, metadata, plaintextToken } = mintPersonalAccessToken({
        ownerId: viewer.uid,
        label: parsed.data.label,
        scopes: parsed.data.scopes,
        expiresInDays: parsed.data.expiresInDays,
        now: now(),
      });

      await store.createApiToken(record);
      res.status(201).json({
        token: metadata,
        plaintextToken,
      });
    }
  );

  app.delete(
    '/api/v1/tokens/:tokenId',
    requireAuth,
    requireInteractiveAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const tokenId = getParam(req.params.tokenId);
      const slugCheck = SafeDocSlugSchema.safeParse(tokenId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid tokenId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      if (!store.revokeApiToken) {
        res.status(501).json({
          error: 'Personal Access Token storage unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const result = await store.revokeApiToken(tokenId, viewer.uid);
      if (result === 'not_found') {
        res.status(404).json({
          error: 'Personal Access Token not found.',
          code: 'TOKEN_NOT_FOUND',
        });
        return;
      }
      if (result === 'forbidden') {
        res.status(403).json({
          error: 'You do not have permission to revoke this Personal Access Token.',
          code: 'FORBIDDEN_TOKEN',
        });
        return;
      }

      res.json({
        ok: true,
        tokenId,
        revoked: true,
      });
    }
  );

  // =========================================================================
  // Branches & Git-Like Versioning (/api/v1/branches)
  // =========================================================================

  app.get(
    '/api/v1/branches',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      if (!store.listBranchesForOwner) {
        res.status(501).json({
          error: 'Branch listing unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const branches = await store.listBranchesForOwner(viewer.uid);
      const sorted = [...branches].sort((a, b) => {
        if (a.isMain !== b.isMain) return a.isMain ? -1 : 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });

      res.json({ branches: sorted });
    }
  );

  app.get(
    '/api/v1/branches/:branchId',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const branch = await store.getBranch(viewer.uid, branchId);
      if (!branch) {
        res.status(404).json({
          error: `Branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      res.json({ branch });
    }
  );

  app.put(
    '/api/v1/branches/:branchId',
    requireAuth,
    requireScope('profiles:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const parsed = UpsertBranchRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid branch payload.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      if (!store.saveBranch || !store.saveCommit) {
        res.status(501).json({
          error: 'Branch persistence unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const existing = await store.getBranch(viewer.uid, branchId);
      const timestamp = now().toISOString();

      const draftBranch: ResumeBranch = {
        ...(existing?.docId ? { docId: existing.docId } : {}),
        ownerId: viewer.uid,
        branchId,
        name: parsed.data.name,
        ...(parsed.data.description !== undefined
          ? { description: parsed.data.description }
          : existing?.description !== undefined
            ? { description: existing.description }
            : {}),
        isMain: existing ? existing.isMain : branchId === 'main',
        ...(existing?.parentBranchId ? { parentBranchId: existing.parentBranchId } : {}),
        headCommitId: existing?.headCommitId ?? '',
        locale: parsed.data.locale ?? existing?.locale ?? 'en',
        templateId: parsed.data.templateId ?? existing?.templateId ?? 'typst-swiss-grid',
        designTokens:
          parsed.data.designTokens ??
          existing?.designTokens ??
          structuredClone(DEFAULT_DESIGN_TOKENS),
        data: parsed.data.data,
        visibility: parsed.data.visibility
          ? normalizeVisibilityPolicy(parsed.data.visibility)
          : existing?.visibility ?? structuredClone(DEFAULT_VISIBILITY_POLICY),
        createdAt: existing?.createdAt ?? timestamp,
        updatedAt: timestamp,
      };

      const { branch, commit } = createCommitSnapshot(draftBranch, parsed.data.commitMessage);
      await Promise.all([store.saveBranch(branch), store.saveCommit(commit)]);

      res.json({ branch, commit });
    }
  );

  app.delete(
    '/api/v1/branches/:branchId',
    requireAuth,
    requireScope('profiles:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      if (branchId === 'main') {
        res.status(400).json({
          error: 'Cannot delete the main branch.',
          code: 'CANNOT_DELETE_MAIN',
        });
        return;
      }

      if (!store.deleteBranch) {
        res.status(501).json({
          error: 'Branch deletion unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const existing = await store.getBranch(viewer.uid, branchId);
      if (!existing) {
        res.status(404).json({
          error: `Branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }
      if (existing.isMain) {
        res.status(400).json({
          error: 'Cannot delete the main branch.',
          code: 'CANNOT_DELETE_MAIN',
        });
        return;
      }

      await store.deleteBranch(viewer.uid, branchId);
      res.json({ ok: true, branchId });
    }
  );

  app.post(
    '/api/v1/branches/:branchId/fork',
    requireAuth,
    requireScope('profiles:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid source branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const parsed = ForkBranchRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid fork request payload.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      if (!store.saveBranch || !store.saveCommit) {
        res.status(501).json({
          error: 'Branch persistence unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const source = await store.getBranch(viewer.uid, branchId);
      if (!source) {
        res.status(404).json({
          error: `Source branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      let forkedResult: ReturnType<typeof forkBranch>;
      try {
        forkedResult = forkBranch(
          source,
          parsed.data.newBranchId,
          parsed.data.name,
          parsed.data.description
        );
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid target branch ID.',
          code: 'INVALID_BRANCH_ID',
        });
        return;
      }

      const { branch: forkedBranch, commit } = forkedResult;
      const existingTarget = await store.getBranch(viewer.uid, forkedBranch.branchId);
      if (existingTarget) {
        res.status(409).json({
          error: `Branch "${forkedBranch.branchId}" already exists.`,
          code: 'BRANCH_ALREADY_EXISTS',
        });
        return;
      }

      await Promise.all([store.saveBranch(forkedBranch), store.saveCommit(commit)]);
      res.status(201).json({ branch: forkedBranch, commit });
    }
  );

  app.get(
    '/api/v1/branches/:branchId/commits',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      if (!store.listCommitsForBranch) {
        res.status(501).json({
          error: 'Commit history unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const commits = await store.listCommitsForBranch(viewer.uid, branchId);
      const sorted = [...commits].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      res.json({ branchId, commits: sorted });
    }
  );

  app.get(
    '/api/v1/branches/:branchId/diff',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const targetCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!targetCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(targetCheck.error.issues),
        });
        return;
      }

      const rawAgainst =
        typeof req.query.against === 'string' && req.query.against.trim()
          ? req.query.against.trim()
          : 'main';
      const baseCheck = SafeDocSlugSchema.safeParse(rawAgainst);
      if (!baseCheck.success) {
        res.status(400).json({
          error: 'Invalid "against" query parameter.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(baseCheck.error.issues),
        });
        return;
      }

      const [baseBranch, targetBranch] = await Promise.all([
        store.getBranch(viewer.uid, rawAgainst),
        store.getBranch(viewer.uid, branchId),
      ]);

      if (!baseBranch) {
        res.status(404).json({
          error: `Base branch "${rawAgainst}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }
      if (!targetBranch) {
        res.status(404).json({
          error: `Target branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      const diffs = diffProfiles(baseBranch.data, targetBranch.data);
      res.json({
        baseBranchId: baseBranch.branchId,
        targetBranchId: targetBranch.branchId,
        diffs,
      });
    }
  );

  app.post(
    '/api/v1/branches/:branchId/pull',
    requireAuth,
    requireScope('profiles:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      if (branchId === 'main') {
        res.status(400).json({
          error: 'Cannot pull main into itself.',
          code: 'CANNOT_PULL_MAIN',
        });
        return;
      }

      const parsed = SelectivePullRequestSchema.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid selective pull payload.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      const [mainBranch, targetBranch] = await Promise.all([
        store.getBranch(viewer.uid, 'main'),
        store.getBranch(viewer.uid, branchId),
      ]);

      if (!mainBranch) {
        res.status(404).json({
          error: 'Main branch not found.',
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }
      if (!targetBranch) {
        res.status(404).json({
          error: `Target branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      let forkBaseProfile: CareerProfile | undefined;
      if (targetBranch.parentBranchId === 'main' && store.listCommitsForBranch) {
        const commits = await store.listCommitsForBranch(viewer.uid, branchId);
        const oldestForkCommit = [...commits]
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
          .find((c) => c.message === 'Forked from main');
        if (oldestForkCommit) {
          forkBaseProfile = oldestForkCommit.data;
        }
      }

      const candidates = computePullCandidates(mainBranch.data, targetBranch.data, forkBaseProfile);
      const selectedKeys = parsed.data.selectedKeys;

      if (!selectedKeys || selectedKeys.length === 0) {
        res.json({
          applied: false,
          candidates,
        });
        return;
      }

      if (!store.saveBranch || !store.saveCommit) {
        res.status(501).json({
          error: 'Branch persistence unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const mergedData = applySelectivePull(mainBranch.data, targetBranch.data, selectedKeys);
      const commitMessage =
        parsed.data.commitMessage ?? `Pulled ${selectedKeys.length} update(s) from main`;
      const { branch, commit } = createCommitSnapshot(
        {
          ...targetBranch,
          data: mergedData,
        },
        commitMessage
      );

      await Promise.all([store.saveBranch(branch), store.saveCommit(commit)]);
      res.json({
        applied: true,
        candidates,
        branch,
        commit,
      });
    }
  );

  // =========================================================================
  // Structured Import / Export (/api/v1/branches/:branchId/{export,import}/*)
  // =========================================================================

  app.get(
    '/api/v1/branches/:branchId/export/json-resume',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const branch = await store.getBranch(viewer.uid, branchId);
      if (!branch) {
        res.status(404).json({
          error: `Branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      res.json(exportJsonResume(branch.data));
    }
  );

  app.post(
    '/api/v1/branches/:branchId/import/json-resume',
    requireAuth,
    requireScope('profiles:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const parsed = ImportJsonResumeRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid JSON Resume import request.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      if (!store.saveBranch || !store.saveCommit) {
        res.status(501).json({
          error: 'Branch persistence unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      let importedProfile: CareerProfile;
      try {
        importedProfile = importJsonResume(parsed.data.jsonResume);
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Invalid JSON Resume payload.',
          code: 'INVALID_JSON_RESUME',
        });
        return;
      }

      const existing = await store.getBranch(viewer.uid, branchId);
      const timestamp = now().toISOString();

      const draftBranch: ResumeBranch = existing
        ? {
            ...existing,
            data: importedProfile,
            updatedAt: timestamp,
          }
        : {
            ownerId: viewer.uid,
            branchId,
            name: branchId === 'main' ? 'Master Profile' : branchId,
            isMain: branchId === 'main',
            headCommitId: '',
            locale: 'en',
            templateId: 'typst-swiss-grid',
            designTokens: structuredClone(DEFAULT_DESIGN_TOKENS),
            data: importedProfile,
            visibility: structuredClone(DEFAULT_VISIBILITY_POLICY),
            createdAt: timestamp,
            updatedAt: timestamp,
          };

      const { branch, commit } = createCommitSnapshot(draftBranch, parsed.data.commitMessage);
      await Promise.all([store.saveBranch(branch), store.saveCommit(commit)]);

      res.json({ branch, commit });
    }
  );

  app.get(
    '/api/v1/branches/:branchId/export/bibtex',
    requireAuth,
    requireScope('profiles:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const branch = await store.getBranch(viewer.uid, branchId);
      if (!branch) {
        res.status(404).json({
          error: `Branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      const bibtex = exportPublicationsToBibtex(branch.data.publications);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.send(bibtex);
    }
  );

  app.post(
    '/api/v1/branches/:branchId/import/bibtex',
    requireAuth,
    requireScope('profiles:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const branchId = getParam(req.params.branchId);
      const slugCheck = SafeDocSlugSchema.safeParse(branchId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid branchId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      const parsed = ImportBibtexRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid BibTeX import request.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      if (!store.saveBranch || !store.saveCommit) {
        res.status(501).json({
          error: 'Branch persistence unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const existing = await store.getBranch(viewer.uid, branchId);
      if (!existing) {
        res.status(404).json({
          error: `Branch "${branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      const parsedEntries = parseBibtex(parsed.data.bibtex);
      if (parsedEntries.length === 0) {
        res.status(400).json({
          error: 'No valid BibTeX entries could be parsed from the provided input.',
          code: 'EMPTY_BIBTEX',
        });
        return;
      }

      const nextPublications =
        parsed.data.mode === 'replace'
          ? parsedEntries
          : [...existing.data.publications, ...parsedEntries];

      const { branch, commit } = createCommitSnapshot(
        {
          ...existing,
          data: {
            ...existing.data,
            publications: nextPublications,
          },
        },
        parsed.data.commitMessage
      );

      await Promise.all([store.saveBranch(branch), store.saveCommit(commit)]);
      res.json({
        importedCount: parsedEntries.length,
        branch,
        commit,
      });
    }
  );

  // =========================================================================
  // Programmatic Share Links (/api/v1/shares)
  // =========================================================================

  app.get(
    '/api/v1/shares',
    requireAuth,
    requireScope('shares:read'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      if (!store.listShareLinksForOwner) {
        res.status(501).json({
          error: 'Share link listing unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const links = await store.listShareLinksForOwner(viewer.uid);
      const shareLinks = links
        .map(sanitizeShareLinkForResponse)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

      res.json({ shareLinks });
    }
  );

  app.post(
    '/api/v1/shares',
    requireAuth,
    requireScope('shares:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const parsed = CreateShareLinkRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid share link request.',
          code: 'INVALID_PAYLOAD',
          issues: formatZodIssues(parsed.error.issues),
        });
        return;
      }

      if (!store.createShareLink) {
        res.status(501).json({
          error: 'Share link creation unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const branch = await store.getBranch(viewer.uid, parsed.data.branchId);
      if (!branch) {
        res.status(404).json({
          error: `Branch "${parsed.data.branchId}" not found.`,
          code: 'BRANCH_NOT_FOUND',
        });
        return;
      }

      const currentNow = now();
      const createdAt = currentNow.toISOString();
      const expiresAt = new Date(
        currentNow.getTime() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000
      ).toISOString();
      const shareId = generateShareId();

      const shareLink: ShareLink = {
        shareId,
        ownerId: viewer.uid,
        branchId: branch.branchId,
        templateId: parsed.data.templateId ?? branch.templateId,
        label: parsed.data.label,
        audienceTier: parsed.data.audienceTier,
        allowedCircleIds: Array.from(new Set(parsed.data.allowedCircleIds)),
        blindReview: parsed.data.blindReview,
        maskOrganizations: parsed.data.maskOrganizations,
        revoked: false,
        expiresAt,
        createdAt,
      };

      await store.createShareLink(shareLink);

      const origin = deriveRequestOrigin(req);
      const shareUrl = `${origin}/s/${shareId}`;

      res.status(201).json({
        shareLink,
        shareUrl,
      });
    }
  );

  app.delete(
    '/api/v1/shares/:shareId',
    requireAuth,
    requireScope('shares:write'),
    async (req: AuthenticatedRequest, res: Response) => {
      const viewer = req.viewer!;
      const shareId = getParam(req.params.shareId);
      const slugCheck = SafeDocSlugSchema.safeParse(shareId);
      if (!slugCheck.success) {
        res.status(400).json({
          error: 'Invalid shareId.',
          code: 'INVALID_PARAMS',
          issues: formatZodIssues(slugCheck.error.issues),
        });
        return;
      }

      if (!store.revokeShareLink) {
        res.status(501).json({
          error: 'Share link revocation unavailable.',
          code: 'NOT_IMPLEMENTED',
        });
        return;
      }

      const existing = await store.getShareLink(shareId);
      if (!existing) {
        res.status(404).json({
          error: 'Share link not found.',
          code: 'SHARE_NOT_FOUND',
        });
        return;
      }

      if (existing.ownerId !== viewer.uid) {
        res.status(403).json({
          error: 'You do not have permission to revoke this share link.',
          code: 'FORBIDDEN_SHARE',
        });
        return;
      }

      await store.revokeShareLink(shareId);
      res.json({
        ok: true,
        shareId,
        revoked: true,
      });
    }
  );
}
