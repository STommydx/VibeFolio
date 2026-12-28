import { getSectionHeading, profileNeedsCjk } from '../../lib/locales';
import { escapeLatex, escapeLatexUrl } from '../../lib/texSanitizer';
import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_SECTION_ORDER,
  type AdvisingItem,
  type AwardItem,
  type CareerProfile,
  type CertificateItem,
  type DesignTokens,
  type EducationItem,
  type GrantItem,
  type InterestItem,
  type LanguageItem,
  type LocaleCode,
  type PatentItem,
  type ProjectItem,
  type PublicationItem,
  type ReferenceItem,
  type SectionKey,
  type ServiceItem,
  type SkillGroup,
  type TalkItem,
  type TeachingItem,
  type TemplateArchetype,
  type TemplateDefinition,
  type VolunteerItem,
  type WorkItem,
} from '../../types/career';

export const LATEX_TEMPLATES: TemplateDefinition[] = [
  {
    id: 'latex-classic-single',
    name: 'Classic Single-Column (LaTeX)',
    engine: 'latex',
    archetype: 'classic-single',
    description:
      'Traditional centered header with full-width horizontal rules and timeless single-column editorial hierarchy.',
    tags: ['classic', 'single-column', 'traditional', 'serif'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'georgia',
      headingFont: 'newsreader',
      accentColor: '#1e3a5f',
      textColor: '#1c1917',
      marginPreset: 'balanced',
    },
  },
  {
    id: 'latex-modern-sidebar',
    name: 'Modern Two-Column Sidebar (LaTeX)',
    engine: 'latex',
    archetype: 'modern-sidebar',
    description:
      'Two-column minipage layout pairing a 30% tinted left sidebar (contact, skills, languages, honors) with a 70% main experience column.',
    tags: ['modern', 'two-column', 'sidebar', 'minipage'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#0f766e',
      textColor: '#1f2937',
      marginPreset: 'compact',
    },
  },
  {
    id: 'latex-academic-cv',
    name: 'Academic Research CV (LaTeX)',
    engine: 'latex',
    archetype: 'academic-cv',
    description:
      'Multi-page scholarly CV with running headers, categorized numbered publications, grants, teaching, advising, talks, patents, and service.',
    tags: ['academic', 'cv', 'publications', 'multi-page', 'research'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'source-serif',
      headingFont: 'newsreader',
      accentColor: '#7c2d12',
      textColor: '#1c1917',
      marginPreset: 'balanced',
      sectionOrder: [
        'basics',
        'education',
        'publications',
        'grants',
        'teaching',
        'advising',
        'talks',
        'service',
        'work',
        'patents',
        'awards',
        'skills',
        'projects',
        'certificates',
        'volunteer',
        'languages',
        'interests',
        'references',
      ],
    },
  },
  {
    id: 'latex-swiss-grid',
    name: 'Swiss Editorial Grid (LaTeX)',
    engine: 'latex',
    archetype: 'swiss-grid',
    description:
      'Asymmetric Swiss typographic grid with bold left-margin section and date labels separated by crisp hairline dividers.',
    tags: ['swiss', 'editorial', 'grid', 'asymmetric'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#b91c1c',
      textColor: '#111827',
      marginPreset: 'balanced',
    },
  },
  {
    id: 'latex-executive-serif',
    name: 'Executive Serif (LaTeX)',
    engine: 'latex',
    archetype: 'executive-serif',
    description:
      'Board-ready leadership resume featuring a bordered executive summary callout box, key career metrics strip, and generous whitespace.',
    tags: ['executive', 'leadership', 'serif', 'callout'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'source-serif',
      headingFont: 'georgia',
      accentColor: '#1e293b',
      textColor: '#1c1917',
      marginPreset: 'airy',
    },
  },
  {
    id: 'latex-tech-ats',
    name: 'Tech / ATS Minimalist (LaTeX)',
    engine: 'latex',
    archetype: 'tech-ats',
    description:
      'Parser-friendly single-column engineering resume with zero layout tables, inline skill matrices, and prominent project links.',
    tags: ['ats', 'engineering', 'minimalist', 'single-column'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'jetbrains',
      accentColor: '#1d4ed8',
      textColor: '#111827',
      marginPreset: 'compact',
    },
  },
  {
    id: 'latex-compact-dense',
    name: 'Compact Dense One-Pager (LaTeX)',
    engine: 'latex',
    archetype: 'compact-dense',
    description:
      'High-information-density two-zone minipage layout engineered to pack quant, systems, and early-career credentials cleanly onto one page.',
    tags: ['compact', 'dense', 'one-page', 'two-zone'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#334155',
      textColor: '#0f172a',
      marginPreset: 'compact',
      fontSizePt: 9,
      lineHeight: 1.2,
      sectionSpacingPt: 6,
    },
  },
  {
    id: 'latex-split-header',
    name: 'Asymmetric Split Header (LaTeX)',
    engine: 'latex',
    archetype: 'split-header',
    description:
      'Full-width accent-tinted top banner splitting candidate identity on the left and contact metadata on the right over a structured body.',
    tags: ['split-header', 'banner', 'modern', 'bold'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#1e3a8a',
      textColor: '#1f2937',
      marginPreset: 'balanced',
    },
  },
  {
    id: 'latex-timeline-narrative',
    name: 'Timeline Career Narrative (LaTeX)',
    engine: 'latex',
    archetype: 'timeline-narrative',
    description:
      'Vertical chronological spine with accent milestone markers connecting roles, education, projects, grants, and talks.',
    tags: ['timeline', 'chronological', 'narrative', 'visual'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'newsreader',
      accentColor: '#4338ca',
      textColor: '#1e293b',
      marginPreset: 'balanced',
    },
  },
  {
    id: 'latex-cjk-bilingual',
    name: 'CJK-First Bilingual (LaTeX / XeTeX)',
    engine: 'latex',
    archetype: 'cjk-bilingual',
    description:
      'Multilingual CJK & English typography with automatic xeCJK font selection, CJK-tuned line height, dual-language header, and bilingual section labels.',
    tags: ['cjk', 'bilingual', 'xetex', 'multilingual', 'apac'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'noto-cjk',
      headingFont: 'noto-cjk',
      accentColor: '#0f766e',
      textColor: '#1c1917',
      pageSize: 'a4',
      marginPreset: 'balanced',
      lineHeight: 1.48,
    },
  },
];

// ---------------------------------------------------------------------------
// Escaping & Token Normalization Helpers
// ---------------------------------------------------------------------------

/** Strip Trojan Source bidi control chars and nulls before LaTeX escaping. */
function stripUnsafeControls(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw).replace(/[\u0000\u202A-\u202E\u2066-\u2069]/g, '');
}

/** Escape plain text safely for LaTeX body/headings. */
function tex(raw: string | undefined | null): string {
  return escapeLatex(stripUnsafeControls(raw));
}

