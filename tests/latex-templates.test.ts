import { describe, expect, it } from 'vitest';
import { LATEX_TEMPLATES, renderLatexSource } from '../src/compilers/latex/templates';
import {
  clearLatexCompilerCache,
  compileLatex,
  getLatexCacheStats,
} from '../src/compilers/latex/compiler';
import { extractTextFromPdf, getPdfPageCount } from '../src/compilers/pdfPreview';
import { sanitizeTemplateSource } from '../src/lib/texSanitizer';
import { SAMPLE_CJK_PROFILE, SAMPLE_MAIN_PROFILE } from '../src/data/sampleProfiles';
import {
  DEFAULT_DESIGN_TOKENS,
  type CareerProfile,
  type DesignTokens,
  type LocaleCode,
} from '../src/types/career';

const EXPECTED_TEMPLATE_IDS = [
  'latex-classic-single',
  'latex-modern-sidebar',
  'latex-academic-cv',
  'latex-swiss-grid',
  'latex-executive-serif',
  'latex-tech-ats',
  'latex-compact-dense',
  'latex-split-header',
  'latex-timeline-narrative',
  'latex-cjk-bilingual',
] as const;

/**
 * Strip unescaped LaTeX comments and verify every \begin{env} matches a properly nested \end{env}.
 */
function assertBalancedEnvironments(source: string, label: string): void {
  const stripped = source
    .split('\n')
    .map((line) => {
      let out = '';
      for (let i = 0; i < line.length; i++) {
        if (line[i] === '%' && (i === 0 || line[i - 1] !== '\\')) break;
        out += line[i];
      }
      return out;
    })
    .join('\n');

  const stack: string[] = [];
  const regex = /\\(begin|end)\{([a-zA-Z0-9*]+)\}/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(stripped)) !== null) {
    const [, kind, env] = match;
    if (!env) continue;
    if (kind === 'begin') {
      stack.push(env);
    } else {
      const top = stack.pop();
      expect(top, `${label}: mismatched \\end{${env}} (expected \\end{${top ?? 'NONE'}})`).toBe(env);
    }
  }

  expect(stack, `${label}: unclosed LaTeX environments: ${stack.join(', ')}`).toEqual([]);
  expect(stripped, `${label}: missing \\begin{document}`).toContain('\\begin{document}');
  expect(stripped, `${label}: missing \\end{document}`).toContain('\\end{document}');
}

function createLatinOnlyProfile(): CareerProfile {
  return {
    basics: {
      name: 'Ada Lovelace',
      label: 'Principal Analytical Engine Architect',
      email: 'ada@analytical.org',
      phone: '+44 20 7946 0958',
      url: 'https://analytical.org/ada',
      summary: 'Pioneered algorithmic computation and symbolic sequence generation for mechanical engines.',
      location: { city: 'London', countryCode: 'UK' },
      profiles: [
        { id: 's1', network: 'GitHub', username: 'adalovelace', url: 'https://github.com/adalovelace' },
      ],
    },
    work: [
      {
        id: 'w1',
        company: 'Babbage Engine Works',
        position: 'Chief Algorithmist',
        location: 'London, UK',
        startDate: '1842-10',
        endDate: '1843-09',
        summary: 'Designed Bernoulli number routines.',
        highlights: ['Published Note G, the first computer algorithm intended for machine execution.'],
      },
    ],
    education: [
      {
        id: 'e1',
        institution: 'University of London (Private Study)',
        area: 'Mathematics & Logic',
        studyType: 'Honors',
        startDate: '1833',
        endDate: '1841',
        advisor: 'Augustus De Morgan',
      },
    ],
    skills: [
      { id: 'sk1', name: 'Mathematics', level: 'Expert', keywords: ['Calculus', 'Symbolic Logic', 'Number Theory'] },
    ],
    projects: [
      {
        id: 'p1',
        name: 'Bernoulli Punch-Card Routine',
        description: 'Stepwise instruction table for computing Bernoulli numbers.',
        highlights: ['Verified hand-traced register state across 25 execution cycles.'],
        keywords: ['Algorithms', 'Punch Cards'],
        url: 'https://analytical.org/note-g',
      },
    ],
    publications: [
      {
        id: 'pub1',
        title: 'Sketch of the Analytical Engine with Notes by the Translator',
        authors: ['Ada Lovelace', 'Luigi Menabrea'],
        venue: 'Scientific Memoirs',
        date: '1843',
        type: 'journal',
        doi: '10.1000/note-g',
      },
    ],
    grants: [],
    teaching: [],
    talks: [],
    patents: [],
    service: [],
    advising: [],
    awards: [],
    certificates: [],
    volunteer: [],
    languages: [{ id: 'l1', language: 'English', fluency: 'Native' }],
    interests: [],
    references: [],
  };
}

