import type {
  BranchCommit,
  CareerProfile,
  ItemDiffEntry,
  PullCandidate,
  ResumeBranch,
  SectionKey,
} from '../types/career.js';

export const ARRAY_SECTIONS: Exclude<SectionKey, 'basics'>[] = [
  'work',
  'education',
  'skills',
  'projects',
  'publications',
  'grants',
  'teaching',
  'talks',
  'patents',
  'service',
  'advising',
  'awards',
  'certificates',
  'volunteer',
  'languages',
  'interests',
  'references',
];

function clone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val));
}

function stableJson(val: unknown): string {
  if (val === null || typeof val !== 'object') return JSON.stringify(val);
  if (Array.isArray(val)) return '[' + val.map(stableJson).join(',') + ']';
  const obj = val as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + stableJson(obj[k])).join(',') + '}';
}

function itemLabel(section: SectionKey, item: Record<string, unknown>): string {
  if (section === 'basics') return String(item.name || 'Basics');
  return String(
    item.position ||
      item.title ||
      item.institution ||
      item.name ||
      item.course ||
      item.studentName ||
      item.language ||
      item.role ||
      item.organization ||
      item.id ||
      section
  );
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

/**
 * Create a new immutable commit snapshot for a branch.
 */
export function createCommitSnapshot(
  branch: ResumeBranch,
  message: string
): { branch: ResumeBranch; commit: BranchCommit } {
  const now = new Date().toISOString();
  const commitId = generateId('cmt');
  const commit: BranchCommit = {
    commitId,
    ownerId: branch.ownerId,
    branchId: branch.branchId,
    parentCommitId: branch.headCommitId || undefined,
    message: message.trim() || 'Update profile',
    locale: branch.locale,
    templateId: branch.templateId,
    designTokens: clone(branch.designTokens),
    data: clone(branch.data),
    createdAt: now,
  };
  const nextBranch: ResumeBranch = {
    ...branch,
    headCommitId: commitId,
    updatedAt: now,
  };
  return { branch: nextBranch, commit };
}

/**
 * Fork a new tailored branch from an existing branch (typically `main`).
 */
export function forkBranch(
  source: ResumeBranch,
  newBranchId: string,
  name: string,
  description?: string
): { branch: ResumeBranch; commit: BranchCommit } {
  const sanitizedId = newBranchId
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!sanitizedId || sanitizedId === 'main') {
    throw new Error('Branch ID must be a valid non-empty slug other than "main".');
  }
  const now = new Date().toISOString();
  const commitId = generateId('cmt');
  const forked: ResumeBranch = {
    ownerId: source.ownerId,
    branchId: sanitizedId,
    name: name.trim() || sanitizedId,
    description: description?.trim(),
    isMain: false,
    parentBranchId: source.branchId,
    headCommitId: commitId,
    locale: source.locale,
    templateId: source.templateId,
    designTokens: clone(source.designTokens),
    data: clone(source.data),
    visibility: clone(source.visibility),
    createdAt: now,
    updatedAt: now,
  };
  const commit: BranchCommit = {
    commitId,
    ownerId: source.ownerId,
    branchId: sanitizedId,
    parentCommitId: source.headCommitId || undefined,
    message: `Forked from ${source.branchId}`,
    locale: forked.locale,
    templateId: forked.templateId,
    designTokens: clone(forked.designTokens),
    data: clone(forked.data),
    createdAt: now,
  };
  return { branch: forked, commit };
}

/**
 * Compute structural field- and item-level diffs between two CareerProfiles (e.g., base -> target).
 */
export function diffProfiles(base: CareerProfile, target: CareerProfile): ItemDiffEntry[] {
  const diffs: ItemDiffEntry[] = [];

  // 1. Compare basics fields
  const basicsChanged: string[] = [];
  const allBasicKeys = new Set([
    ...Object.keys(base.basics),
    ...Object.keys(target.basics),
  ]) as Set<keyof CareerProfile['basics']>;
  for (const key of allBasicKeys) {
    if (stableJson(base.basics[key]) !== stableJson(target.basics[key])) {
      basicsChanged.push(String(key));
    }
  }
  if (basicsChanged.length > 0) {
    diffs.push({
      section: 'basics',
      itemId: 'basics',
      label: target.basics.name || base.basics.name || 'Profile Basics',
      status: 'modified',
      before: base.basics,
      after: target.basics,
      changedFields: basicsChanged,
    });
  }

  // 2. Compare array sections by item.id
  for (const section of ARRAY_SECTIONS) {
    const baseItems = (base[section] || []) as unknown as Array<{ id: string } & Record<string, unknown>>;
    const targetItems = (target[section] || []) as unknown as Array<{ id: string } & Record<string, unknown>>;
    const baseMap = new Map(baseItems.map((it) => [it.id, it]));
    const targetMap = new Map(targetItems.map((it) => [it.id, it]));

    for (const [id, tItem] of targetMap) {
      const bItem = baseMap.get(id);
      if (!bItem) {
        diffs.push({
          section,
          itemId: id,
          label: itemLabel(section, tItem),
          status: 'added',
          after: tItem,
        });
      } else if (stableJson(bItem) !== stableJson(tItem)) {
        const changedFields = Array.from(
          new Set([...Object.keys(bItem), ...Object.keys(tItem)])
        ).filter((k) => stableJson(bItem[k]) !== stableJson(tItem[k]));
        diffs.push({
          section,
          itemId: id,
          label: itemLabel(section, tItem),
          status: 'modified',
          before: bItem,
          after: tItem,
          changedFields,
        });
      }
    }

    for (const [id, bItem] of baseMap) {
      if (!targetMap.has(id)) {
        diffs.push({
          section,
          itemId: id,
          label: itemLabel(section, bItem),
          status: 'removed',
          before: bItem,
        });
      }
    }
  }

  return diffs;
}