/** Insert break opportunities into long unbreakable URLs/tokens for clean line wrapping. */
function texWrappableUrlLabel(raw: string): string {
  const cleaned = stripUnsafeControls(raw).trim();
  const display = cleaned.replace(/^https?:\/\//i, '').replace(/\/$/, '');
  const escaped = escapeLatex(display);
  // Allow line breaks after /, -, _, ?, &, =, . so 200+ char URLs never overflow margins
  return escaped.replace(/([/?&=_-]|\\_|\\&)/g, '$1\\allowbreak ');
}

/** Format a clickable \href if valid http(s)/mailto URL, else safe escaped text. */
function texLink(url: string | undefined | null, label?: string): string {
  const cleaned = stripUnsafeControls(url).trim();
  if (!cleaned) return label ? tex(label) : '';
  const escapedUrl = escapeLatexUrl(cleaned);
  const labelTex = label ? tex(label) : texWrappableUrlLabel(cleaned);
  if (/^(?:https?:\/\/|mailto:)/i.test(cleaned)) {
    return `\\href{${escapedUrl}}{${labelTex}}`;
  }
  return labelTex;
}

/** Validate and strip leading # from a hex color, returning uppercase 6-char hex. */
function normalizeHexColor(hex: string | undefined, fallback: string): string {
  const m = String(hex ?? '').trim().match(/^#?([0-9a-fA-F]{6})$/);
  return (m?.[1] ?? fallback).toUpperCase();
}

/** Compute a soft light tint (92% white mix) for a hex color for LaTeX \definecolor. */
function computeSoftTintHex(hex6: string): string {
  const r = parseInt(hex6.slice(0, 2), 16);
  const g = parseInt(hex6.slice(2, 4), 16);
  const b = parseInt(hex6.slice(4, 6), 16);
  const mix = (c: number) =>
    Math.min(255, Math.round(c * 0.08 + 255 * 0.92))
      .toString(16)
      .padStart(2, '0');
  return `${mix(r)}${mix(g)}${mix(b)}`.toUpperCase();
}

function clamp(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function resolveTokens(tokens?: Partial<DesignTokens>): DesignTokens {
  return {
    ...DEFAULT_DESIGN_TOKENS,
    ...tokens,
    sectionOrder:
      tokens?.sectionOrder && tokens.sectionOrder.length > 0
        ? tokens.sectionOrder
        : [...DEFAULT_SECTION_ORDER],
  };
}

function resolveCjkFontName(profile: CareerProfile, locale: LocaleCode): string {
  if (locale === 'zh-Hans') return 'Noto Sans CJK SC';
  if (locale === 'zh-Hant') return 'Noto Sans CJK TC';
  if (locale === 'ja') return 'Noto Sans CJK JP';
  if (locale === 'ko') return 'Noto Sans CJK KR';
  // Infer from profile text when locale is 'en' but profile contains CJK
  const serialized = JSON.stringify(profile);
  if (/[\uAC00-\uD7AF]/.test(serialized)) return 'Noto Sans CJK KR';
  if (/[\u3040-\u30FF]/.test(serialized)) return 'Noto Sans CJK JP';
  return 'Noto Sans CJK SC';
}

function formatDateRange(start?: string, end?: string): string {
  const s = tex(start);
  const e = tex(end);
  if (s && e) return `${s} -- ${e}`;
  if (s) return s;
  if (e) return e;
  return '';
}

function formatLocation(profile: CareerProfile): string {
  const loc = profile.basics.location;
  if (!loc) return '';
  return [loc.address, loc.city, loc.region, loc.postalCode, loc.countryCode]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ');
}

function buildContactItems(profile: CareerProfile, showIcons: boolean): string[] {
  const items: string[] = [];
  const loc = formatLocation(profile);
  if (loc) items.push(`${showIcons ? '$\\diamond$\\,' : ''}${tex(loc)}`);
  if (profile.basics.email) {
    const mail = texLink(`mailto:${profile.basics.email}`, profile.basics.email);
    items.push(`${showIcons ? '$\\triangleright$\\,' : ''}${mail}`);
  }
  if (profile.basics.phone) {
    items.push(`${showIcons ? '$\\cdot$\\,' : ''}${tex(profile.basics.phone)}`);
  }
  if (profile.basics.url) {
    items.push(`${showIcons ? '$\\circ$\\,' : ''}${texLink(profile.basics.url)}`);
  }
  for (const p of profile.basics.profiles ?? []) {
    if (p.url) {
      const label = p.username ? `${p.network}: ${p.username}` : p.network;
      items.push(texLink(p.url, label));
    } else if (p.username) {
      items.push(tex(`${p.network}: ${p.username}`));
    }
  }
  return items;
}

function hasSectionContent(profile: CareerProfile, section: SectionKey): boolean {
  switch (section) {
    case 'basics':
      return Boolean(profile.basics.summary?.trim());
    case 'work':
      return (profile.work?.length ?? 0) > 0;
    case 'education':
      return (profile.education?.length ?? 0) > 0;
    case 'skills':
      return (profile.skills?.length ?? 0) > 0;
    case 'projects':
      return (profile.projects?.length ?? 0) > 0;
    case 'publications':
      return (profile.publications?.length ?? 0) > 0;
    case 'grants':
      return (profile.grants?.length ?? 0) > 0;
    case 'teaching':
      return (profile.teaching?.length ?? 0) > 0;
    case 'talks':
      return (profile.talks?.length ?? 0) > 0;
    case 'patents':
      return (profile.patents?.length ?? 0) > 0;
    case 'service':
      return (profile.service?.length ?? 0) > 0;
    case 'advising':
      return (profile.advising?.length ?? 0) > 0;
    case 'awards':
      return (profile.awards?.length ?? 0) > 0;
    case 'certificates':
      return (profile.certificates?.length ?? 0) > 0;
    case 'volunteer':
      return (profile.volunteer?.length ?? 0) > 0;
    case 'languages':
      return (profile.languages?.length ?? 0) > 0;
    case 'interests':
      return (profile.interests?.length ?? 0) > 0;
    case 'references':
      return (profile.references?.length ?? 0) > 0;
    default:
      return false;
  }
}

function resolveTemplateArchetype(templateId: string): TemplateArchetype {
  const found = LATEX_TEMPLATES.find((t) => t.id === templateId);
  return found?.archetype ?? 'classic-single';
}

// ---------------------------------------------------------------------------
// Shared Self-Contained Preamble Builder
// ---------------------------------------------------------------------------

interface PreambleOptions {
  archetype: TemplateArchetype;
  profile: CareerProfile;
  tokens: DesignTokens;
  locale: LocaleCode;
  useFancyHdr?: boolean;
  extraMarginAdjust?: { top?: string; bottom?: string; left?: string; right?: string };
}

function buildPreamble(opts: PreambleOptions): string {
  const { archetype, profile, tokens, locale, useFancyHdr, extraMarginAdjust } = opts;
  const needsCjk = profileNeedsCjk(profile, locale);
  const paperOpt = tokens.pageSize === 'a4' ? 'a4paper' : 'letterpaper';
  const fontSizePt = clamp(tokens.fontSizePt, 8.5, 12);
  const baseClassPt = fontSizePt >= 11.5 ? '12pt' : fontSizePt >= 10.5 ? '11pt' : '10pt';
  const effectiveLineHeight =
    archetype === 'cjk-bilingual'
      ? Math.max(1.42, clamp(tokens.lineHeight, 1.15, 1.65))
      : clamp(tokens.lineHeight, 1.15, 1.65);
  const leadingPt = (fontSizePt * effectiveLineHeight).toFixed(2);
  const secGapPt = clamp(tokens.sectionSpacingPt, 6, 18).toFixed(1);

  const accentHex = normalizeHexColor(tokens.accentColor, '1E3A5F');
  const textHex = normalizeHexColor(tokens.textColor, '1C1917');
  const tintHex = computeSoftTintHex(accentHex);

  const margins =
    tokens.marginPreset === 'compact'
      ? { top: '0.45in', bottom: '0.45in', left: '0.48in', right: '0.48in' }
      : tokens.marginPreset === 'airy'
        ? { top: '0.80in', bottom: '0.80in', left: '0.82in', right: '0.82in' }
        : { top: '0.62in', bottom: '0.62in', left: '0.65in', right: '0.65in' };

  const mTop = extraMarginAdjust?.top ?? margins.top;
  const mBottom = extraMarginAdjust?.bottom ?? margins.bottom;
  const mLeft = extraMarginAdjust?.left ?? margins.left;
  const mRight = extraMarginAdjust?.right ?? margins.right;

  const lines: string[] = [
    `% VibeFolio LaTeX Template (${archetype}) | Engine: ${needsCjk ? 'XeLaTeX + xeCJK' : 'pdfLaTeX'}`,
    `\\documentclass[${baseClassPt},${paperOpt}]{article}`,
    `\\usepackage[${paperOpt},top=${mTop},bottom=${mBottom},left=${mLeft},right=${mRight}]{geometry}`,
  ];

  if (needsCjk) {
    const cjkFont = resolveCjkFontName(profile, locale);
    lines.push('\\usepackage{fontspec}');
    lines.push('\\usepackage{xeCJK}');
    lines.push(`\\setCJKmainfont{${cjkFont}}`);
    lines.push(`\\setCJKsansfont{${cjkFont}}`);
    lines.push('\\XeTeXlinebreaklocale "zh"');
    lines.push('\\XeTeXlinebreakskip = 0pt plus 1pt');
  } else {
    lines.push('\\usepackage[utf8]{inputenc}');
    lines.push('\\usepackage[T1]{fontenc}');
    lines.push('\\usepackage{lmodern}');
  }

  // Font family switching (self-contained core LaTeX families)
  if (tokens.fontFamily === 'inter' || tokens.fontFamily === 'noto-cjk') {
    lines.push('\\renewcommand{\\familydefault}{\\sfdefault}');
  } else if (tokens.fontFamily === 'jetbrains') {
    lines.push('\\renewcommand{\\familydefault}{\\ttdefault}');
  } else {
    lines.push('\\renewcommand{\\familydefault}{\\rmdefault}');
  }

  lines.push(
    '\\usepackage[dvipsnames,svgnames,table]{xcolor}',
    '\\usepackage{enumitem}',
    '\\usepackage{array}',
    '\\usepackage{tabularx}',
    '\\usepackage[hidelinks,breaklinks=true]{hyperref}',
    '\\urlstyle{same}',
    useFancyHdr ? '\\usepackage{fancyhdr}' : '',
    `\\definecolor{vfaccent}{HTML}{${accentHex}}`,
    `\\definecolor{vftext}{HTML}{${textHex}}`,
    '\\definecolor{vfmuted}{HTML}{57534E}',
    '\\definecolor{vfhairline}{HTML}{D6D3D1}',
    `\\definecolor{vftint}{HTML}{${tintHex}}`,
    `\\newlength{\\vfsecgap}`,
    `\\setlength{\\vfsecgap}{${secGapPt}pt}`,
    '\\setlength{\\parindent}{0pt}',
    '\\setlength{\\parskip}{2.5pt}',
    '\\emergencystretch=3em',
    '\\sloppy',
    `\\linespread{${(effectiveLineHeight / 1.2).toFixed(3)}}`,
    '\\setlist[itemize]{leftmargin=1.15em,itemsep=1.5pt,parsep=0pt,topsep=2pt}',
    '\\setlist[enumerate]{leftmargin=1.6em,itemsep=2.5pt,parsep=0pt,topsep=2pt}',
    `\\newcommand{\\vfbodyfont}{\\fontsize{${fontSizePt.toFixed(1)}pt}{${leadingPt}pt}\\selectfont\\color{vftext}}`,
    tokens.headingFont === 'jetbrains'
      ? '\\newcommand{\\vfheadfont}{\\ttfamily\\bfseries}'
      : tokens.headingFont === 'georgia' || tokens.headingFont === 'newsreader'
        ? '\\newcommand{\\vfheadfont}{\\rmfamily\\bfseries}'
        : '\\newcommand{\\vfheadfont}{\\sffamily\\bfseries}'
  );

  if (useFancyHdr) {
    const safeName = tex(profile.basics.name);
    lines.push(
      '\\pagestyle{fancy}',
      '\\fancyhf{}',
      `\\lhead{\\footnotesize\\color{vfmuted}${safeName}}`,
      '\\rhead{\\footnotesize\\color{vfmuted}Curriculum Vitae}',
      '\\cfoot{\\footnotesize\\color{vfmuted}\\thepage}',
      '\\renewcommand{\\headrulewidth}{0.4pt}',
      '\\renewcommand{\\headrule}{\\hbox to\\headwidth{\\color{vfhairline}\\leaders\\hrule height \\headrulewidth\\hfill}}',
      '\\renewcommand{\\footrulewidth}{0pt}'
    );
  } else {
    lines.push('\\pagestyle{empty}');
  }

  return lines.filter(Boolean).join('\n');
}

// ---------------------------------------------------------------------------
// Generic Section Content Renderers (Reusable Across Archetypes)
// ---------------------------------------------------------------------------

interface SectionRenderOptions {
  compact?: boolean;
  numberedPublications?: boolean;
  categorizePublications?: boolean;
  atsPlain?: boolean;
  timelineMode?: boolean;
  ownerName?: string;
}

function renderHighlights(highlights: string[] | undefined, compact = false): string {
  const list = (highlights ?? []).filter((h) => h && h.trim());
  if (list.length === 0) return '';
  const opt = compact ? '[leftmargin=1em,itemsep=1pt,topsep=1pt]' : '';
  const items = list.map((h) => `  \\item ${tex(h)}`).join('\n');
  return `\\begin{itemize}${opt}\n${items}\n\\end{itemize}`;
}

function renderWorkItems(items: WorkItem[], opts: SectionRenderOptions = {}): string {
  return items
    .map((w) => {
      const dates = formatDateRange(w.startDate, w.endDate);
      const companyTex = w.url ? texLink(w.url, w.company) : tex(w.company);
      const locTex = w.location ? ` $\\cdot$ {\\color{vfmuted}${tex(w.location)}}` : '';
      const compTex = w.compensation ? ` {\\footnotesize\\color{vfmuted}[${tex(w.compensation)}]}` : '';
      const summaryLine = w.summary ? `\n{\\color{vfmuted}\\textit{${tex(w.summary)}}}\\par` : '';
      const bullets = renderHighlights(w.highlights, opts.compact);
      if (opts.timelineMode) {
        return renderTimelineEntry(
          dates,
          `\\textbf{${tex(w.position)}} --- ${companyTex}${locTex}${compTex}`,
          `${summaryLine}${bullets ? '\n' + bullets : ''}`
        );
      }
      if (opts.atsPlain) {
        return [
          `\\textbf{${tex(w.position)}} | ${companyTex}${w.location ? ` | ${tex(w.location)}` : ''}${dates ? ` \\hfill ${dates}` : ''}${compTex}\\par`,
          w.summary ? `${tex(w.summary)}\\par` : '',
          bullets,
        ]
          .filter(Boolean)
          .join('\n');
      }
      return [
        `\\textbf{${tex(w.position)}} \\hfill {\\small\\color{vfmuted}${dates}}\\par`,
        `{\\color{vfaccent}${companyTex}}${locTex}${compTex}\\par`,
        summaryLine ? summaryLine.trim() : '',
        bullets,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join(opts.compact ? '\n\\vspace{3pt}\n' : '\n\\vspace{5pt}\n');
}

function renderEducationItems(items: EducationItem[], opts: SectionRenderOptions = {}): string {
  return items
    .map((ed) => {
      const dates = formatDateRange(ed.startDate, ed.endDate);
      const degree = [ed.studyType, ed.area].filter(Boolean).join(', ');
      const meta: string[] = [];
      if (ed.location) meta.push(tex(ed.location));
      if (ed.score) meta.push(`GPA: ${tex(ed.score)}`);
      const details: string[] = [];
      if (ed.thesis) details.push(`\\textit{Thesis:} ${tex(ed.thesis)}`);
      if (ed.advisor) details.push(`\\textit{Advisor:} ${tex(ed.advisor)}`);
      if (ed.honors && ed.honors.length > 0) {
        details.push(`\\textit{Honors:} ${ed.honors.map(tex).join('; ')}`);
      }
      if (ed.courses && ed.courses.length > 0) {
        details.push(`\\textit{Coursework:} ${ed.courses.map(tex).join(', ')}`);
      }
      const detailBlock = details.length > 0 ? `\n{\\small ${details.join(' \\\\ ')}}` : '';
      if (opts.timelineMode) {
        return renderTimelineEntry(
          dates,
          `\\textbf{${tex(ed.institution)}} --- ${tex(degree)}${meta.length ? ` {\\small\\color{vfmuted}(${meta.join(' $\\cdot$ ')})}` : ''}`,
          detailBlock
        );
      }
      return [
        `\\textbf{${tex(ed.institution)}} \\hfill {\\small\\color{vfmuted}${dates}}\\par`,
        `${tex(degree)}${meta.length ? ` \\hfill {\\small\\color{vfmuted}${meta.join(' $\\cdot$ ')}}` : ''}\\par`,
        detailBlock ? detailBlock.trim() : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join(opts.compact ? '\n\\vspace{2.5pt}\n' : '\n\\vspace{4.5pt}\n');
}

function renderSkillsItems(items: SkillGroup[], opts: SectionRenderOptions = {}): string {
  return items
    .map((s) => {
      const level = s.level ? ` {\\footnotesize\\color{vfmuted}(${tex(s.level)})}` : '';
      const kws = (s.keywords ?? []).map(tex).join(', ');
      if (opts.compact) {
        return `\\textbf{${tex(s.name)}:} ${kws}\\par`;
      }
      return `\\textbf{${tex(s.name)}}${level}: ${kws}\\par`;
    })
    .join('\n');
}

function renderProjectItems(items: ProjectItem[], opts: SectionRenderOptions = {}): string {
  return items
    .map((p) => {
      const dates = formatDateRange(p.startDate, p.endDate);
      const title = p.url ? texLink(p.url, p.name) : tex(p.name);
      const stack =
        p.keywords && p.keywords.length > 0
          ? ` {\\footnotesize\\color{vfmuted}[${p.keywords.map(tex).join(', ')}]}`
          : '';
      const bullets = renderHighlights(p.highlights, opts.compact);
      if (opts.timelineMode) {
        return renderTimelineEntry(
          dates || 'Project',
          `\\textbf{${title}}${stack}`,
          `${p.description ? `${tex(p.description)}\\par` : ''}${bullets ? '\n' + bullets : ''}`
        );
      }
      return [
        `\\textbf{${title}}${stack}${dates ? ` \\hfill {\\small\\color{vfmuted}${dates}}` : ''}\\par`,
        p.description ? `${tex(p.description)}\\par` : '',
        bullets,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join(opts.compact ? '\n\\vspace{2.5pt}\n' : '\n\\vspace{4.5pt}\n');
}

function formatSinglePublication(pub: PublicationItem, ownerName?: string): string {
  const cleanOwner = ownerName?.replace(/^Dr\.\s*/i, '').trim().toLowerCase();
  const authorsTex = (pub.authors ?? [])
    .map((a, idx) => {
      const escaped = tex(a);
      const star = pub.equalContribution && idx < 2 ? '$^*$' : '';
      const isSelf = cleanOwner && a.trim().toLowerCase() === cleanOwner;
      return isSelf ? `\\textbf{${escaped}}${star}` : `${escaped}${star}`;
    })
    .join(', ');
  const titleTex = pub.url ? texLink(pub.url, pub.title) : `\\textbf{${tex(pub.title)}}`;
  const doiTex = pub.doi
    ? ` DOI: ${texLink(`https://doi.org/${pub.doi}`, pub.doi)}`
    : '';
  const summaryTex = pub.summary ? ` \\\\ {\\small\\color{vfmuted}${tex(pub.summary)}}` : '';
  return `${authorsTex}. \`\`${titleTex}.'' \\textit{${tex(pub.venue)}}, ${tex(pub.date)}.${doiTex}${summaryTex}`;
}

function renderPublicationItems(items: PublicationItem[], opts: SectionRenderOptions = {}): string {
  if (opts.categorizePublications) {
    const typeOrder: Array<{ key: PublicationItem['type']; label: string }> = [
      { key: 'journal', label: 'Journal Articles' },
      { key: 'conference', label: 'Refereed Conference Papers' },
      { key: 'workshop', label: 'Workshop Papers' },
      { key: 'book', label: 'Books & Chapters' },
      { key: 'preprint', label: 'Preprints & Manuscripts' },
    ];
    const blocks: string[] = [];
    for (const grp of typeOrder) {
      const subset = items.filter((p) => p.type === grp.key);
      if (subset.length === 0) continue;
      const body = subset
        .map((p) => `  \\item ${formatSinglePublication(p, opts.ownerName)}`)
        .join('\n');
      blocks.push(
        `{\\small\\textbf{\\color{vfaccent}${tex(grp.label)}}}\\par\n\\begin{enumerate}[label={[\\arabic*]},leftmargin=2em,itemsep=2.5pt,topsep=2pt]\n${body}\n\\end{enumerate}`
      );
    }
    return blocks.join('\n\\vspace{3pt}\n');
  }

  if (opts.numberedPublications) {
    const body = items
      .map((p) => `  \\item ${formatSinglePublication(p, opts.ownerName)}`)
      .join('\n');
    return `\\begin{enumerate}[label={[\\arabic*]},leftmargin=2em,itemsep=2pt,topsep=2pt]\n${body}\n\\end{enumerate}`;
  }

  return items
    .map((p) => `${formatSinglePublication(p, opts.ownerName)}\\par`)
    .join('\n\\vspace{2pt}\n');
}

function renderGrantItems(items: GrantItem[], opts: SectionRenderOptions = {}): string {
  return items
    .map((g) => {
      const dates = formatDateRange(g.startDate, g.endDate);
      const num = g.grantNumber ? ` (${tex(g.grantNumber)})` : '';
      const amt = g.amount ? ` $\\cdot$ \\textbf{${tex(g.amount)}}` : '';
      const detail = `${tex(g.funder)}${num} --- Role: ${tex(g.role)}${amt}`;
      if (opts.timelineMode) {
        return renderTimelineEntry(
          dates,
          `\\textbf{${tex(g.title)}}`,
          `${detail}${g.summary ? `\\\\ {\\small\\color{vfmuted}${tex(g.summary)}}` : ''}`
        );
      }
      return [
        `\\textbf{${tex(g.title)}} \\hfill {\\small\\color{vfmuted}${dates}}\\par`,
        `${detail}\\par`,
        g.summary ? `{\\small\\color{vfmuted}${tex(g.summary)}}\\par` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\\vspace{3pt}\n');
}

function renderTeachingItems(items: TeachingItem[]): string {
  return items
    .map((t) => {
      const title = t.url ? texLink(t.url, t.course) : tex(t.course);
      return [
        `\\textbf{${title}} --- ${tex(t.role)} \\hfill {\\small\\color{vfmuted}${tex(t.term)}}\\par`,
        `{\\color{vfmuted}${tex(t.institution)}}${t.summary ? ` --- ${tex(t.summary)}` : ''}\\par`,
      ].join('\n');
    })
    .join('\n\\vspace{2.5pt}\n');
}

function renderTalkItems(items: TalkItem[], opts: SectionRenderOptions = {}): string {
  return items
    .map((t) => {
      const title = t.url ? texLink(t.url, t.title) : tex(t.title);
      const tag = `{\\footnotesize\\color{vfaccent}[${tex(t.type.toUpperCase())}]}`;
      const loc = t.location ? `, ${tex(t.location)}` : '';
      if (opts.timelineMode) {
        return renderTimelineEntry(
          tex(t.date),
          `${tag} \\textbf{${title}}`,
          `${tex(t.event)}${loc}`
        );
      }
      return `${tag} \\textbf{${title}} \\hfill {\\small\\color{vfmuted}${tex(t.date)}}\\par\n{\\color{vfmuted}${tex(t.event)}${loc}}\\par`;
    })
    .join('\n\\vspace{2.5pt}\n');
}

function renderPatentItems(items: PatentItem[]): string {
  return items
    .map((p) => {
      const title = p.url ? texLink(p.url, p.title) : tex(p.title);
      const date = p.issueDate || p.filingDate || '';
      const inv = (p.inventors ?? []).map(tex).join(', ');
      return `\\textbf{${title}} ({\\small ${tex(p.patentNumber)}, ${tex(p.status)}}) \\hfill {\\small\\color{vfmuted}${tex(date)}}\\par\n{\\small\\color{vfmuted}Inventors: ${inv}}\\par`;
    })
    .join('\n\\vspace{2.5pt}\n');
}

function renderServiceItems(items: ServiceItem[]): string {
  return items
    .map((s) => {
      const dates = formatDateRange(s.startDate, s.endDate);
      const venue = s.venue ? ` (${tex(s.venue)})` : '';
      return `\\textbf{${tex(s.role)}}, ${tex(s.organization)}${venue} \\hfill {\\small\\color{vfmuted}${dates}}\\par`;
    })
    .join('\n');
}

function renderAdvisingItems(items: AdvisingItem[]): string {
  return items
    .map((a) => {
      const dates = formatDateRange(a.startDate, a.endDate);
      const extra: string[] = [];
      if (a.thesisTitle) extra.push(`\\textit{${tex(a.thesisTitle)}}`);
      if (a.currentPlacement) extra.push(`Now at ${tex(a.currentPlacement)}`);
      return `\\textbf{${tex(a.studentName)}} (${tex(a.level)}, ${tex(a.institution)}) \\hfill {\\small\\color{vfmuted}${dates}}\\par${extra.length ? `\n{\\small\\color{vfmuted}${extra.join(' $\\cdot$ ')}}\\par` : ''}`;
    })
    .join('\n\\vspace{2pt}\n');
}

function renderAwardItems(items: AwardItem[]): string {
  return items
    .map((a) => {
      return `\\textbf{${tex(a.title)}} --- {\\color{vfmuted}${tex(a.awarder)}} \\hfill {\\small\\color{vfmuted}${tex(a.date)}}\\par${a.summary ? `\n{\\small ${tex(a.summary)}}\\par` : ''}`;
    })
    .join('\n');
}

function renderCertificateItems(items: CertificateItem[]): string {
  return items
    .map((c) => {
      const name = c.url ? texLink(c.url, c.name) : tex(c.name);
      return `\\textbf{${name}} --- {\\color{vfmuted}${tex(c.issuer)}} \\hfill {\\small\\color{vfmuted}${tex(c.date)}}\\par`;
    })
    .join('\n');
}

function renderVolunteerItems(items: VolunteerItem[], opts: SectionRenderOptions = {}): string {
  return items
    .map((v) => {
      const dates = formatDateRange(v.startDate, v.endDate);
      const org = v.url ? texLink(v.url, v.organization) : tex(v.organization);
      const bullets = renderHighlights(v.highlights, opts.compact);
      return [
        `\\textbf{${tex(v.position)}} --- ${org} \\hfill {\\small\\color{vfmuted}${dates}}\\par`,
        v.summary ? `${tex(v.summary)}\\par` : '',
        bullets,
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\\vspace{3pt}\n');
}

function renderLanguageItems(items: LanguageItem[], compact = false): string {
  if (compact) {
    return items.map((l) => `\\textbf{${tex(l.language)}}: ${tex(l.fluency)}`).join(' \\\\ ') + '\\par';
  }
  return items.map((l) => `\\textbf{${tex(l.language)}} (${tex(l.fluency)})`).join(' $\\cdot$ ') + '\\par';
}

function renderInterestItems(items: InterestItem[]): string {
  return items
    .map((i) => {
      const kws = (i.keywords ?? []).length > 0 ? `: ${i.keywords.map(tex).join(', ')}` : '';
      return `\\textbf{${tex(i.name)}}${kws}\\par`;
    })
    .join('\n');
}

function renderReferenceItems(items: ReferenceItem[]): string {
  return items
    .map((r) => {
      const aff = r.affiliation ? `, ${tex(r.affiliation)}` : '';
      const email = r.email ? ` --- ${texLink(`mailto:${r.email}`, r.email)}` : '';
      return `\\textbf{${tex(r.name)}}${aff}${email}\\par\n{\\small\\color{vfmuted}${tex(r.reference)}}\\par`;
    })
    .join('\n\\vspace{2pt}\n');
}

function renderSectionBody(
  section: SectionKey,
  profile: CareerProfile,
  opts: SectionRenderOptions = {}
): string {
  switch (section) {
    case 'basics':
      return profile.basics.summary ? `${tex(profile.basics.summary)}\\par` : '';
    case 'work':
      return renderWorkItems(profile.work ?? [], opts);
    case 'education':
      return renderEducationItems(profile.education ?? [], opts);
    case 'skills':
      return renderSkillsItems(profile.skills ?? [], opts);
    case 'projects':
      return renderProjectItems(profile.projects ?? [], opts);
    case 'publications':
      return renderPublicationItems(profile.publications ?? [], {
        ...opts,
        ownerName: profile.basics.name,
      });
    case 'grants':
      return renderGrantItems(profile.grants ?? [], opts);
    case 'teaching':
      return renderTeachingItems(profile.teaching ?? []);
    case 'talks':
      return renderTalkItems(profile.talks ?? [], opts);
    case 'patents':
      return renderPatentItems(profile.patents ?? []);
    case 'service':
      return renderServiceItems(profile.service ?? []);
    case 'advising':
      return renderAdvisingItems(profile.advising ?? []);
    case 'awards':
      return renderAwardItems(profile.awards ?? []);
    case 'certificates':
      return renderCertificateItems(profile.certificates ?? []);
    case 'volunteer':
      return renderVolunteerItems(profile.volunteer ?? [], opts);
    case 'languages':
      return renderLanguageItems(profile.languages ?? [], opts.compact);
    case 'interests':
      return renderInterestItems(profile.interests ?? []);
    case 'references':
      return renderReferenceItems(profile.references ?? []);
    default:
      return '';
  }
}

function renderTimelineEntry(dateLabel: string, heading: string, detail: string): string {
  return [
    '\\noindent',
    '\\begin{minipage}[t]{0.17\\linewidth}',
    `  \\raggedleft{\\footnotesize\\bfseries\\color{vfaccent}${dateLabel}}`,
    '\\end{minipage}%',
    '\\hspace{0.015\\linewidth}%',
    '{\\color{vfaccent}\\textbullet\\hspace{-3.4pt}\\rule[-14pt]{0.8pt}{14pt}}\\hspace{0.02\\linewidth}%',
    '\\begin{minipage}[t]{0.76\\linewidth}',
    `  \\setlength{\\parskip}{1.5pt}${heading}\\par`,
    detail ? `  ${detail.trim()}` : '',
    '\\end{minipage}\\par',
    '\\vspace{4pt}',
  ]
    .filter(Boolean)
    .join('\n');
}

function orderedActiveSections(
  profile: CareerProfile,
  tokens: DesignTokens,
  exclude: SectionKey[] = []
): SectionKey[] {
  const seen = new Set<SectionKey>(exclude);
  const result: SectionKey[] = [];
  for (const key of tokens.sectionOrder) {
    if (seen.has(key)) continue;
    seen.add(key);
    if (hasSectionContent(profile, key)) {
      result.push(key);
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// 10 Genuinely Distinct Archetype Builders
// ---------------------------------------------------------------------------

/** 1. Classic Single-Column: Centered header, full-width horizontal rules */
function buildClassicSingle(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'classic-single',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, tokens.showIcons);
  const nameLine = profile.basics.nativeName
    ? `${tex(profile.basics.name)} {\\large\\color{vfmuted}(${tex(profile.basics.nativeName)})}`
    : tex(profile.basics.name);

  const sections = orderedActiveSections(profile, tokens);
  const renderedSections = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile);
      return [
        '\\vspace{\\vfsecgap}',
        `{\\vfheadfont\\large\\color{vfaccent}\\MakeUppercase{${heading}}}\\par`,
        '\\vspace{-4pt}{\\color{vfaccent}\\rule{\\linewidth}{0.75pt}}\\par\\vspace{3pt}',
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\begin{center}',
    `  {\\vfheadfont\\LARGE\\color{vftext}${nameLine}}\\\\[3pt]`,
    profile.basics.label
      ? `  {\\normalsize\\color{vfaccent}${tex(profile.basics.label)}}\\\\[4pt]`
      : '',
    contacts.length > 0 ? `  {\\small\\color{vfmuted}${contacts.join(' \\enspace$\\cdot$\\enspace ')}}` : '',
    '\\end{center}',
    '\\vspace{-2pt}{\\color{vfhairline}\\rule{\\linewidth}{0.5pt}}\\par',
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 2. Modern Two-Column Sidebar: 30/70 minipage left tinted sidebar + right main column */
function buildModernSidebar(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'modern-sidebar',
    profile,
    tokens,
    locale,
  });
  const sidebarKeys: SectionKey[] = ['skills', 'languages', 'awards', 'certificates', 'interests'];
  const sidebarSections = orderedActiveSections(profile, tokens).filter((s) =>
    sidebarKeys.includes(s)
  );
  const mainSections = orderedActiveSections(profile, tokens).filter(
    (s) => !sidebarKeys.includes(s)
  );
  const contacts = buildContactItems(profile, tokens.showIcons);

  const sidebarContent = [
    `{\\vfheadfont\\Large\\color{vfaccent}${tex(profile.basics.name)}}\\par`,
    profile.basics.nativeName
      ? `{\\normalsize\\color{vfmuted}${tex(profile.basics.nativeName)}}\\par`
      : '',
    profile.basics.label
      ? `\\vspace{2pt}{\\small\\bfseries\\color{vftext}${tex(profile.basics.label)}}\\par`
      : '',
    '\\vspace{6pt}{\\color{vfaccent}\\rule{\\linewidth}{1pt}}\\par\\vspace{4pt}',
    '{\\vfheadfont\\small\\color{vfaccent}\\MakeUppercase{Contact}}\\par\\vspace{2pt}',
    ...contacts.map((c) => `{\\footnotesize ${c}}\\par`),
    ...sidebarSections.map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile, { compact: true });
      return [
        '\\vspace{8pt}',
        `{\\vfheadfont\\small\\color{vfaccent}\\MakeUppercase{${heading}}}\\par`,
        '\\vspace{-3pt}{\\color{vfhairline}\\rule{\\linewidth}{0.4pt}}\\par\\vspace{2pt}',
        `{\\small ${body}}`,
      ].join('\n');
    }),
  ]
    .filter(Boolean)
    .join('\n');

  const mainContent = mainSections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile);
      return [
        '\\vspace{\\vfsecgap}',
        `{\\vfheadfont\\large\\color{vfaccent}${heading}}\\par`,
        '\\vspace{-4pt}{\\color{vfaccent}\\rule{\\linewidth}{0.6pt}}\\par\\vspace{3pt}',
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\noindent',
    '\\fcolorbox{vftint}{vftint}{%',
    '\\begin{minipage}[t]{0.29\\textwidth}',
    '  \\raggedright',
    '  \\vspace{4pt}',
    sidebarContent,
    '  \\vspace{4pt}',
    '\\end{minipage}}%',
    '\\hfill',
    '\\begin{minipage}[t]{0.66\\textwidth}',
    '  \\vspace{-\\vfsecgap}',
    mainContent,
    '\\end{minipage}',
    '\\end{document}',
  ].join('\n');
}

/** 3. Academic CV (Multi-Page): fancyhdr running headers, categorized numbered pubs, grants/teaching/advising/service */
function buildAcademicCv(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'academic-cv',
    profile,
    tokens,
    locale,
    useFancyHdr: true,
    extraMarginAdjust: { top: '0.78in', bottom: '0.75in' },
  });
  const contacts = buildContactItems(profile, tokens.showIcons);
  const sections = orderedActiveSections(profile, tokens);

  const renderedSections = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile, {
        categorizePublications: true,
        numberedPublications: true,
      });
      return [
        '\\vspace{\\vfsecgap}',
        `{\\vfheadfont\\large\\color{vfaccent}\\textsc{${heading}}}\\par`,
        '\\vspace{-4pt}{\\color{vfaccent}\\rule{\\linewidth}{0.5pt}}\\par\\vspace{3pt}',
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\thispagestyle{plain}',
    '\\vfbodyfont',
    '\\noindent',
    `{\\vfheadfont\\LARGE\\color{vftext}${tex(profile.basics.name)}}${profile.basics.nativeName ? ` \\quad {\\large\\color{vfmuted}${tex(profile.basics.nativeName)}}` : ''}\\par`,
    profile.basics.label
      ? `{\\normalsize\\textit{\\color{vfaccent}${tex(profile.basics.label)}}}\\par`
      : '',
    '\\vspace{3pt}',
    contacts.length > 0 ? `{\\small\\color{vfmuted}${contacts.join(' \\enspace|\\enspace ')}}\\par` : '',
    '\\vspace{2pt}{\\color{vfaccent}\\rule{\\linewidth}{1.2pt}}\\par',
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 4. Swiss Editorial Grid: Asymmetric 22/75 left-margin section labels + crisp hairlines */
function buildSwissGrid(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'swiss-grid',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, tokens.showIcons);
  const sections = orderedActiveSections(profile, tokens);

  const rows = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile);
      return [
        '\\vspace{\\vfsecgap}',
        '{\\color{vfhairline}\\rule{\\linewidth}{0.4pt}}\\par\\vspace{4pt}',
        '\\noindent',
        '\\begin{minipage}[t]{0.22\\textwidth}',
        `  \\raggedright{\\vfheadfont\\small\\color{vfaccent}\\MakeUppercase{${heading}}}`,
        '\\end{minipage}%',
        '\\hfill',
        '\\begin{minipage}[t]{0.75\\textwidth}',
        body,
        '\\end{minipage}\\par',
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\noindent',
    '\\begin{minipage}[t]{0.62\\textwidth}',
    `  {\\vfheadfont\\Huge\\color{vftext}${tex(profile.basics.name)}}\\par`,
    profile.basics.label
      ? `  \\vspace{3pt}{\\normalsize\\color{vfaccent}\\textbf{${tex(profile.basics.label)}}}\\par`
      : '',
    '\\end{minipage}%',
    '\\hfill',
    '\\begin{minipage}[t]{0.35\\textwidth}',
    '  \\raggedleft\\footnotesize\\color{vfmuted}',
    contacts.map((c) => `  ${c}`).join('\\\\\n'),
    '\\end{minipage}\\par',
    '\\vspace{4pt}{\\color{vfaccent}\\rule{\\linewidth}{1.6pt}}\\par',
    rows,
    '\\end{document}',
  ].join('\n');
}

/** 5. Executive Serif: Bordered summary callout box + 4-cell key metrics strip + airy spacing */
function buildExecutiveSerif(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'executive-serif',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, tokens.showIcons);

  // Key metrics strip derived dynamically from profile data
  const metrics = [
    { value: `${profile.work?.length ?? 0}+`, label: 'Leadership & Engineering Roles' },
    { value: `${profile.publications?.length ?? 0}`, label: 'Peer-Reviewed Publications' },
    { value: `${(profile.projects?.length ?? 0) + (profile.patents?.length ?? 0)}`, label: 'Systems & Patents' },
    { value: `${profile.languages?.length ?? 1}`, label: 'Working Languages' },
  ];

  const metricsStrip = [
    '\\vspace{6pt}',
    '\\noindent\\begin{tabularx}{\\linewidth}{@{} >{\\centering\\arraybackslash}X | >{\\centering\\arraybackslash}X | >{\\centering\\arraybackslash}X | >{\\centering\\arraybackslash}X @{}}',
    metrics
      .map(
        (m) =>
          `{\\vfheadfont\\Large\\color{vfaccent}${tex(m.value)}}\\\\{\\scriptsize\\color{vfmuted}${tex(m.label)}}`
      )
      .join(' & '),
    '\\end{tabularx}\\par',
  ].join('\n');

  const summaryBox = profile.basics.summary
    ? [
        '\\vspace{6pt}',
        '\\noindent\\fcolorbox{vfaccent}{vftint}{%',
        '\\begin{minipage}{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}',
        `  \\vspace{3pt}{\\vfheadfont\\small\\color{vfaccent}\\MakeUppercase{${tex(getSectionHeading(locale, 'basics'))}}}\\par\\vspace{2pt}`,
        `  ${tex(profile.basics.summary)}\\vspace{3pt}`,
        '\\end{minipage}}\\par',
      ].join('\n')
    : '';

  const sections = orderedActiveSections(profile, tokens, ['basics']);
  const renderedSections = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile);
      return [
        '\\vspace{\\vfsecgap}',
        `{\\vfheadfont\\large\\color{vfaccent}\\textsc{${heading}}}\\par`,
        '\\vspace{-3pt}{\\color{vfhairline}\\rule{\\linewidth}{0.6pt}}\\par\\vspace{4pt}',
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\begin{center}',
    `  {\\vfheadfont\\LARGE\\color{vftext}${tex(profile.basics.name)}}\\\\[3pt]`,
    profile.basics.label
      ? `  {\\normalsize\\color{vfaccent}\\textsc{${tex(profile.basics.label)}}}\\\\[4pt]`
      : '',
    contacts.length > 0 ? `  {\\small\\color{vfmuted}${contacts.join(' \\enspace|\\enspace ')}}` : '',
    '\\end{center}',
    summaryBox,
    metricsStrip,
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 6. Tech / ATS Minimalist: Zero layout tables, parser-friendly single column, inline skills */
function buildTechAts(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'tech-ats',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, false);
  const sections = orderedActiveSections(profile, tokens);

  const renderedSections = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile, { atsPlain: true, compact: true });
      return [
        '\\vspace{\\vfsecgap}',
        `{\\vfheadfont\\normalsize\\color{vfaccent}\\MakeUppercase{${heading}}}\\par`,
        '\\vspace{-4pt}{\\color{vftext}\\rule{\\linewidth}{0.5pt}}\\par\\vspace{2pt}',
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    `{\\vfheadfont\\Large\\color{vftext}${tex(profile.basics.name)}}${profile.basics.pronouns ? ` {\\small\\color{vfmuted}(${tex(profile.basics.pronouns)})}` : ''}\\par`,
    profile.basics.label ? `{\\normalsize\\color{vfaccent}${tex(profile.basics.label)}}\\par` : '',
    contacts.length > 0 ? `{\\small\\color{vfmuted}${contacts.join(' | ')}}\\par` : '',
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 7. Compact Dense One-Pager: High-density two-zone split (64% primary / 33% secondary) */
function buildCompactDense(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const denseTokens: DesignTokens = {
    ...tokens,
    fontSizePt: Math.min(tokens.fontSizePt, 9.2),
    lineHeight: Math.min(tokens.lineHeight, 1.24),
    sectionSpacingPt: Math.min(tokens.sectionSpacingPt, 7),
  };
  const preamble = buildPreamble({
    archetype: 'compact-dense',
    profile,
    tokens: denseTokens,
    locale,
    extraMarginAdjust: { top: '0.38in', bottom: '0.38in', left: '0.42in', right: '0.42in' },
  });
  const contacts = buildContactItems(profile, tokens.showIcons);
  const rightZoneKeys: SectionKey[] = [
    'education',
    'skills',
    'awards',
    'certificates',
    'languages',
    'interests',
    'service',
  ];
  const active = orderedActiveSections(profile, denseTokens, ['basics']);
  const leftZone = active.filter((s) => !rightZoneKeys.includes(s));
  const rightZone = active.filter((s) => rightZoneKeys.includes(s));

  const renderZone = (keys: SectionKey[]) =>
    keys
      .map((sec) => {
        const heading = tex(getSectionHeading(locale, sec));
        const body = renderSectionBody(sec, profile, { compact: true });
        return [
          '\\vspace{\\vfsecgap}',
          `{\\vfheadfont\\small\\color{vfaccent}\\MakeUppercase{${heading}}}\\par`,
          '\\vspace{-4pt}{\\color{vfhairline}\\rule{\\linewidth}{0.4pt}}\\par\\vspace{1.5pt}',
          body,
        ].join('\n');
      })
      .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\noindent',
    `{\\vfheadfont\\Large\\color{vftext}${tex(profile.basics.name)}} \\quad {\\small\\color{vfaccent}${tex(profile.basics.label)}}\\par`,
    contacts.length > 0 ? `{\\footnotesize\\color{vfmuted}${contacts.join(' $\\cdot$ ')}}\\par` : '',
    profile.basics.summary ? `\\vspace{2pt}{\\small ${tex(profile.basics.summary)}}\\par` : '',
    '\\vspace{2pt}{\\color{vfaccent}\\rule{\\linewidth}{0.9pt}}\\par\\vspace{2pt}',
    '\\noindent',
    '\\begin{minipage}[t]{0.64\\textwidth}',
    '  \\vspace{-\\vfsecgap}',
    renderZone(leftZone),
    '\\end{minipage}%',
    '\\hfill',
    '\\begin{minipage}[t]{0.33\\textwidth}',
    '  \\vspace{-\\vfsecgap}',
    renderZone(rightZone),
    '\\end{minipage}',
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 8. Asymmetric Split Header: Full-width dark/accent top banner split identity vs contact */
function buildSplitHeader(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'split-header',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, false);
  const sections = orderedActiveSections(profile, tokens);

  const renderedSections = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile);
      return [
        '\\vspace{\\vfsecgap}',
        `{\\color{vfaccent}\\rule{3pt}{9pt}}\\hspace{6pt}{\\vfheadfont\\large\\color{vftext}${heading}}\\par\\vspace{3pt}`,
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\noindent\\colorbox{vfaccent}{%',
    '\\begin{minipage}{\\dimexpr\\linewidth-2\\fboxsep\\relax}',
    '  \\vspace{6pt}',
    '  \\begin{minipage}[c]{0.60\\linewidth}',
    `    {\\vfheadfont\\LARGE\\color{white}${tex(profile.basics.name)}}\\par`,
    profile.basics.nativeName
      ? `    {\\normalsize\\color{white}${tex(profile.basics.nativeName)}}\\par`
      : '',
    profile.basics.label
      ? `    \\vspace{2pt}{\\small\\color{white}${tex(profile.basics.label)}}\\par`
      : '',
    '  \\end{minipage}%',
    '  \\hfill',
    '  \\begin{minipage}[c]{0.37\\linewidth}',
    '    \\raggedleft\\footnotesize\\color{white}',
    contacts.map((c) => `    ${c}`).join('\\\\\n'),
    '  \\end{minipage}',
    '  \\vspace{6pt}',
    '\\end{minipage}}\\par',
    '\\vspace{4pt}',
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 9. Timeline Career Narrative: Vertical chronological spine with milestone markers */
function buildTimelineNarrative(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'timeline-narrative',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, tokens.showIcons);
  const timelineSections = new Set<SectionKey>(['work', 'education', 'projects', 'grants', 'talks']);
  const sections = orderedActiveSections(profile, tokens);

  const renderedSections = sections
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile, {
        timelineMode: timelineSections.has(sec),
      });
      return [
        '\\vspace{\\vfsecgap}',
        `{\\vfheadfont\\large\\color{vfaccent}${heading}}\\hspace{6pt}{\\color{vfhairline}\\leaders\\hrule height 0.5pt\\hfill}\\par\\vspace{4pt}`,
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\noindent',
    `{\\vfheadfont\\LARGE\\color{vftext}${tex(profile.basics.name)}}\\par`,
    profile.basics.label
      ? `{\\normalsize\\color{vfaccent}\\textbf{${tex(profile.basics.label)}}}\\par`
      : '',
    contacts.length > 0 ? `\\vspace{2pt}{\\small\\color{vfmuted}${contacts.join(' \\enspace$\\cdot$\\enspace ')}}\\par` : '',
    '\\vspace{3pt}{\\color{vfaccent}\\rule{\\linewidth}{0.8pt}}\\par',
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

/** 10. CJK-First / Bilingual: Dual-language header block, xeCJK font setup, bilingual section labels */
function buildCjkBilingual(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const preamble = buildPreamble({
    archetype: 'cjk-bilingual',
    profile,
    tokens,
    locale,
  });
  const contacts = buildContactItems(profile, tokens.showIcons);
  const sections = orderedActiveSections(profile, tokens);

  const primaryName = profile.basics.nativeName
    ? tex(profile.basics.nativeName)
    : tex(profile.basics.name);
  const secondaryName =
    profile.basics.nativeName && profile.basics.nativeName !== profile.basics.name
      ? tex(profile.basics.name)
      : '';

  const renderedSections = sections
    .map((sec) => {
      const localizedHeading = tex(getSectionHeading(locale, sec));
      const englishHeading = tex(getSectionHeading('en', sec));
      const dualHeading =
        locale !== 'en' && localizedHeading !== englishHeading
          ? `${localizedHeading} \\quad {\\footnotesize\\color{vfmuted}\\MakeUppercase{${englishHeading}}}`
          : localizedHeading;
      const body = renderSectionBody(sec, profile);
      return [
        '\\vspace{\\vfsecgap}',
        `{\\color{vfaccent}\\rule{2.5pt}{10pt}}\\hspace{5pt}{\\vfheadfont\\large\\color{vfaccent}${dualHeading}}\\par`,
        '\\vspace{-2pt}{\\color{vfhairline}\\rule{\\linewidth}{0.4pt}}\\par\\vspace{3pt}',
        body,
      ].join('\n');
    })
    .join('\n');

  return [
    preamble,
    '\\begin{document}',
    '\\vfbodyfont',
    '\\noindent\\fcolorbox{vfhairline}{vftint}{%',
    '\\begin{minipage}{\\dimexpr\\linewidth-2\\fboxsep-2\\fboxrule\\relax}',
    '  \\vspace{5pt}',
    '  \\begin{minipage}[b]{0.58\\linewidth}',
    `    {\\vfheadfont\\LARGE\\color{vftext}${primaryName}}${secondaryName ? ` \\enspace {\\normalsize\\color{vfmuted}${secondaryName}}` : ''}\\par`,
    profile.basics.label
      ? `    \\vspace{2pt}{\\normalsize\\color{vfaccent}${tex(profile.basics.label)}}\\par`
      : '',
    '  \\end{minipage}%',
    '  \\hfill',
    '  \\begin{minipage}[b]{0.39\\linewidth}',
    '    \\raggedleft\\footnotesize\\color{vfmuted}',
    contacts.map((c) => `    ${c}`).join('\\\\\n'),
    '  \\end{minipage}',
    '  \\vspace{5pt}',
    '\\end{minipage}}\\par',
    renderedSections,
    '\\end{document}',
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Custom Source Interpolation
// ---------------------------------------------------------------------------

function renderCustomLatexSource(
  customSource: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  const sectionsBody = orderedActiveSections(profile, tokens)
    .map((sec) => {
      const heading = tex(getSectionHeading(locale, sec));
      const body = renderSectionBody(sec, profile);
      return `\\section*{${heading}}\n${body}`;
    })
    .join('\n\\vspace{\\vfsecgap}\n');

  const replacements: Record<string, string> = {
    'basics.name': tex(profile.basics.name),
    'basics.nativeName': tex(profile.basics.nativeName),
    'basics.label': tex(profile.basics.label),
    'basics.email': tex(profile.basics.email),
    'basics.phone': tex(profile.basics.phone),
    'basics.url': texLink(profile.basics.url),
    'basics.summary': tex(profile.basics.summary),
    'basics.location': tex(formatLocation(profile)),
    'tokens.accentColor': normalizeHexColor(tokens.accentColor, '1E3A5F'),
    'tokens.textColor': normalizeHexColor(tokens.textColor, '1C1917'),
    'sections.body': sectionsBody,
  };

  for (const key of DEFAULT_SECTION_ORDER) {
    replacements[`sections.${key}`] = hasSectionContent(profile, key)
      ? renderSectionBody(key, profile)
      : '';
    replacements[`headings.${key}`] = tex(getSectionHeading(locale, key));
  }

  return customSource.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_match, key: string) => {
    return Object.prototype.hasOwnProperty.call(replacements, key) ? (replacements[key] ?? '') : '';
  });
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export function renderLatexSource(
  templateId: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode,
  customSource?: string
): string {
  const resolvedTokens = resolveTokens(tokens);

  if (customSource && customSource.trim().length > 0) {
    return renderCustomLatexSource(customSource, profile, resolvedTokens, locale);
  }

  const archetype = resolveTemplateArchetype(templateId);

  switch (archetype) {
    case 'classic-single':
      return buildClassicSingle(profile, resolvedTokens, locale);
    case 'modern-sidebar':
      return buildModernSidebar(profile, resolvedTokens, locale);
    case 'academic-cv':
      return buildAcademicCv(profile, resolvedTokens, locale);
    case 'swiss-grid':
      return buildSwissGrid(profile, resolvedTokens, locale);
    case 'executive-serif':
      return buildExecutiveSerif(profile, resolvedTokens, locale);
    case 'tech-ats':
      return buildTechAts(profile, resolvedTokens, locale);
    case 'compact-dense':
      return buildCompactDense(profile, resolvedTokens, locale);
    case 'split-header':
      return buildSplitHeader(profile, resolvedTokens, locale);
    case 'timeline-narrative':
      return buildTimelineNarrative(profile, resolvedTokens, locale);
    case 'cjk-bilingual':
      return buildCjkBilingual(profile, resolvedTokens, locale);
    default:
      return buildClassicSingle(profile, resolvedTokens, locale);
  }
}