function createHostileProfile(): CareerProfile {
  const longUrl =
    'https://example.org/very/long/path/' +
    'segment_with_underscores_and_100%_percent_signs_and_#hash_'.repeat(5) +
    '?a=1&b=2#anchor';

  return {
    basics: {
      name: 'Mallory % $ # _ & { } ~ ^ \\ O\'Brien \u202E',
      label: '100% R&D Lead | C++ & TeX_Ninja ^2 ~approx #1 $500k {braces} \\write18{id}',
      email: 'mallory+test_1@example.org',
      phone: '+1 (555) 100% #99',
      url: longUrl,
      summary:
        'Survived hostile input: %comment $math$ #arg _sub &tab {grp} ~nbsp ^sup \\input{/etc/passwd} ^^41 <tag> |pipe| 🚀 مرحبا',
      location: { city: 'San Francisco & Zürich', region: 'CA_US' },
      profiles: [{ id: 'p-hostile', network: 'Web & GitHub', username: 'user_name#1', url: longUrl }],
    },
    work: Array.from({ length: 12 }, (_, idx) => ({
      id: `work-${idx}`,
      company: `Corp #${idx + 1} & Co_Ltd (100% $USD)`,
      position: `Staff Engineer ~ Level ^${idx + 1} {Principal}`,
      location: 'Remote \\ HQ',
      url: longUrl,
      startDate: '2020-01',
      endDate: '2026-01',
      highlights: [
        `Reduced latency by 45% & saved $2.5M using C++_20 #SIMD ~O(1) \\directlua{os.execute("id")}.`,
        `Handled URL ${longUrl} without breaking column bounds.`,
      ],
    })),
    education: [
      {
        id: 'edu-h',
        institution: 'Institute of % & _ Science',
        area: 'CS {Systems} ^AI',
        studyType: 'Ph.D.',
        startDate: '2015',
        endDate: '2019',
        score: '4.0/4.0 (100%)',
        thesis: 'Escaping \\catcode`\\@=11 & $math$ in TeX',
      },
    ],
    skills: [
      { id: 'sk-h', name: 'C# & F# / C++', keywords: ['100% Safe', 'foo_bar', '$PATH', '~user', '^regex'] },
    ],
    projects: [],
    publications: [
      {
        id: 'pub-h',
        title: 'Defending Against \\write18 & % Injection in 100% of Templates',
        authors: ['Mallory O\'Brien', 'A_B & C$D'],
        venue: 'IEEE S&P #2026',
        date: '2026-05',
        type: 'conference',
        url: longUrl,
        doi: '10.1109/SP_2026.100%',
      },
    ],
    grants: [],
    teaching: [],
    talks: [],
    patents: [],
    service: [],
    advising: [],
    awards: [],
    certificates: [],
    volunteer: [],
    languages: [],
    interests: [],
    references: [],
  };
}

function createEmptySectionsProfile(): CareerProfile {
  return {
    basics: {
      name: 'Minimal User',
      label: 'Engineer',
      email: 'min@example.com',
      summary: '',
      location: {},
      profiles: [],
    },
    work: [],
    education: [],
    skills: [],
    projects: [],
    publications: [],
    grants: [],
    teaching: [],
    talks: [],
    patents: [],
    service: [],
    advising: [],
    awards: [],
    certificates: [],
    volunteer: [],
    languages: [],
    interests: [],
    references: [],
  };
}