/**
 * Inspect what can be pulled from `main` into a tailored `branch`, detecting conflicts when
 * a base ancestor snapshot is available (3-way comparison) or via 2-way comparison.
 */
export function computePullCandidates(
  mainProfile: CareerProfile,
  branchProfile: CareerProfile,
  forkBaseProfile?: CareerProfile
): PullCandidate[] {
  const candidates: PullCandidate[] = [];

  // Basics check
  if (stableJson(mainProfile.basics) !== stableJson(branchProfile.basics)) {
    const branchDiverged =
      forkBaseProfile && stableJson(branchProfile.basics) !== stableJson(forkBaseProfile.basics);
    const mainChanged =
      !forkBaseProfile || stableJson(mainProfile.basics) !== stableJson(forkBaseProfile.basics);
    if (mainChanged) {
      candidates.push({
        section: 'basics',
        itemId: 'basics',
        label: 'Profile Basics & Summary',
        changeType: branchDiverged ? 'conflict' : 'updated_in_main',
        mainValue: mainProfile.basics,
        branchValue: branchProfile.basics,
      });
    }
  }

  for (const section of ARRAY_SECTIONS) {
    const mainItems = (mainProfile[section] || []) as unknown as Array<{ id: string } & Record<string, unknown>>;
    const branchItems = (branchProfile[section] || []) as unknown as Array<{ id: string } & Record<string, unknown>>;
    const baseItems = ((forkBaseProfile?.[section] || []) as unknown as Array<{ id: string } & Record<string, unknown>>);

    const branchMap = new Map(branchItems.map((it) => [it.id, it]));
    const baseMap = new Map(baseItems.map((it) => [it.id, it]));

    for (const mItem of mainItems) {
      const bItem = branchMap.get(mItem.id);
      const ancItem = baseMap.get(mItem.id);

      if (!bItem) {
        // Added in main (or intentionally removed in branch)
        const wasInAncestor = Boolean(ancItem);
        candidates.push({
          section,
          itemId: mItem.id,
          label: itemLabel(section, mItem),
          changeType: wasInAncestor ? 'conflict' : 'new_in_main',
          mainValue: mItem,
        });
      } else if (stableJson(mItem) !== stableJson(bItem)) {
        const mainChanged = !ancItem || stableJson(mItem) !== stableJson(ancItem);
        const branchChanged = Boolean(ancItem && stableJson(bItem) !== stableJson(ancItem));
        if (mainChanged) {
          candidates.push({
            section,
            itemId: mItem.id,
            label: itemLabel(section, mItem),
            changeType: branchChanged ? 'conflict' : 'updated_in_main',
            mainValue: mItem,
            branchValue: bItem,
          });
        }
      }
    }
  }

  return candidates;
}

/**
 * Selectively cherry-pick chosen items from `mainProfile` into `branchProfile`.
 */
export function applySelectivePull(
  mainProfile: CareerProfile,
  branchProfile: CareerProfile,
  selectedKeys: Array<{ section: SectionKey; itemId: string }>
): CareerProfile {
  const next = clone(branchProfile);

  for (const { section, itemId } of selectedKeys) {
    if (section === 'basics') {
      next.basics = clone(mainProfile.basics);
      continue;
    }
    const mainList = (mainProfile[section] || []) as unknown as Array<{ id: string }>;
    const mainItem = mainList.find((it) => it.id === itemId);
    if (!mainItem) continue;

    const targetList = (next[section] || []) as unknown as Array<{ id: string }>;
    const existingIdx = targetList.findIndex((it) => it.id === itemId);
    if (existingIdx >= 0) {
      targetList[existingIdx] = clone(mainItem);
    } else {
      targetList.unshift(clone(mainItem));
    }
  }

  return next;
}
