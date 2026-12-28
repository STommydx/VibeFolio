import { describe, expect, it } from 'vitest';
import { exportJsonResume, exportPublicationsToBibtex, importJsonResume, parseBibtex } from '../src/lib/importers';
import { containsCjk, getSectionHeading, profileNeedsCjk } from '../src/lib/locales';
import {
  applySelectivePull,
  computePullCandidates,
  createCommitSnapshot,
  diffProfiles,
  forkBranch,
} from '../src/lib/versioning';
import { createInitialStudioState, SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';

describe('CP1: Data Model, Importers & Git-Like Versioning', () => {
  it('round-trips JSON Resume v1.0.0 including x-vibefolio academic sections', () => {
    const exported = exportJsonResume(SAMPLE_MAIN_PROFILE);
    const reimported = importJsonResume(exported);
    expect(reimported.basics.name).toBe(SAMPLE_MAIN_PROFILE.basics.name);
    expect(reimported.work).toHaveLength(SAMPLE_MAIN_PROFILE.work.length);
    expect(reimported.publications).toHaveLength(SAMPLE_MAIN_PROFILE.publications.length);
    expect(reimported.grants).toHaveLength(SAMPLE_MAIN_PROFILE.grants.length);
    expect(reimported.advising).toHaveLength(SAMPLE_MAIN_PROFILE.advising.length);
    expect(reimported.service).toHaveLength(SAMPLE_MAIN_PROFILE.service.length);
  });

  it('parses and exports BibTeX entries cleanly', () => {
    const sampleBib = `
@inproceedings{chen2024consensus,
  title = {Adaptive Edge Consensus},
  author = {Linnea Chen and Kenji Takahashi},
  booktitle = {ACM SOSP},
  year = {2024},
  doi = {10.1145/12345.67890}
}`;
    const parsed = parseBibtex(sampleBib);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.title).toBe('Adaptive Edge Consensus');
    expect(parsed[0]?.authors).toEqual(['Linnea Chen', 'Kenji Takahashi']);
    expect(parsed[0]?.venue).toBe('ACM SOSP');
    expect(parsed[0]?.type).toBe('conference');

    const exported = exportPublicationsToBibtex(parsed);
    expect(exported).toContain('@inproceedings{chen2024consensus');
  });

  it('detects CJK scripts and resolves localized section headings', () => {
    expect(containsCjk('Hello world')).toBe(false);
    expect(containsCjk('陳思涵')).toBe(true);
    expect(containsCjk('黒潮クラウド研究所')).toBe(true);
    expect(profileNeedsCjk(SAMPLE_MAIN_PROFILE, 'en')).toBe(true);
    expect(getSectionHeading('zh-Hant', 'publications')).toBe('學術著作');
    expect(getSectionHeading('ja', 'work')).toBe('職務経歴');
  });

  it('supports Git-like branch forking, commit snapshots, visual diffs, and selective pull from main', () => {
    const { branches } = createInitialStudioState('user-1');
    const main = branches[0];
    if (!main) throw new Error('Expected initial main branch');
    const ancestor = JSON.parse(JSON.stringify(main.data));

    // Fork a new branch
    const { branch: tailored } = forkBranch(main, 'swe-2026', 'SWE Systems 2026');
    expect(tailored.isMain).toBe(false);
    expect(tailored.parentBranchId).toBe('main');

    // Tailor one highlight on the branch
    const tailoredWork0 = tailored.data.work[0];
    if (!tailoredWork0) throw new Error('Expected work item on tailored branch');
    tailoredWork0.position = 'Principal Systems Architect';

    // Update main with a new project and an updated job
    const updatedMain = JSON.parse(JSON.stringify(main));
    updatedMain.data.projects.push({
      id: 'proj-new-in-main',
      name: 'ZeroCopy-KV',
      description: 'New project added on main',
      highlights: ['10x faster'],
      keywords: ['Rust'],
    });
    updatedMain.data.work[0].location = 'San Francisco / Remote';

    // Diff between main and tailored
    const diffs = diffProfiles(updatedMain.data, tailored.data);
    expect(diffs.some((d) => d.section === 'work' && d.status === 'modified')).toBe(true);
    expect(diffs.some((d) => d.section === 'projects' && d.itemId === 'proj-new-in-main')).toBe(true);

    // Pull candidates with 3-way ancestor detect both new item & conflict
    const candidates = computePullCandidates(updatedMain.data, tailored.data, ancestor);
    const newProj = candidates.find((c) => c.itemId === 'proj-new-in-main');
    const workConflict = candidates.find((c) => c.itemId === 'work-helix');
    expect(newProj?.changeType).toBe('new_in_main');
    expect(workConflict?.changeType).toBe('conflict');

    // Selectively pull ONLY the new project, keeping tailored work rewrite intact
    const pulled = applySelectivePull(updatedMain.data, tailored.data, [
      { section: 'projects', itemId: 'proj-new-in-main' },
    ]);
    expect(pulled.projects.some((p) => p.id === 'proj-new-in-main')).toBe(true);
    expect(pulled.work[0]?.position).toBe('Principal Systems Architect');

    // Commit snapshot
    const { branch: committed, commit } = createCommitSnapshot(
      { ...tailored, data: pulled },
      'Pulled ZeroCopy-KV from main'
    );
    expect(committed.headCommitId).toBe(commit.commitId);
    expect(commit.parentCommitId).toBe(tailored.headCommitId);
  });
});