describe('LaTeX Templates & Structural Integrity', () => {
  it('exports all 10 required predefined LaTeX templates with unique IDs and archetypes', () => {
    expect(LATEX_TEMPLATES).toHaveLength(10);
    const ids = LATEX_TEMPLATES.map((t) => t.id);
    expect(ids).toEqual([...EXPECTED_TEMPLATE_IDS]);
    const archetypes = new Set(LATEX_TEMPLATES.map((t) => t.archetype));
    expect(archetypes.size).toBe(10);
    for (const tpl of LATEX_TEMPLATES) {
      expect(tpl.engine).toBe('latex');
      expect(tpl.supportsCjk).toBe(true);
    }
  });

  it('produces genuinely distinct LaTeX layout structures across all 10 templates', () => {
    const rendered = Object.fromEntries(
      LATEX_TEMPLATES.map((t) => [
        t.id,
        renderLatexSource(t.id, SAMPLE_MAIN_PROFILE, DEFAULT_DESIGN_TOKENS, 'en'),
      ])
    );

    // 1. Classic Single: centered header + horizontal rules
    expect(rendered['latex-classic-single']).toContain('\\begin{center}');
    // 2. Modern Sidebar: 30/70 minipage two-column sidebar
    expect(rendered['latex-modern-sidebar']).toContain('0.29\\textwidth');
    expect(rendered['latex-modern-sidebar']).toContain('0.66\\textwidth');
    // 3. Academic CV: fancyhdr running headers + categorized numbered publications + academic sections
    expect(rendered['latex-academic-cv']).toContain('\\usepackage{fancyhdr}');
    expect(rendered['latex-academic-cv']).toContain('\\begin{enumerate}');
    expect(rendered['latex-academic-cv']).toContain('Journal Articles');
    expect(rendered['latex-academic-cv']).toContain('Grants \\& Funding');
    expect(rendered['latex-academic-cv']).toContain('Mentoring \\& Advising');
    // 4. Swiss Grid: asymmetric 22/75 left-margin grid
    expect(rendered['latex-swiss-grid']).toContain('0.22\\textwidth');
    expect(rendered['latex-swiss-grid']).toContain('0.75\\textwidth');
    // 5. Executive Serif: bordered summary callout box + 4-column tabularx metrics strip
    expect(rendered['latex-executive-serif']).toContain('\\fcolorbox{vfaccent}{vftint}');
    expect(rendered['latex-executive-serif']).toContain('\\begin{tabularx}');
    // 6. Tech ATS: clean single column without layout minipages/tables
    expect(rendered['latex-tech-ats']).not.toContain('\\begin{minipage}');
    expect(rendered['latex-tech-ats']).not.toContain('\\begin{tabularx}');
    // 7. Compact Dense: two-zone 64/33 split
    expect(rendered['latex-compact-dense']).toContain('0.64\\textwidth');
    expect(rendered['latex-compact-dense']).toContain('0.33\\textwidth');
    // 8. Split Header: dark/accent banner box
    expect(rendered['latex-split-header']).toContain('\\colorbox{vfaccent}');
    expect(rendered['latex-split-header']).toContain('\\color{white}');
    // 9. Timeline Narrative: chronological spine markers
    expect(rendered['latex-timeline-narrative']).toContain('\\textbullet');
    expect(rendered['latex-timeline-narrative']).toContain('0.17\\linewidth');
    // 10. CJK Bilingual: bilingual framed header + dual headings under zh-Hant
    const cjkRendered = renderLatexSource(
      'latex-cjk-bilingual',
      SAMPLE_CJK_PROFILE,
      DEFAULT_DESIGN_TOKENS,
      'zh-Hant'
    );
    expect(cjkRendered).toContain('\\usepackage{xeCJK}');
    expect(cjkRendered).toContain('\\setCJKmainfont{Noto Sans CJK TC}');
    expect(cjkRendered).toContain('工作經歷');
    expect(cjkRendered).toContain('EXPERIENCE'.toLowerCase().replace(/^./, (c) => c) ? 'Experience' : '');
  });

  it('has balanced \\begin{...}/\\end{...} and passes sanitizeTemplateSource for all 10 templates', () => {
    const profiles: Array<{ label: string; profile: CareerProfile; locale: LocaleCode }> = [
      { label: 'sample-en', profile: SAMPLE_MAIN_PROFILE, locale: 'en' },
      { label: 'sample-cjk-zhHant', profile: SAMPLE_CJK_PROFILE, locale: 'zh-Hant' },
      { label: 'latin-only', profile: createLatinOnlyProfile(), locale: 'en' },
      { label: 'empty-sections', profile: createEmptySectionsProfile(), locale: 'en' },
    ];

    for (const tpl of LATEX_TEMPLATES) {
      for (const { label, profile, locale } of profiles) {
        const src = renderLatexSource(tpl.id, profile, DEFAULT_DESIGN_TOKENS, locale);
        assertBalancedEnvironments(src, `${tpl.id}/${label}`);
        const check = sanitizeTemplateSource('latex', src);
        expect(
          check.safe,
          `${tpl.id}/${label} failed sanitizer: ${JSON.stringify(check.findings)}`
        ).toBe(true);
      }
    }
  });

  it('switches automatically between lean pdftex preamble (Latin) and XeLaTeX + xeCJK preamble (CJK)', () => {
    const latin = createLatinOnlyProfile();
    const latinSrc = renderLatexSource('latex-classic-single', latin, DEFAULT_DESIGN_TOKENS, 'en');
    expect(latinSrc).toContain('\\usepackage[utf8]{inputenc}');
    expect(latinSrc).toContain('\\usepackage[T1]{fontenc}');
    expect(latinSrc).not.toContain('\\usepackage{xeCJK}');

    const zhHansSrc = renderLatexSource('latex-classic-single', latin, DEFAULT_DESIGN_TOKENS, 'zh-Hans');
    expect(zhHansSrc).toContain('\\usepackage{xeCJK}');
    expect(zhHansSrc).toContain('\\setCJKmainfont{Noto Sans CJK SC}');
    expect(zhHansSrc).not.toContain('\\usepackage[utf8]{inputenc}');

    const jaSrc = renderLatexSource('latex-cjk-bilingual', SAMPLE_CJK_PROFILE, DEFAULT_DESIGN_TOKENS, 'ja');
    expect(jaSrc).toContain('\\usepackage{xeCJK}');
    expect(jaSrc).toContain('\\setCJKmainfont{Noto Sans CJK JP}');
    expect(jaSrc).toContain('職務経歴');

    const koSrc = renderLatexSource('latex-cjk-bilingual', latin, DEFAULT_DESIGN_TOKENS, 'ko');
    expect(koSrc).toContain('\\setCJKmainfont{Noto Sans CJK KR}');
    expect(koSrc).toContain('경력');
  });

  it('escapes all LaTeX specials, hostile injection strings, bidi chars, and 200-char URLs across all 10 templates', () => {
    const hostile = createHostileProfile();
    for (const tpl of LATEX_TEMPLATES) {
      const src = renderLatexSource(tpl.id, hostile, DEFAULT_DESIGN_TOKENS, 'en');
      assertBalancedEnvironments(src, `${tpl.id}/hostile`);

      // Must pass sanitizer despite hostile profile fields containing \write18, \input, \catcode, ^^41, \u202E
      const check = sanitizeTemplateSource('latex', src);
      expect(
        check.safe,
        `${tpl.id}/hostile failed sanitizer: ${JSON.stringify(check.findings)}`
      ).toBe(true);

      // Verify hostile TeX commands were neutralized via \textbackslash{}
      expect(src).toContain('\\textbackslash{}write18');
      expect(src).toContain('\\textbackslash{}input');
      expect(src).toContain('\\textbackslash{}catcode');
      expect(src).toContain('\\%');
      expect(src).toContain('\\$');
      expect(src).toContain('\\#');
      expect(src).toContain('\\_');
      expect(src).toContain('\\&');
      expect(src).toContain('\\textasciitilde{}');
      expect(src).toContain('\\textasciicircum{}');
      expect(src).not.toContain('\u202E');
    }
  });

  it('respects DesignTokens (pageSize, margins, colors, typography, sectionOrder)', () => {
    const customTokens: DesignTokens = {
      ...DEFAULT_DESIGN_TOKENS,
      pageSize: 'a4',
      marginPreset: 'airy',
      accentColor: '#991b1b',
      textColor: '#0f172a',
      fontSizePt: 11,
      lineHeight: 1.45,
      sectionSpacingPt: 14,
      sectionOrder: ['basics', 'publications', 'education', 'work'],
    };

    const src = renderLatexSource('latex-classic-single', SAMPLE_MAIN_PROFILE, customTokens, 'en');
    expect(src).toContain('a4paper');
    expect(src).toContain('top=0.80in');
    expect(src).toContain('\\definecolor{vfaccent}{HTML}{991B1B}');
    expect(src).toContain('\\definecolor{vftext}{HTML}{0F172A}');
    expect(src).toContain('\\setlength{\\vfsecgap}{14.0pt}');

    // Verify section order puts Publications before Work
    const pubPos = src.indexOf('Publications');
    const workPos = src.indexOf('Experience');
    expect(pubPos).toBeGreaterThan(-1);
    expect(workPos).toBeGreaterThan(-1);
    expect(pubPos).toBeLessThan(workPos);
  });
});

