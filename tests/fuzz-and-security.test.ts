import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  ALL_PREDEFINED_TEMPLATES,
  LATEX_TEMPLATES,
  TYPST_TEMPLATES,
  compileAnyTemplate,
  renderAnyTemplateSource,
} from '../src/compilers/index';
import { SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';
import { createEmptyProfile } from '../src/lib/importers';
import { sanitizeTemplateSource } from '../src/lib/texSanitizer';
import {
  DEFAULT_DESIGN_TOKENS,
  type CareerProfile,
  type LocaleCode,
  type PublicProfileCard,
  type RedactedShareResponse,
  type ResumeBranch,
  type ShareLink,
  type SharingCircle,
  type TemplateDefinition,
  type VisibilityPolicy,
} from '../src/types/career';
import {
  createApp,
  type ServerStore,
  type ShareViewerGrantRecord,
  type VerifiedViewer,
} from '../server/index';
import {
  redactAndAnonymizeProfile,
  redactProfileForAudience,
} from '../server/redaction';

// ============================================================================
// Shared Helpers & Fuzz Corpus Builders
// ============================================================================

const LATEX_SPECIALS_PAYLOAD =
  'LATEX_FUZZ_START % $ # _ & { } ~ ^ \\ < > | \\write18{id} \\input{/etc/passwd} LATEX_FUZZ_END';

const TYPST_SPECIALS_PAYLOAD =
  'TYPST_FUZZ_START # * _ $ < > @ \\ [ ] ~ = // #panic("boom") #read("/etc/passwd") TYPST_FUZZ_END';

const MULTILINGUAL_PAYLOAD =
  '陳思涵 田中太郎 김철수 مرحبا 🚀 Cafe\u0301 na\u00efve re\u0301sume\u0301';

const LONG_UNBREAKABLE_URL =
  'https://unbreakable.vibefolio.example.org/' +
  'segment_underscore_0123456789abcdef_'.repeat(5) +
  'path%20with%20spaces/_underscore_query?alpha=1&a=1&b=2&token=zzzzzzzzzzzzzzzzzzzz#frag';

/**
 * Strip unescaped LaTeX comments (a `%` preceded by an even number of backslashes)
 * while preserving line count.
 */
function stripUnescapedLatexComments(source: string): string {
  return source
    .split('\n')
    .map((line) => {
      let out = '';
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '%') {
          let bs = 0;
          for (let j = i - 1; j >= 0 && line[j] === '\\'; j--) bs++;
          if (bs % 2 === 0) {
            break;
          }
        }
        out += line[i];
      }
      return out;
    })
    .join('\n');
}

/**
 * Verify all unescaped `{` and `}` braces are strictly balanced (never dipping below 0
 * and ending at depth 0) after stripping LaTeX comments.
 */
function assertBalancedLatexBraces(source: string, label: string): void {
  const stripped = stripUnescapedLatexComments(source);
  let depth = 0;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === '\\') {
      // Skip escaped character (\{, \}, \\, \%, etc.)
      i += 1;
      continue;
    }
    if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      expect(depth, `${label}: unmatched closing brace '}' at offset ${i}`).toBeGreaterThanOrEqual(
        0
      );
    }
  }
  expect(depth, `${label}: unclosed LaTeX braces remaining (${depth})`).toBe(0);
}

/**
 * Verify every `\begin{env}` has a matching, properly nested `\end{env}`.
 */
function assertBalancedLatexEnvironments(source: string, label: string): void {
  const stripped = stripUnescapedLatexComments(source);
  const stack: string[] = [];
  const envRe = /\\(begin|end)\{([a-zA-Z0-9*]+)\}/g;
  let m: RegExpExecArray | null;
  while ((m = envRe.exec(stripped)) !== null) {
    const [, kind, env] = m;
    if (!env) continue;
    if (kind === 'begin') {
      stack.push(env);
    } else {
      const top = stack.pop();
      expect(top, `${label}: mismatched \\end{${env}} (expected \\end{${top ?? 'NONE'}})`).toBe(
        env
      );
    }
  }
  expect(stack, `${label}: unclosed environments: ${stack.join(', ')}`).toEqual([]);
  expect(stripped, `${label}: missing \\begin{document}`).toContain('\\begin{document}');
  expect(stripped, `${label}: missing \\end{document}`).toContain('\\end{document}');
}

/**
 * Verify that every rendered span from user-injected LaTeX hostile strings
 * contains zero raw unescaped `%`, `$`, `&`, or `#`, and that `\href{url}` targets
 * never contain unescaped `%`, `#`, `{`, `}`, or `\`.
 */
function assertNoUnescapedLatexSpecialsInUserSpans(source: string, label: string): void {
  expect(source, `${label}: raw \\write18 leaked`).not.toContain('\\write18{id}');
  expect(source, `${label}: raw \\input leaked`).not.toContain('\\input{/etc/passwd}');

  // Inspect and strip the first URL argument of \href{url}{label} (hyperref allows raw '_' and '&' in URLs,
  // but raw unescaped '%' or '#' would still break TeX).
  const withoutHrefUrls = source.replace(/\\href\{([^{}]*)\}/g, (_full, urlArg: string) => {
    for (let i = 0; i < urlArg.length; i++) {
      const ch = urlArg[i];
      if (ch === '%' || ch === '#') {
        let bs = 0;
        for (let j = i - 1; j >= 0 && urlArg[j] === '\\'; j--) bs++;
        expect(
          bs % 2,
          `${label}: unescaped '${ch}' found inside \\href URL argument: ${urlArg.slice(0, 120)}`
        ).toBe(1);
      }
    }
    return '\\href{}';
  });

  // Outside \href URL arguments, raw unescaped marker (with literal underscores) must never appear
  expect(withoutHrefUrls, `${label}: raw unescaped marker leaked into text`).not.toContain(
    'LATEX_FUZZ_START'
  );

  // Inspect every escaped user span between LATEX\_FUZZ\_START and LATEX\_FUZZ\_END
  const spanRe = /LATEX\\_FUZZ\\_START([\s\S]*?)LATEX\\_FUZZ\\_END/g;
  const spans = Array.from(withoutHrefUrls.matchAll(spanRe));
  expect(spans.length, `${label}: expected rendered escaped user spans`).toBeGreaterThan(0);

  for (const match of spans) {
    const body = match[1] ?? '';
    for (let i = 0; i < body.length; i++) {
      const ch = body[i];
      if (ch === '%' || ch === '$' || ch === '&' || ch === '#') {
        let bs = 0;
        for (let j = i - 1; j >= 0 && body[j] === '\\'; j--) bs++;
        expect(
          bs % 2,
          `${label}: unescaped '${ch}' found inside user text span: ${body.slice(0, 120)}`
        ).toBe(1);
      }
    }
  }
}

/**
 * Build a complete CareerProfile with a hostile payload injected into EVERY string field
 * across all 18 sections.
 */