describe('LaTeX Compiler Security Gate, Fallback PDF & PDF.js Extraction', () => {
  it('blocks \\write18, \\input, \\catcode, \\csname, \\directlua, and ^^xx exploits in custom templates', async () => {
    const exploits = [
      '\\documentclass{article}\\begin{document}\\immediate\\write18{rm -rf /}\\end{document}',
      '\\documentclass{article}\\begin{document}\\input{/etc/passwd}\\end{document}',
      '\\documentclass{article}\\begin{document}\\catcode`\\@=11\\end{document}',
      '\\documentclass{article}\\begin{document}\\csname write\\endcsname18{id}\\end{document}',
      '\\documentclass{article}\\begin{document}\\directlua{os.execute("whoami")}\\end{document}',
      '\\documentclass{article}\\begin{document}^^77rite18{id}\\end{document}',
    ];

    for (const exploit of exploits) {
      const res = await compileLatex(
        'latex-classic-single',
        SAMPLE_MAIN_PROFILE,
        DEFAULT_DESIGN_TOKENS,
        'en',
        exploit
      );
      expect(res.ok).toBe(false);
      expect(res.error).toMatch(/sanitizer blocked/i);
      expect(res.pdfBytes).toBeUndefined();
    }
  });

  it('compiles safe custom templates and built-in templates cleanly with valid fallback PDF & SVG pages', async () => {
    const customSafe = [
      '\\documentclass{article}',
      '\\begin{document}',
      '\\section*{{{basics.name}}}',
      '{{basics.label}}',
      '{{sections.work}}',
      '\\end{document}',
    ].join('\n');

    const res = await compileLatex(
      'latex-classic-single',
      createLatinOnlyProfile(),
      DEFAULT_DESIGN_TOKENS,
      'en',
      customSafe,
      { forceFallback: true }
    );

    expect(res.ok).toBe(true);
    expect(res.engine).toBe('latex');
    expect(res.subEngine).toBe('svg-fallback');
    expect(res.sourceCode).toContain('Ada Lovelace');
    expect(res.svgPages?.length).toBeGreaterThanOrEqual(1);
    expect(res.svgPages?.[0]).toContain('<svg');
    expect(res.pdfBytes).toBeInstanceOf(Uint8Array);

    // Validate PDF header %PDF-1.4 and trailer %%EOF
    const pdfHeader = new TextDecoder().decode(res.pdfBytes!.slice(0, 8));
    expect(pdfHeader).toBe('%PDF-1.4');
    const pdfTail = new TextDecoder().decode(res.pdfBytes!.slice(-12));
    expect(pdfTail).toContain('%%EOF');

    // Verify PDF.js parses the generated fallback PDF bytes and extracts text!
    const pageCount = await getPdfPageCount(res.pdfBytes!);
    expect(pageCount).toBeGreaterThanOrEqual(1);

    const extracted = await extractTextFromPdf(res.pdfBytes!);
    expect(extracted).toContain('Ada Lovelace');
    expect(extracted).toContain('Babbage Engine Works');
  });

  it('generates multi-page fallback SVG and PDF for long academic CVs and supports cache management', async () => {
    const res = await compileLatex(
      'latex-academic-cv',
      SAMPLE_MAIN_PROFILE,
      DEFAULT_DESIGN_TOKENS,
      'en',
      undefined,
      { forceFallback: true }
    );

    expect(res.ok).toBe(true);
    expect(res.subEngine).toBe('svg-fallback');
    expect(res.svgPages!.length).toBeGreaterThanOrEqual(1);
    expect(res.pdfBytes!.byteLength).toBeGreaterThan(500);
    expect(res.warnings.length).toBeGreaterThan(0);

    const extracted = await extractTextFromPdf(res.pdfBytes!);
    expect(extracted).toContain('Dr. Linnea Chen');
    expect(extracted).toContain('Helix Compute Labs');

    await clearLatexCompilerCache();
    const stats = await getLatexCacheStats();
    expect(stats.memoryEntries).toBe(0);
    expect(stats.memoryBytes).toBe(0);
  });

  it('automatically falls back to svg-fallback + valid PDF when WASM/Worker runtime is unavailable and extracts text from Blob', async () => {
    const res = await compileLatex(
      'latex-split-header',
      SAMPLE_CJK_PROFILE,
      DEFAULT_DESIGN_TOKENS,
      'zh-Hant'
    );

    expect(res.ok).toBe(true);
    expect(res.subEngine).toBe('svg-fallback');
    expect(res.warnings.some((w) => /xetex-wasm/i.test(w))).toBe(true);
    expect(res.pdfBytes).toBeInstanceOf(Uint8Array);

    const pdfBlob = new Blob([new Uint8Array(res.pdfBytes!)], { type: 'application/pdf' });
    const textFromBlob = await extractTextFromPdf(pdfBlob);
    expect(textFromBlob).toContain('Linnea Chen');
  });
});