function buildPayloadInEveryFieldProfile(
  payload: string,
  url: string = LONG_UNBREAKABLE_URL
): CareerProfile {
  return {
    basics: {
      name: `Name ${payload}`,
      nativeName: `Native ${payload}`,
      label: `Role ${payload}`,
      email: 'fuzz.user+test@example.org',
      phone: `+1-555-0199 ${payload}`,
      url,
      photoUrl: url,
      pronouns: `they/them ${payload}`,
      summary: `Summary ${payload}`,
      location: {
        address: `123 Main ${payload}`,
        postalCode: `94107 ${payload}`,
        city: `City ${payload}`,
        region: `Region ${payload}`,
        countryCode: `US ${payload}`,
      },
      profiles: [
        {
          id: 'soc-1',
          network: `GitHub ${payload}`,
          username: `user_${payload}`,
          url,
        },
      ],
    },
    work: [
      {
        id: 'work-1',
        company: `Company ${payload}`,
        position: `Position ${payload}`,
        location: `WorkLoc ${payload}`,
        url,
        startDate: `2023-01 ${payload}`,
        endDate: `Present ${payload}`,
        summary: `WorkSummary ${payload}`,
        highlights: [`WorkHighlightA ${payload}`, `WorkHighlightB ${payload}`],
        compensation: `$300,000 ${payload}`,
      },
    ],
    education: [
      {
        id: 'edu-1',
        institution: `University ${payload}`,
        area: `Area ${payload}`,
        studyType: `Ph.D. ${payload}`,
        location: `EduLoc ${payload}`,
        startDate: `2017 ${payload}`,
        endDate: `2022 ${payload}`,
        score: `4.0/4.0 ${payload}`,
        thesis: `Thesis ${payload}`,
        advisor: `Advisor ${payload}`,
        courses: [`Course1 ${payload}`],
        honors: [`Honor1 ${payload}`],
      },
    ],
    skills: [
      {
        id: 'skill-1',
        name: `SkillGroup ${payload}`,
        level: `Expert ${payload}`,
        keywords: [`Kw1 ${payload}`, `Kw2 ${payload}`],
      },
    ],
    projects: [
      {
        id: 'proj-1',
        name: `Project ${payload}`,
        description: `ProjDesc ${payload}`,
        highlights: [`ProjHighlight ${payload}`],
        keywords: [`ProjKw ${payload}`],
        startDate: `2024-01 ${payload}`,
        endDate: `2025-01 ${payload}`,
        url,
        roles: [`Lead ${payload}`],
        entity: `Entity ${payload}`,
        type: `OSS ${payload}`,
      },
    ],
    publications: [
      {
        id: 'pub-1',
        title: `Paper ${payload}`,
        authors: [`AuthorA ${payload}`, `AuthorB ${payload}`],
        venue: `Venue ${payload}`,
        date: `2025 ${payload}`,
        doi: `10.1145/999999.${payload}`,
        url,
        type: 'conference',
        summary: `PubSummary ${payload}`,
        equalContribution: true,
      },
    ],
    grants: [
      {
        id: 'grant-1',
        title: `Grant ${payload}`,
        funder: `Funder ${payload}`,
        role: `PI ${payload}`,
        amount: `$1,200,000 ${payload}`,
        startDate: `2024 ${payload}`,
        endDate: `2027 ${payload}`,
        grantNumber: `NSF-123 ${payload}`,
        summary: `GrantSummary ${payload}`,
      },
    ],
    teaching: [
      {
        id: 'teach-1',
        course: `CS 501 ${payload}`,
        institution: `TeachInst ${payload}`,
        role: `Instructor ${payload}`,
        term: `Fall 2025 ${payload}`,
        summary: `TeachSummary ${payload}`,
        url,
      },
    ],
    talks: [
      {
        id: 'talk-1',
        title: `Talk ${payload}`,
        event: `Conf ${payload}`,
        location: `TalkLoc ${payload}`,
        date: `2025-10 ${payload}`,
        type: 'keynote',
        url,
      },
    ],
    patents: [
      {
        id: 'pat-1',
        title: `Patent ${payload}`,
        patentNumber: `US-123456 ${payload}`,
        inventors: [`InventorA ${payload}`],
        filingDate: `2023-05 ${payload}`,
        issueDate: `2025-01 ${payload}`,
        status: 'granted',
        url,
      },
    ],
    service: [
      {
        id: 'srv-1',
        role: `PC Chair ${payload}`,
        organization: `ACM ${payload}`,
        venue: `SOSP ${payload}`,
        startDate: `2024 ${payload}`,
        endDate: `2025 ${payload}`,
        type: 'pc',
      },
    ],
    advising: [
      {
        id: 'adv-1',
        studentName: `Student ${payload}`,
        level: 'PhD',
        institution: `AdvInst ${payload}`,
        startDate: `2022 ${payload}`,
        endDate: `2026 ${payload}`,
        thesisTitle: `AdvThesis ${payload}`,
        currentPlacement: `Lab ${payload}`,
      },
    ],
    awards: [
      {
        id: 'awd-1',
        title: `Award ${payload}`,
        date: `2025 ${payload}`,
        awarder: `Society ${payload}`,
        summary: `AwardSummary ${payload}`,
      },
    ],
    certificates: [
      {
        id: 'cert-1',
        name: `Cert ${payload}`,
        date: `2024 ${payload}`,
        issuer: `Issuer ${payload}`,
        url,
      },
    ],
    volunteer: [
      {
        id: 'vol-1',
        organization: `Org ${payload}`,
        position: `Mentor ${payload}`,
        url,
        startDate: `2023 ${payload}`,
        endDate: `2025 ${payload}`,
        summary: `VolSummary ${payload}`,
        highlights: [`VolHighlight ${payload}`],
      },
    ],
    languages: [
      {
        id: 'lang-1',
        language: `Language ${payload}`,
        fluency: `Native ${payload}`,
      },
    ],
    interests: [
      {
        id: 'int-1',
        name: `Interest ${payload}`,
        keywords: [`IntKw ${payload}`],
      },
    ],
    references: [
      {
        id: 'ref-1',
        name: `RefName ${payload}`,
        affiliation: `RefAffil ${payload}`,
        email: 'ref@example.edu',
        reference: `RefNote ${payload}`,
      },
    ],
  };
}

/**
 * Stress-overflow profile: 60 work entries, 40 publications, 30 projects, 25 skills.
 */
function buildStressOverflowProfile(): CareerProfile {
  const base = createEmptyProfile();
  base.basics = {
    name: 'Dr. Overflow Stress Candidate',
    nativeName: '壓力測試候選人',
    label: 'Principal Systems Researcher',
    email: 'overflow@example.org',
    phone: '+1-555-0101',
    url: 'https://overflow.example.org/cv',
    summary: 'High-volume career dossier stress-testing multi-page rendering and pagination.',
    location: { city: 'Hong Kong', countryCode: 'HK' },
    profiles: [
      { id: 'soc-ov', network: 'GitHub', username: 'overflow-dev', url: 'https://github.com/overflow-dev' },
    ],
  };
  base.education = [
    {
      id: 'edu-ov-1',
      institution: 'Example Institute of Technology',
      area: 'Computer Science',
      studyType: 'Ph.D.',
      startDate: '2014',
      endDate: '2019',
      score: '4.0/4.0',
    },
  ];
  base.work = Array.from({ length: 60 }, (_, i) => ({
    id: `work-ov-${i + 1}`,
    company: `Enterprise Systems ${i + 1}`,
    position: `Staff Engineer L${(i % 5) + 4}`,
    location: 'Remote',
    startDate: `20${String(10 + (i % 15)).padStart(2, '0')}-01`,
    endDate: `20${String(11 + (i % 15)).padStart(2, '0')}-12`,
    highlights: [`Delivered subsystem #${i + 1} improving p99 throughput by ${(i % 40) + 10}%.`],
  }));
  base.publications = Array.from({ length: 40 }, (_, i) => ({
    id: `pub-ov-${i + 1}`,
    title: `Scalable Consensus Protocol Variant ${i + 1}`,
    authors: ['Overflow Candidate', `Coauthor ${i + 1}`],
    venue: `Intl. Conf. on Systems #${i + 1}`,
    date: String(2016 + (i % 10)),
    type: i % 2 === 0 ? 'conference' : 'journal',
  }));
  base.projects = Array.from({ length: 30 }, (_, i) => ({
    id: `proj-ov-${i + 1}`,
    name: `OpenKernel Module ${i + 1}`,
    description: `Deterministic runtime crate #${i + 1}.`,
    highlights: [`Adopted by ${(i + 1) * 100}+ deployments.`],
    keywords: ['Rust', 'WASM'],
  }));
  base.skills = Array.from({ length: 25 }, (_, i) => ({
    id: `skill-ov-${i + 1}`,
    name: `Domain Track ${i + 1}`,
    level: 'Expert',
    keywords: [`Tool-${i + 1}A`, `Tool-${i + 1}B`, `Tool-${i + 1}C`],
  }));
  return base;
}

// ============================================================================
// 1. Hostile Fuzz Corpus across ALL 20 Predefined Templates (10 Typst + 10 LaTeX)
// ============================================================================

describe('1. Hostile Fuzz Corpus across ALL 20 Predefined Templates (10 Typst + 10 LaTeX)', () => {
  const hostileLatexProfile = buildPayloadInEveryFieldProfile(LATEX_SPECIALS_PAYLOAD);
  const hostileTypstProfile = buildPayloadInEveryFieldProfile(TYPST_SPECIALS_PAYLOAD);
  const multilingualProfile = buildPayloadInEveryFieldProfile(MULTILINGUAL_PAYLOAD);
  const longUrlProfile = buildPayloadInEveryFieldProfile('LongUrlTest', LONG_UNBREAKABLE_URL);
  const emptyProfile = createEmptyProfile();
  const stressOverflowProfile = buildStressOverflowProfile();

  const combinedHostileProfile = buildPayloadInEveryFieldProfile(
    `${LATEX_SPECIALS_PAYLOAD} | ${TYPST_SPECIALS_PAYLOAD} | ${MULTILINGUAL_PAYLOAD}`,
    LONG_UNBREAKABLE_URL
  );

  const fuzzCorpus: Array<{ name: string; profile: CareerProfile; locale: LocaleCode }> = [
    { name: 'LaTeX-breaking specials in every string field', profile: hostileLatexProfile, locale: 'en' },
    { name: 'Typst-breaking specials in every string field', profile: hostileTypstProfile, locale: 'en' },
    { name: 'Multilingual CJK/JA/KO/Arabic RTL/combining/emoji', profile: multilingualProfile, locale: 'zh-Hant' },
    { name: '240-char unbreakable URLs with %20/#frag/&a=1&b=2/_underscore_', profile: longUrlProfile, locale: 'en' },
    { name: 'Completely empty profile (createEmptyProfile)', profile: emptyProfile, locale: 'en' },
    { name: 'Stress-overflow profile (60 work, 40 pubs, 30 projects, 25 skills)', profile: stressOverflowProfile, locale: 'en' },
  ];

  it('verifies inventory of all 20 predefined templates (10 Typst + 10 LaTeX) and 240+ char hostile URL fixture', () => {
    expect(TYPST_TEMPLATES).toHaveLength(10);
    expect(LATEX_TEMPLATES).toHaveLength(10);
    expect(ALL_PREDEFINED_TEMPLATES).toHaveLength(20);

    expect(LONG_UNBREAKABLE_URL.length).toBeGreaterThanOrEqual(240);
    expect(LONG_UNBREAKABLE_URL).not.toMatch(/\s/);
    expect(LONG_UNBREAKABLE_URL).toContain('%20');
    expect(LONG_UNBREAKABLE_URL).toContain('#frag');
    expect(LONG_UNBREAKABLE_URL).toContain('&a=1&b=2');
    expect(LONG_UNBREAKABLE_URL).toContain('_underscore_');

    expect(stressOverflowProfile.work).toHaveLength(60);
    expect(stressOverflowProfile.publications).toHaveLength(40);
    expect(stressOverflowProfile.projects).toHaveLength(30);
    expect(stressOverflowProfile.skills).toHaveLength(25);
  });

  describe.each(LATEX_TEMPLATES)('LaTeX template: $id ($archetype)', (template: TemplateDefinition) => {
    for (const entry of fuzzCorpus) {
      it(`renders safely with balanced braces/environments on: ${entry.name}`, () => {
        const rendered = renderAnyTemplateSource(
          template,
          entry.profile,
          DEFAULT_DESIGN_TOKENS,
          entry.locale
        );

        expect(typeof rendered).toBe('string');
        expect(rendered.length).toBeGreaterThan(100);

        const san = sanitizeTemplateSource('latex', rendered);
        expect(
          san.safe,
          `${template.id} [${entry.name}] sanitizer findings: ${JSON.stringify(san.findings)}`
        ).toBe(true);

        assertBalancedLatexBraces(rendered, `${template.id} [${entry.name}]`);
        assertBalancedLatexEnvironments(rendered, `${template.id} [${entry.name}]`);

        if (entry.profile === hostileLatexProfile) {
          assertNoUnescapedLatexSpecialsInUserSpans(rendered, `${template.id} [${entry.name}]`);
        }

        if (entry.profile === longUrlProfile) {
          // Verify %20 and #frag inside URLs are escaped for LaTeX (\\%20 and \\#frag)
          expect(rendered).toContain('\\%20');
          expect(rendered).toContain('\\#frag');
        }
      });
    }

    it('compiles successfully (ok: true, non-empty pdfBytes or svgPages) on normal and hostile profiles', async () => {
      for (const [label, profile, locale] of [
        ['normal', SAMPLE_MAIN_PROFILE, 'en' as LocaleCode],
        ['combined-hostile', combinedHostileProfile, 'zh-Hant' as LocaleCode],
        ['empty', emptyProfile, 'en' as LocaleCode],
        ['stress-overflow', stressOverflowProfile, 'en' as LocaleCode],
      ] as const) {
        const res = await compileAnyTemplate(template, profile, DEFAULT_DESIGN_TOKENS, locale);
        expect(res.ok, `${template.id} [${label}] error: ${res.error}`).toBe(true);
        expect(res.engine).toBe('latex');
        const hasPdf = Boolean(res.pdfBytes && res.pdfBytes.byteLength > 0);
        const hasSvg = Boolean(res.svgPages && res.svgPages.length > 0 && res.svgPages[0]?.includes('<svg'));
        expect(hasPdf || hasSvg, `${template.id} [${label}] must produce pdfBytes or svgPages`).toBe(true);
      }
    });
  });

  describe.each(TYPST_TEMPLATES)('Typst template: $id ($archetype)', (template: TemplateDefinition) => {
    for (const entry of fuzzCorpus) {
      it(`renders safely and escapes Typst injection on: ${entry.name}`, () => {
        const rendered = renderAnyTemplateSource(
          template,
          entry.profile,
          DEFAULT_DESIGN_TOKENS,
          entry.locale
        );

        expect(typeof rendered).toBe('string');
        expect(rendered.length).toBeGreaterThan(100);

        const san = sanitizeTemplateSource('typst', rendered);
        expect(
          san.safe,
          `${template.id} [${entry.name}] sanitizer findings: ${JSON.stringify(san.findings)}`
        ).toBe(true);

        if (entry.profile === hostileTypstProfile) {
          // Raw unescaped #panic("boom") and #read("/etc/passwd") must NEVER appear executable
          expect(rendered, `${template.id}: unescaped #panic leaked`).not.toContain('#panic("boom")');
          expect(rendered, `${template.id}: unescaped #read leaked`).not.toContain('#read("/etc/passwd")');
          // Escaped forms (either \#panic in markup mode or escaped quotes \" inside string literals) must appear
          expect(rendered).toMatch(/\\#panic\(|#panic\(\\"boom\\"\)/);
          expect(rendered).toMatch(/\\#read\(|#read\(\\"\/etc\/passwd\\"\)/);
        }
      });
    }

    it('compiles successfully (ok: true, non-empty pdfBytes or svgPages) on normal and hostile profiles', async () => {
      for (const [label, profile, locale] of [
        ['normal', SAMPLE_MAIN_PROFILE, 'en' as LocaleCode],
        ['combined-hostile', combinedHostileProfile, 'zh-Hant' as LocaleCode],
        ['empty', emptyProfile, 'en' as LocaleCode],
        ['stress-overflow', stressOverflowProfile, 'en' as LocaleCode],
      ] as const) {
        const res = await compileAnyTemplate(template, profile, DEFAULT_DESIGN_TOKENS, locale);
        expect(res.ok, `${template.id} [${label}] error: ${res.error}`).toBe(true);
        expect(res.engine).toBe('typst');
        const hasPdf = Boolean(res.pdfBytes && res.pdfBytes.byteLength > 0);
        const hasSvg = Boolean(res.svgPages && res.svgPages.length > 0 && res.svgPages[0]?.includes('<svg'));
        expect(hasPdf || hasSvg, `${template.id} [${label}] must produce pdfBytes or svgPages`).toBe(true);
      }
    });
  });
});

// ============================================================================
// 2. Adversarial TeX & Typst Custom-Template Sanitizer Matrix (15+ Attack Payloads)
// ============================================================================

describe('2. Adversarial TeX & Typst Custom-Template Sanitizer Matrix', () => {
  const latexAttacks: Array<{ name: string; payload: string; expectedCode?: string }> = [
    {
      name: 'shell escape \\write18{curl evil}',
      payload: '\\documentclass{article}\\begin{document}\\write18{curl evil}\\end{document}',
      expectedCode: 'TEX_SHELL_ESCAPE',
    },
    {
      name: 'immediate shell escape \\immediate\\write18{sh}',
      payload: '\\documentclass{article}\\begin{document}\\immediate\\write18{sh}\\end{document}',
      expectedCode: 'TEX_SHELL_ESCAPE',
    },
    {
      name: 'multiline split \\immediate\\n\\write18',
      payload: '\\documentclass{article}\n\\begin{document}\n\\immediate\n\\write18{id}\n\\end{document}',
      expectedCode: 'TEX_SHELL_ESCAPE',
    },
    {
      name: 'file inclusion \\input{/etc/passwd}',
      payload: '\\documentclass{article}\\begin{document}\\input{/etc/passwd}\\end{document}',
      expectedCode: 'TEX_FILE_INCLUDE',
    },
    {
      name: 'file inclusion \\include{secret}',
      payload: '\\documentclass{article}\\begin{document}\\include{secret}\\end{document}',
      expectedCode: 'TEX_FILE_INCLUDE',
    },
    {
      name: 'TeX file read primitive \\openin',
      payload: '\\documentclass{article}\\begin{document}\\openin1=/etc/passwd\\end{document}',
      expectedCode: 'TEX_FILE_IO',
    },
    {
      name: 'TeX file write primitive \\openout',
      payload: '\\documentclass{article}\\begin{document}\\openout1=pwn.tex\\end{document}',
      expectedCode: 'TEX_FILE_IO',
    },
    {
      name: 'category code mutation \\catcode (symbolic)',
      payload: '\\documentclass{article}\\catcode`\\@=11\\begin{document}hi\\end{document}',
      expectedCode: 'TEX_CATCODE_MUTATION',
    },
    {
      name: 'category code mutation \\catcode64=11 (numeric digit boundary)',
      payload: '\\documentclass{article}\\catcode64=11\\begin{document}hi\\end{document}',
      expectedCode: 'TEX_CATCODE_MUTATION',
    },
    {
      name: 'control sequence smuggling \\csname write\\endcsname',
      payload: '\\documentclass{article}\\begin{document}\\csname write\\endcsname18{id}\\end{document}',
      expectedCode: 'TEX_CSNAME_SMUGGLING',
    },
    {
      name: 'embedded Lua execution \\directlua{os.execute("id")}',
      payload: '\\documentclass{article}\\begin{document}\\directlua{os.execute("id")}\\end{document}',
      expectedCode: 'TEX_LUA_EXEC',
    },
    {
      name: 'dangerous package \\usepackage{shellesc}',
      payload: '\\documentclass{article}\\usepackage{shellesc}\\begin{document}hi\\end{document}',
      expectedCode: 'TEX_DANGEROUS_PACKAGES',
    },
    {
      name: 'dangerous package \\usepackage{minted}',
      payload: '\\documentclass{article}\\usepackage{minted}\\begin{document}hi\\end{document}',
      expectedCode: 'TEX_DANGEROUS_PACKAGES',
    },
    {
      name: 'TeX hex caret obfuscation ^^77rite18',
      payload: '\\documentclass{article}\\begin{document}\\^^77rite18{id}\\end{document}',
      expectedCode: 'TEX_CARET_OBFUSCATION',
    },
    {
      name: 'Unicode Trojan Source bidi override \\u202E',
      payload: '\\documentclass{article}\\begin{document}Hello \u202EWorld\\end{document}',
      expectedCode: 'DISALLOWED_CONTROL_CHARS',
    },
    {
      name: 'raw PDF object injection \\pdfobj',
      payload: '\\documentclass{article}\\begin{document}\\pdfobj{/JS (alert(1))}\\end{document}',
      expectedCode: 'TEX_PDF_RAW_INJECTION',
    },
    {
      name: 'primitive aliasing via \\let\\evil\\write',
      payload: '\\documentclass{article}\\let\\evil\\write\\begin{document}hi\\end{document}',
      expectedCode: 'TEX_LOWLEVEL_DEF_ABUSE',
    },
  ];

  const typstAttacks: Array<{ name: string; payload: string; expectedCode?: string }> = [
    {
      name: 'Typst parent-dir file read("../etc/passwd")',
      payload: '#let secret = read("../etc/passwd")\n#secret',
      expectedCode: 'TYPST_FS_READ',
    },
    {
      name: 'Typst absolute path read("/etc/passwd")',
      payload: '#let secret = read("/etc/passwd")\n#secret',
      expectedCode: 'TYPST_FS_READ',
    },
    {
      name: 'Typst arbitrary WASM plugin("evil.wasm")',
      payload: '#let p = plugin("evil.wasm")\n#p.run()',
      expectedCode: 'TYPST_WASM_PLUGIN',
    },
    {
      name: 'Typst Unicode Trojan Source bidi override \\u202E',
      payload: '= Resume\nHello \u202EWorld',
      expectedCode: 'DISALLOWED_CONTROL_CHARS',
    },
  ];

  it('blocks ALL 17 LaTeX attack payloads with safe: false', () => {
    expect(latexAttacks.length).toBeGreaterThanOrEqual(14);
    for (const attack of latexAttacks) {
      const result = sanitizeTemplateSource('latex', attack.payload);
      expect(result.safe, `Expected LaTeX attack to be blocked: ${attack.name}`).toBe(false);
      expect(result.sanitizedSource).toBe('');
      expect(result.findings.some((f) => f.severity === 'error')).toBe(true);
      if (attack.expectedCode) {
        expect(
          result.findings.some((f) => f.code === attack.expectedCode),
          `Expected finding code ${attack.expectedCode} for ${attack.name}, got ${JSON.stringify(result.findings)}`
        ).toBe(true);
      }
    }
  });

  it('blocks ALL Typst attack payloads with safe: false', () => {
    for (const attack of typstAttacks) {
      const result = sanitizeTemplateSource('typst', attack.payload);
      expect(result.safe, `Expected Typst attack to be blocked: ${attack.name}`).toBe(false);
      expect(result.sanitizedSource).toBe('');
      expect(result.findings.some((f) => f.severity === 'error')).toBe(true);
      if (attack.expectedCode) {
        expect(
          result.findings.some((f) => f.code === attack.expectedCode),
          `Expected finding code ${attack.expectedCode} for ${attack.name}, got ${JSON.stringify(result.findings)}`
        ).toBe(true);
      }
    }
  });

  it('rejects malicious custom templates directly inside compileAnyTemplate', async () => {
    const baseLatexTemplate = LATEX_TEMPLATES[0];
    if (!baseLatexTemplate) throw new Error('Expected at least one LaTeX template');
    const evilLatexTemplate: TemplateDefinition = {
      ...baseLatexTemplate,
      id: 'custom-evil-latex',
      isCustom: true,
      customSource: '\\documentclass{article}\\begin{document}\\immediate\\write18{id}\\end{document}',
    };
    const latexRes = await compileAnyTemplate(
      evilLatexTemplate,
      SAMPLE_MAIN_PROFILE,
      DEFAULT_DESIGN_TOKENS,
      'en'
    );
    expect(latexRes.ok).toBe(false);
    expect(latexRes.error).toMatch(/TEX_SHELL_ESCAPE|sanitizer|blocked/i);

    const baseTypstTemplate = TYPST_TEMPLATES[0];
    if (!baseTypstTemplate) throw new Error('Expected at least one Typst template');
    const evilTypstTemplate: TemplateDefinition = {
      ...baseTypstTemplate,
      id: 'custom-evil-typst',
      isCustom: true,
      customSource: '#let p = plugin("evil.wasm")\n= {{NAME}}',
    };
    const typstRes = await compileAnyTemplate(
      evilTypstTemplate,
      SAMPLE_MAIN_PROFILE,
      DEFAULT_DESIGN_TOKENS,
      'en'
    );
    expect(typstRes.ok).toBe(false);
    expect(typstRes.error).toMatch(/TYPST_WASM_PLUGIN|plugin/i);
  });

  it('allows clean custom LaTeX and Typst templates (safe: true)', () => {
    const cleanLatex = [
      '\\documentclass[10pt]{article}',
      '\\usepackage[margin=0.75in]{geometry}',
      '\\usepackage{hyperref}',
      '\\begin{document}',
      '\\section*{{{NAME}}}',
      '{{SUMMARY}}',
      '\\end{document}',
    ].join('\n');

    const cleanTypst = [
      '#set page(paper: "us-letter", margin: 0.75in)',
      '#set text(size: 10pt)',
      '= {{NAME}}',
      '_{{LABEL}}_',
      '',
      '== Experience',
      '{{WORK}}',
    ].join('\n');

    const latexCheck = sanitizeTemplateSource('latex', cleanLatex);
    expect(latexCheck.safe).toBe(true);
    expect(latexCheck.findings.filter((f) => f.severity === 'error')).toEqual([]);
    expect(latexCheck.sanitizedSource).toBe(cleanLatex);

    const typstCheck = sanitizeTemplateSource('typst', cleanTypst);
    expect(typstCheck.safe).toBe(true);
    expect(typstCheck.findings.filter((f) => f.severity === 'error')).toEqual([]);
    expect(typstCheck.sanitizedSource).toBe(cleanTypst);
  });
});

// ============================================================================
// 3. Zero-Leak Redaction & Share-Link Stress Suite
// ============================================================================

const CANARIES = {
  email: 'CANARY_EMAIL_991',
  phone: 'CANARY_PHONE_992',
  addr: 'CANARY_ADDR_993',
  gpa: 'CANARY_GPA_994',
  comp: 'CANARY_COMP_995',
  privateWork: 'CANARY_PRIVATE_WORK_996',
  circleOnly: 'CANARY_CIRCLE_ONLY_997',
  ref: 'CANARY_REF_998',
  realName: 'CANARY_REAL_NAME_999',
  corp: 'CANARY_CORP_1000',
  univ: 'CANARY_UNIV_1001',
  personalUrl: 'https://canary-personal-999.example.dev/me',
  workUrl: 'https://canary-corp-1000.example.com/team',
  socialUrl: 'https://github.com/canary_handle_999',
  gradStartYear: '2012-09',
  gradEndYear: '2016-06',
} as const;

function buildCanaryLeakProfile(): CareerProfile {
  const p: CareerProfile = structuredClone(SAMPLE_MAIN_PROFILE);
  p.basics.name = CANARIES.realName;
  p.basics.nativeName = '保密真名測試';
  p.basics.email = `${CANARIES.email}@private.example.org`;
  p.basics.phone = `+1-555-${CANARIES.phone}`;
  p.basics.url = CANARIES.personalUrl;
  p.basics.photoUrl = 'https://cdn.example.org/canary-photo-999.png';
  p.basics.location.address = `742 ${CANARIES.addr} Ave`;
  p.basics.location.postalCode = '94107-CANARY';
  p.basics.summary = `Profile authored by ${CANARIES.realName} while at ${CANARIES.corp} after graduating from ${CANARIES.univ}.`;
  p.basics.profiles = [
    {
      id: 'soc-canary',
      network: 'GitHub',
      username: 'canary_handle_999',
      url: CANARIES.socialUrl,
    },
  ];

  p.work = [
    {
      id: 'work-public-main',
      company: CANARIES.corp,
      position: 'Principal Systems Architect',
      location: 'San Francisco, CA',
      url: CANARIES.workUrl,
      startDate: '2021-01',
      endDate: 'Present',
      summary: `Led core infrastructure engineering at ${CANARIES.corp}.`,
      highlights: ['Built multi-region control plane with 99.995% availability.'],
      compensation: `$520,000 ${CANARIES.comp}`,
    },
    {
      id: 'work-private-secret',
      company: CANARIES.privateWork,
      position: 'Confidential Stealth Advisor',
      location: 'Remote',
      startDate: '2024-01',
      endDate: 'Present',
      summary: `Stealth engagement ${CANARIES.privateWork}`,
      highlights: [`Top-secret deliverable ${CANARIES.privateWork}`],
      compensation: `$150,000 ${CANARIES.comp}`,
    },
  ];

  p.education = [
    {
      id: 'edu-canary-1',
      institution: CANARIES.univ,
      area: 'Computer Science',
      studyType: 'Ph.D.',
      location: 'Boston, MA',
      startDate: CANARIES.gradStartYear,
      endDate: CANARIES.gradEndYear,
      score: `3.99 ${CANARIES.gpa}`,
      thesis: `Distributed Reliability at ${CANARIES.univ}`,
      advisor: 'Prof. Ada Advisor',
      honors: ['Distinguished Fellowship'],
    },
  ];

  p.projects = [
    {
      id: 'proj-public',
      name: 'Open Telemetry Engine',
      description: 'Public distributed tracing library.',
      highlights: ['10k GitHub stars'],
      keywords: ['Rust', 'Tracing'],
      url: `${CANARIES.personalUrl}/otel`,
    },
    {
      id: 'proj-circle-only',
      name: CANARIES.circleOnly,
      description: `Circle-restricted prototype ${CANARIES.circleOnly}`,
      highlights: [`Shared only with trusted circle ${CANARIES.circleOnly}`],
      keywords: ['TrustedCircle'],
    },
  ];

  p.publications = [
    {
      id: 'pub-canary-1',
      title: 'Deterministic Privacy-Preserving Redaction',
      authors: [CANARIES.realName, 'Dr. External Coauthor'],
      venue: 'SOSP',
      date: '2025',
      type: 'conference',
      url: `${CANARIES.personalUrl}/paper`,
    },
  ];

  p.teaching = [
    {
      id: 'teach-canary-1',
      course: 'CS 700 Distributed Systems',
      institution: CANARIES.univ,
      role: 'Lecturer',
      term: 'Spring 2025',
      url: 'https://courses.canary-univ-1001.example.edu/cs700',
    },
  ];

  p.advising = [
    {
      id: 'adv-canary-1',
      studentName: 'Jordan Student',
      level: 'PhD',
      institution: CANARIES.univ,
      startDate: '2023',
      endDate: 'Present',
    },
  ];

  p.patents = [
    {
      id: 'pat-canary-1',
      title: 'Zero-Leak Serialization Pipeline',
      patentNumber: 'US-2026-0001',
      inventors: [CANARIES.realName, 'Pat Co-Inventor'],
      status: 'granted',
    },
  ];

  p.talks = [
    {
      id: 'talk-canary-1',
      title: 'Privacy by Construction',
      event: 'SystemsConf',
      date: '2025-11',
      type: 'keynote',
      url: `${CANARIES.personalUrl}/slides`,
    },
  ];

  p.certificates = [];
  p.volunteer = [];

  p.references = [
    {
      id: 'ref-canary-1',
      name: `Prof. ${CANARIES.ref}`,
      affiliation: CANARIES.univ,
      email: `${CANARIES.ref}@example.edu`,
      reference: `Confidential letter ${CANARIES.ref}`,
    },
  ];

  return p;
}

const CANARY_POLICY: VisibilityPolicy = {
  defaultLevel: 'public',
  sections: {
    references: { level: 'private' },
  },
  items: {
    'work-private-secret': { level: 'private' },
    'proj-circle-only': { level: 'circles', circleIds: ['circle-trusted'] },
  },
  sensitiveFields: {
    email: { level: 'followers' },
    phone: { level: 'private' },
    'location.address': { level: 'private' },
    'location.postalCode': { level: 'private' },
    'education.score': { level: 'mutuals' },
    'work.compensation': { level: 'private' },
  },
};

function assertContainsNone(serialized: string, forbidden: readonly string[], label: string): void {
  for (const token of forbidden) {
    expect(serialized, `${label}: leaked forbidden canary "${token}"`).not.toContain(token);
  }
}

describe('3. Zero-Leak Redaction & Share-Link Stress Suite', () => {
  describe('Direct Redaction Engine Matrix (JSON.stringify zero-leak assertions)', () => {
    it('public viewer (no follow/circle) sees ZERO private/follower/mutual/circle canaries', () => {
      const raw = buildCanaryLeakProfile();
      const res = redactProfileForAudience(raw, CANARY_POLICY, { viewerLevel: 'public' });
      const serialized = JSON.stringify(res);

      assertContainsNone(
        serialized,
        [
          CANARIES.email,
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
        ],
        'public viewer'
      );
      expect(serialized).toContain(CANARIES.realName);
      expect(serialized).toContain(CANARIES.corp);
      expect(serialized).toContain(CANARIES.univ);
    });

    it('follower viewer sees follower-tier email and ZERO mutual/circle/private canaries', () => {
      const raw = buildCanaryLeakProfile();
      const res = redactProfileForAudience(raw, CANARY_POLICY, { viewerLevel: 'followers' });
      const serialized = JSON.stringify(res);

      expect(serialized).toContain(CANARIES.email);
      assertContainsNone(
        serialized,
        [
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
        ],
        'follower viewer'
      );
    });

    it('mutual viewer sees mutual-tier GPA (and email) and ZERO circle/private canaries', () => {
      const raw = buildCanaryLeakProfile();
      const res = redactProfileForAudience(raw, CANARY_POLICY, { viewerLevel: 'mutuals' });
      const serialized = JSON.stringify(res);

      expect(serialized).toContain(CANARIES.email);
      expect(serialized).toContain(CANARIES.gpa);
      assertContainsNone(
        serialized,
        [
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
        ],
        'mutual viewer'
      );
    });

    it('circle member sees circle item and ZERO private canaries', () => {
      const raw = buildCanaryLeakProfile();
      const res = redactProfileForAudience(raw, CANARY_POLICY, {
        viewerLevel: 'public',
        viewerCircleIds: ['circle-trusted'],
      });
      const serialized = JSON.stringify(res);

      expect(serialized).toContain(CANARIES.circleOnly);
      assertContainsNone(
        serialized,
        [
          CANARIES.email,
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.ref,
        ],
        'circle member'
      );
    });

    it('blind review (blindReview: true, maskOrganizations: true) leaks ZERO identity, contact, URLs, graduation years, references, employers, or universities', () => {
      const raw = buildCanaryLeakProfile();
      const res = redactAndAnonymizeProfile(
        raw,
        CANARY_POLICY,
        { viewerLevel: 'public' },
        { blindReview: true, maskOrganizations: true }
      );
      const serialized = JSON.stringify(res);

      assertContainsNone(
        serialized,
        [
          CANARIES.realName,
          '保密真名測試',
          CANARIES.email,
          CANARIES.phone,
          CANARIES.addr,
          '94107-CANARY',
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
          CANARIES.corp,
          CANARIES.univ,
          CANARIES.personalUrl,
          CANARIES.workUrl,
          CANARIES.socialUrl,
          'canary-personal-999.example.dev',
          'canary-corp-1000.example.com',
          'canary_handle_999',
          'canary-photo-999.png',
          'courses.canary-univ-1001.example.edu',
          CANARIES.gradStartYear,
          CANARIES.gradEndYear,
        ],
        'blind review + maskOrganizations'
      );

      expect(res.profile.basics.name).toBe('[Candidate]');
      expect(res.profile.work[0]?.company).toBe('[Organization A]');
      expect(res.profile.education[0]?.institution).toBe('[Institution 1]');
      expect(res.profile.education[0]?.startDate).toBe('[Redacted]');
      expect(res.profile.education[0]?.endDate).toBe('[Redacted]');
      expect(res.profile.references).toEqual([]);
      expect(res.redactionSummary.anonymized).toBe(true);
    });
  });

  describe('HTTP Endpoint Enforcement via createApp(...)', () => {
    const fixedNow = new Date('2026-08-01T12:00:00.000Z');
    const ownerId = 'owner-canary-uid';
    const grants = new Map<string, ShareViewerGrantRecord>();

    const viewersByToken: Record<string, VerifiedViewer> = {
      'tok-stranger': { uid: 'viewer-stranger', email: 'stranger@example.com', name: 'Stranger' },
      'tok-follower': { uid: 'viewer-follower', email: 'follower@example.com', name: 'Follower' },
      'tok-mutual': { uid: 'viewer-mutual', email: 'mutual@example.com', name: 'Mutual' },
      'tok-circle': { uid: 'viewer-circle', email: 'circle@example.com', name: 'Trusted Member' },
    };

    const branch: ResumeBranch = {
      ownerId,
      branchId: 'main',
      name: 'Master Profile',
      isMain: true,
      headCommitId: 'commit-1',
      locale: 'en',
      templateId: 'typst-classic-single',
      designTokens: DEFAULT_DESIGN_TOKENS,
      data: buildCanaryLeakProfile(),
      visibility: CANARY_POLICY,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-07-01T00:00:00.000Z',
    };

    const shareLinks: Record<string, ShareLink> = {
      'share-public': {
        shareId: 'share-public',
        ownerId,
        branchId: 'main',
        templateId: 'typst-classic-single',
        label: 'Public Link',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: false,
        maskOrganizations: false,
        revoked: false,
        expiresAt: '2026-09-01T00:00:00.000Z',
        createdAt: '2026-07-01T00:00:00.000Z',
      },
      'share-revoked': {
        shareId: 'share-revoked',
        ownerId,
        branchId: 'main',
        templateId: 'typst-classic-single',
        label: 'Revoked Link',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: false,
        maskOrganizations: false,
        revoked: true,
        expiresAt: '2026-09-01T00:00:00.000Z',
        createdAt: '2026-07-01T00:00:00.000Z',
      },
      'share-expired': {
        shareId: 'share-expired',
        ownerId,
        branchId: 'main',
        templateId: 'typst-classic-single',
        label: 'Expired Link',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: false,
        maskOrganizations: false,
        revoked: false,
        expiresAt: '2026-07-15T00:00:00.000Z',
        createdAt: '2026-07-01T00:00:00.000Z',
      },
      'share-circle': {
        shareId: 'share-circle',
        ownerId,
        branchId: 'main',
        templateId: 'typst-classic-single',
        label: 'Trusted Circle Share',
        audienceTier: 'circles',
        allowedCircleIds: ['circle-trusted'],
        blindReview: false,
        maskOrganizations: false,
        revoked: false,
        expiresAt: '2026-09-01T00:00:00.000Z',
        createdAt: '2026-07-01T00:00:00.000Z',
      },
      'share-blind': {
        shareId: 'share-blind',
        ownerId,
        branchId: 'main',
        templateId: 'latex-academic-cv',
        label: 'Double-Blind Review Share',
        audienceTier: 'public',
        allowedCircleIds: [],
        blindReview: true,
        maskOrganizations: true,
        revoked: false,
        expiresAt: '2026-09-01T00:00:00.000Z',
        createdAt: '2026-07-01T00:00:00.000Z',
      },
    };

    const followEdges = new Set<string>([
      `viewer-follower__${ownerId}`,
      `viewer-mutual__${ownerId}`,
      `${ownerId}__viewer-mutual`,
    ]);

    const circles: SharingCircle[] = [
      {
        circleId: 'circle-trusted',
        ownerId,
        name: 'Trusted Reviewers',
        source: 'manual',
        memberUids: ['viewer-circle'],
        memberEmails: [],
        memberAtprotoDids: [],
        updatedAt: '2026-07-01T00:00:00.000Z',
      },
    ];

    const publicProfiles: Record<string, PublicProfileCard> = {
      [ownerId]: {
        uid: ownerId,
        displayName: CANARIES.realName,
        handle: 'canary_handle_999',
        updatedAt: '2026-07-01T00:00:00.000Z',
      },
    };

    const store: ServerStore = {
      async getShareLink(shareId) {
        return shareLinks[shareId] ?? null;
      },
      async getBranch(oid, bid) {
        return oid === ownerId && bid === 'main' ? branch : null;
      },
      async getPublicProfile(uid) {
        return publicProfiles[uid] ?? null;
      },
      async hasFollowEdge(followerUid, targetUid) {
        return followEdges.has(`${followerUid}__${targetUid}`);
      },
      async getCirclesForOwner(oid) {
        return oid === ownerId ? circles : [];
      },
      async upsertShareGrant(grant) {
        grants.set(`${grant.shareId}__${grant.viewerUid}`, grant);
      },
    };

    const ALL_CANARY_STRINGS = [
      CANARIES.email,
      CANARIES.phone,
      CANARIES.addr,
      CANARIES.gpa,
      CANARIES.comp,
      CANARIES.privateWork,
      CANARIES.circleOnly,
      CANARIES.ref,
      CANARIES.realName,
      CANARIES.corp,
      CANARIES.univ,
    ] as const;

    let server: http.Server;
    let baseUrl: string;

    beforeAll(async () => {
      const app = createApp({
        store,
        now: () => fixedNow,
        verifyIdToken: async (token) => {
          const viewer = viewersByToken[token];
          if (!viewer) throw new Error('Invalid token');
          return viewer;
        },
      });
      server = app.listen(0, '127.0.0.1');
      await new Promise<void>((resolve) => server.once('listening', resolve));
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
    });

    afterAll(async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    });

    it('rejects unauthenticated GET /api/shares/:id with 401 and leaks zero canaries', async () => {
      for (const headers of [
        {},
        { Authorization: 'Bearer ' },
        { Authorization: 'Bearer forged-invalid-jwt' },
      ] as Record<string, string>[]) {
        const res = await fetch(`${baseUrl}/api/shares/share-public`, { headers });
        expect(res.status).toBe(401);
        const text = await res.text();
        assertContainsNone(text, ALL_CANARY_STRINGS, '401 unauthenticated share');
      }
    });

    it('rejects revoked share link with 403 and leaks zero canaries', async () => {
      const res = await fetch(`${baseUrl}/api/shares/share-revoked`, {
        headers: { Authorization: 'Bearer tok-stranger' },
      });
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.code).toBe('SHARE_REVOKED');
      assertContainsNone(JSON.stringify(body), ALL_CANARY_STRINGS, '403 revoked share');
    });

    it('rejects expired share link with 410 and leaks zero canaries', async () => {
      const res = await fetch(`${baseUrl}/api/shares/share-expired`, {
        headers: { Authorization: 'Bearer tok-stranger' },
      });
      expect(res.status).toBe(410);
      const body = await res.json();
      expect(body.code).toBe('SHARE_EXPIRED');
      assertContainsNone(JSON.stringify(body), ALL_CANARY_STRINGS, '410 expired share');
    });

    it('rejects unauthorized circle share with 403 and leaks zero canaries', async () => {
      const res = await fetch(`${baseUrl}/api/shares/share-circle`, {
        headers: { Authorization: 'Bearer tok-stranger' },
      });
      expect(res.status).toBe(403);
      const body = await res.json();
      expect(body.code).toBe('FORBIDDEN_CIRCLE');
      assertContainsNone(JSON.stringify(body), ALL_CANARY_STRINGS, '403 unauthorized circle');
    });

    it('grants authorized circle member 200 with circle item and ZERO private canaries', async () => {
      const res = await fetch(`${baseUrl}/api/shares/share-circle`, {
        headers: { Authorization: 'Bearer tok-circle' },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as RedactedShareResponse;
      const serialized = JSON.stringify(body);

      expect(serialized).toContain(CANARIES.circleOnly);
      assertContainsNone(
        serialized,
        [
          CANARIES.email,
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.ref,
        ],
        '200 authorized circle share'
      );
      expect(grants.has('share-circle__viewer-circle')).toBe(true);
    });

    it('serves blind-review share link with 200 and ZERO identifying/org/univ/graduation canaries in JSON.stringify(response)', async () => {
      const res = await fetch(`${baseUrl}/api/shares/share-blind`, {
        headers: { Authorization: 'Bearer tok-stranger' },
      });
      expect(res.status).toBe(200);
      const body = (await res.json()) as RedactedShareResponse;
      const serialized = JSON.stringify(body);

      expect(body.ownerDisplayName).toBe('[Candidate]');
      expect(body.blindReview).toBe(true);
      expect(body.maskOrganizations).toBe(true);

      assertContainsNone(
        serialized,
        [
          CANARIES.realName,
          '保密真名測試',
          CANARIES.email,
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
          CANARIES.corp,
          CANARIES.univ,
          CANARIES.personalUrl,
          CANARIES.workUrl,
          CANARIES.socialUrl,
          CANARIES.gradStartYear,
          CANARIES.gradEndYear,
        ],
        '200 blind-review share HTTP response'
      );
    });

    it('enforces audience tiers end-to-end on GET /api/profiles/:targetUid/:branchId', async () => {
      // Public stranger
      const pubRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
        headers: { Authorization: 'Bearer tok-stranger' },
      });
      expect(pubRes.status).toBe(200);
      const pubStr = JSON.stringify(await pubRes.json());
      assertContainsNone(
        pubStr,
        [
          CANARIES.email,
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
        ],
        'HTTP /api/profiles public stranger'
      );

      // Follower
      const folRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
        headers: { Authorization: 'Bearer tok-follower' },
      });
      expect(folRes.status).toBe(200);
      const folStr = JSON.stringify(await folRes.json());
      expect(folStr).toContain(CANARIES.email);
      assertContainsNone(
        folStr,
        [
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.gpa,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
        ],
        'HTTP /api/profiles follower'
      );

      // Mutual
      const mutRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
        headers: { Authorization: 'Bearer tok-mutual' },
      });
      expect(mutRes.status).toBe(200);
      const mutStr = JSON.stringify(await mutRes.json());
      expect(mutStr).toContain(CANARIES.email);
      expect(mutStr).toContain(CANARIES.gpa);
      assertContainsNone(
        mutStr,
        [
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.circleOnly,
          CANARIES.ref,
        ],
        'HTTP /api/profiles mutual'
      );

      // Circle member
      const cirRes = await fetch(`${baseUrl}/api/profiles/${ownerId}/main`, {
        headers: { Authorization: 'Bearer tok-circle' },
      });
      expect(cirRes.status).toBe(200);
      const cirStr = JSON.stringify(await cirRes.json());
      expect(cirStr).toContain(CANARIES.circleOnly);
      assertContainsNone(
        cirStr,
        [
          CANARIES.phone,
          CANARIES.addr,
          CANARIES.comp,
          CANARIES.privateWork,
          CANARIES.ref,
        ],
        'HTTP /api/profiles circle member'
      );
    });

    it('enforces server-side sanitizer on POST /api/templates/validate', async () => {
      const unauth = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine: 'latex', sourceCode: '\\write18{id}' }),
      });
      expect(unauth.status).toBe(401);

      const blocked = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-stranger',
        },
        body: JSON.stringify({ engine: 'latex', sourceCode: '\\immediate\\write18{curl evil}' }),
      });
      expect(blocked.status).toBe(200);
      const blockedJson = (await blocked.json()) as { safe: boolean; findings: Array<{ code: string }> };
      expect(blockedJson.safe).toBe(false);
      expect(blockedJson.findings.some((f) => f.code === 'TEX_SHELL_ESCAPE')).toBe(true);

      const allowed = await fetch(`${baseUrl}/api/templates/validate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer tok-stranger',
        },
        body: JSON.stringify({ engine: 'typst', sourceCode: '= Clean Resume\nHello world.' }),
      });
      expect(allowed.status).toBe(200);
      const allowedJson = (await allowed.json()) as { safe: boolean; findings: unknown[] };
      expect(allowedJson.safe).toBe(true);
    });
  });
});
