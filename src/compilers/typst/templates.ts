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
  type MarginPreset,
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
import { getSectionHeading, profileNeedsCjk } from '../../lib/locales';
import { escapeTypst, escapeTypstString, sanitizeTemplateSource } from '../../lib/texSanitizer';

export const TYPST_TEMPLATES: TemplateDefinition[] = [
  {
    id: 'typst-classic-single',
    name: 'Classic Single-Column',
    engine: 'typst',
    archetype: 'classic-single',
    description:
      'Traditional centered masthead with full-width rules, right-aligned dates, and timeless single-column hierarchy.',
    tags: ['classic', 'single-column', 'traditional', 'ats-friendly'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'georgia',
      headingFont: 'newsreader',
      accentColor: '#1e3a5f',
    },
  },
  {
    id: 'typst-modern-sidebar',
    name: 'Modern Two-Column Sidebar',
    engine: 'typst',
    archetype: 'modern-sidebar',
    description:
      '30/70 tinted left sidebar for contact, skills, languages, and credentials paired with a spacious main experience column.',
    tags: ['modern', 'sidebar', 'two-column', 'visual'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#0f766e',
    },
  },
  {
    id: 'typst-academic-cv',
    name: 'Academic CV (Multi-Page)',
    engine: 'typst',
    archetype: 'academic-cv',
    description:
      'Structured multi-page research CV with running headers, page numbering, categorized numbered publications, and grant/teaching tables.',
    tags: ['academic', 'cv', 'research', 'publications', 'multi-page'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'source-serif',
      headingFont: 'newsreader',
      accentColor: '#7c2d12',
    },
  },
  {
    id: 'typst-swiss-grid',
    name: 'Swiss Editorial Grid',
    engine: 'typst',
    archetype: 'swiss-grid',
    description:
      'Asymmetric International Typographic Style layout with a 24% left label rail and crisp hairline dividers.',
    tags: ['swiss', 'editorial', 'grid', 'minimalist'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#1d4ed8',
    },
  },
  {
    id: 'typst-executive-serif',
    name: 'Executive Serif',
    engine: 'typst',
    archetype: 'executive-serif',
    description:
      'High-authority leadership layout featuring a double-rule masthead, bordered executive summary callout box, and career metrics strip.',
    tags: ['executive', 'leadership', 'serif', 'board'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'georgia',
      headingFont: 'newsreader',
      accentColor: '#1e293b',
    },
  },
  {
    id: 'typst-tech-ats',
    name: 'Tech / ATS Minimalist',
    engine: 'typst',
    archetype: 'tech-ats',
    description:
      'Ultra-clean linear engineering resume engineered for ATS parsers with tabular inline skill matrices and direct project links.',
    tags: ['tech', 'engineering', 'ats', 'minimalist'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'jetbrains',
      accentColor: '#0f172a',
    },
  },
  {
    id: 'typst-compact-dense',
    name: 'Compact Dense One-Pager',
    engine: 'typst',
    archetype: 'compact-dense',
    description:
      'High-information-density two-zone grid tuned for quant, early-career, and technical profiles targeting a tight single page.',
    tags: ['compact', 'dense', 'one-page', 'two-zone'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#334155',
      marginPreset: 'compact',
      fontSizePt: 9,
      lineHeight: 1.22,
      sectionSpacingPt: 7,
    },
  },
  {
    id: 'typst-split-header',
    name: 'Asymmetric Split Header',
    engine: 'typst',
    archetype: 'split-header',
    description:
      'Full-width accent banner splitting bold identity on the left and structured contact metadata on the right above a crisp body.',
    tags: ['split-header', 'banner', 'modern', 'bold'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'inter',
      accentColor: '#312e81',
    },
  },
  {
    id: 'typst-timeline-narrative',
    name: 'Timeline Career Narrative',
    engine: 'typst',
    archetype: 'timeline-narrative',
    description:
      'Vertical chronological spine with accent milestone markers connecting roles, degrees, grants, talks, and projects.',
    tags: ['timeline', 'narrative', 'chronological', 'creative'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'inter',
      headingFont: 'newsreader',
      accentColor: '#9f1239',
    },
  },
  {
    id: 'typst-cjk-bilingual',
    name: 'CJK-First / Bilingual',
    engine: 'typst',
    archetype: 'cjk-bilingual',
    description:
      'Balanced East Asian & English typography with CJK-optimized leading, dual-language header block, and bilingual section headings.',
    tags: ['cjk', 'bilingual', 'zh', 'ja', 'ko', 'multilingual'],
    supportsCjk: true,
    defaultTokens: {
      fontFamily: 'noto-cjk',
      headingFont: 'noto-cjk',
      accentColor: '#0f766e',
      pageSize: 'a4',
      lineHeight: 1.48,
    },
  },
];

export const TYPST_TEMPLATE_MAP: ReadonlyMap<string, TemplateDefinition> = new Map(
  TYPST_TEMPLATES.map((tpl) => [tpl.id, tpl])
);

export function getTypstTemplate(templateId: string): TemplateDefinition {
  const template = TYPST_TEMPLATE_MAP.get(templateId) ?? TYPST_TEMPLATES[0];
  if (!template) {
    throw new Error(`No Typst templates registered (requested "${templateId}").`);
  }
  return template;
}

// ---------------------------------------------------------------------------
// Design Token Normalization & Safe Escaping Helpers
// ---------------------------------------------------------------------------

interface NormalizedTokens extends DesignTokens {
  accentHex: string;
  textHex: string;
  accentTintHex: string;
  accentBorderHex: string;
  mutedHex: string;
  paperName: 'us-letter' | 'a4';
  marginX: string;
  marginY: string;
  leadingEm: number;
  bodyFontTuple: string;
  headingFontTuple: string;
  typstLang: string;
  needsCjk: boolean;
  orderedSections: SectionKey[];
}

function sanitizeHexColor(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const [, r, g, b] = trimmed;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function mixHexWithWhite(hex: string, ratioAccent: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mr = Math.round(r * ratioAccent + 255 * (1 - ratioAccent));
  const mg = Math.round(g * ratioAccent + 255 * (1 - ratioAccent));
  const mb = Math.round(b * ratioAccent + 255 * (1 - ratioAccent));
  return `#${mr.toString(16).padStart(2, '0')}${mg.toString(16).padStart(2, '0')}${mb.toString(16).padStart(2, '0')}`;
}

function clamp(val: number, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || Number.isNaN(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function buildFontTuple(
  family: DesignTokens['fontFamily'] | DesignTokens['headingFont'],
  needsCjk: boolean,
  locale: LocaleCode
): string {
  const cjkFallback =
    locale === 'zh-Hant'
      ? ['Noto Sans CJK TC', 'Noto Serif CJK TC', 'Noto Sans CJK SC', 'Noto Serif CJK SC']
      : locale === 'ja'
        ? ['Noto Sans CJK JP', 'Noto Serif CJK JP', 'Noto Serif CJK SC']
        : locale === 'ko'
          ? ['Noto Sans CJK KR', 'Noto Serif CJK KR', 'Noto Serif CJK SC']
          : ['Noto Sans CJK SC', 'Noto Serif CJK SC', 'Noto Sans CJK TC', 'Noto Sans CJK JP'];

  let base: string[];
  switch (family) {
    case 'georgia':
      base = ['Georgia', 'Libertinus Serif', 'New Computer Modern'];
      break;
    case 'source-serif':
      base = ['Source Serif 4', 'Libertinus Serif', 'New Computer Modern'];
      break;
    case 'newsreader':
      base = ['Newsreader', 'Libertinus Serif', 'New Computer Modern'];
      break;
    case 'jetbrains':
      base = ['JetBrains Mono', 'DejaVu Sans Mono', 'Roboto'];
      break;
    case 'noto-cjk':
      base = [...cjkFallback, 'Roboto', 'Libertinus Serif'];
      break;
    case 'inter':
    default:
      base = ['Inter', 'Roboto', 'Libertinus Serif'];
      break;
  }

  const combined = needsCjk ? [...base, ...cjkFallback] : base;
  const deduped = Array.from(new Set(combined));
  return `(${deduped.map((f) => escapeTypstString(f)).join(', ')})`;
}

function resolveMargins(preset: MarginPreset, dense = false): { x: string; y: string } {
  if (dense) {
    switch (preset) {
      case 'compact':
        return { x: '0.36in', y: '0.35in' };
      case 'airy':
        return { x: '0.58in', y: '0.52in' };
      case 'balanced':
      default:
        return { x: '0.46in', y: '0.44in' };
    }
  }
  switch (preset) {
    case 'compact':
      return { x: '0.45in', y: '0.42in' };
    case 'airy':
      return { x: '0.85in', y: '0.76in' };
    case 'balanced':
    default:
      return { x: '0.65in', y: '0.58in' };
  }
}

function resolveTypstLang(locale: LocaleCode): string {
  switch (locale) {
    case 'zh-Hans':
    case 'zh-Hant':
      return 'zh';
    case 'ja':
      return 'ja';
    case 'ko':
      return 'ko';
    case 'en':
    default:
      return 'en';
  }
}

function normalizeSectionOrder(order?: SectionKey[]): SectionKey[] {
  const input = Array.isArray(order) && order.length > 0 ? order : DEFAULT_SECTION_ORDER;
  const seen = new Set<SectionKey>();
  const result: SectionKey[] = [];
  for (const key of input) {
    if (!seen.has(key) && DEFAULT_SECTION_ORDER.includes(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  for (const key of DEFAULT_SECTION_ORDER) {
    if (!seen.has(key)) {
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

function normalizeTokens(
  tokens: DesignTokens | undefined,
  profile: CareerProfile,
  locale: LocaleCode,
  archetype: TemplateArchetype
): NormalizedTokens {
  const merged: DesignTokens = {
    ...DEFAULT_DESIGN_TOKENS,
    ...(tokens ?? {}),
  };
  const needsCjk = profileNeedsCjk(profile, locale) || archetype === 'cjk-bilingual';
  const accentHex = sanitizeHexColor(merged.accentColor, DEFAULT_DESIGN_TOKENS.accentColor);
  const textHex = sanitizeHexColor(merged.textColor, DEFAULT_DESIGN_TOKENS.textColor);
  const fontSizePt = clamp(merged.fontSizePt, 8.5, 12, DEFAULT_DESIGN_TOKENS.fontSizePt);
  const lineHeight = clamp(merged.lineHeight, 1.15, 1.65, DEFAULT_DESIGN_TOKENS.lineHeight);
  const sectionSpacingPt = clamp(
    merged.sectionSpacingPt,
    6,
    18,
    DEFAULT_DESIGN_TOKENS.sectionSpacingPt
  );
  const margins = resolveMargins(merged.marginPreset, archetype === 'compact-dense');
  const baseLeading = Number(Math.max(0.35, lineHeight - 0.72).toFixed(2));
  const leadingEm =
    archetype === 'cjk-bilingual' ? Number((baseLeading + 0.1).toFixed(2)) : baseLeading;

  return {
    ...merged,
    fontSizePt,
    lineHeight,
    sectionSpacingPt,
    accentHex,
    textHex,
    accentTintHex: mixHexWithWhite(accentHex, 0.08),
    accentBorderHex: mixHexWithWhite(accentHex, 0.3),
    mutedHex: mixHexWithWhite(textHex, 0.56),
    paperName: merged.pageSize === 'a4' ? 'a4' : 'us-letter',
    marginX: margins.x,
    marginY: margins.y,
    leadingEm,
    bodyFontTuple: buildFontTuple(
      archetype === 'cjk-bilingual' ? 'noto-cjk' : merged.fontFamily,
      needsCjk,
      locale
    ),
    headingFontTuple: buildFontTuple(
      archetype === 'cjk-bilingual' ? 'noto-cjk' : merged.headingFont,
      needsCjk,
      locale
    ),
    typstLang: resolveTypstLang(locale),
    needsCjk,
    orderedSections: normalizeSectionOrder(merged.sectionOrder),
  };
}

/**
 * Safely escape user text for Typst markup mode.
 * Delegates core escaping to escapeTypst() from texSanitizer.ts, and additionally neutralizes
 * Typst line comments (`//`) and collapses embedded newlines so user data cannot inject syntax.
 */
function t(raw: string | undefined | null): string {
  if (!raw) return '';
  const collapsed = String(raw).replace(/\r?\n+/g, ' ').trim();
  if (!collapsed) return '';
  return escapeTypst(collapsed).replace(/\/\//g, '\\/\\/');
}

/**
 * Insert invisible zero-width break opportunities ONLY inside individual unbreakable
 * tokens/URLs (>40 chars without whitespace) so Typst wraps 200+ char URLs cleanly
 * without mutating normal prose.
 */
function breakableText(raw: string): string {
  if (!raw) return '';
  const withBreaks = raw.replace(/\S{41,}/g, (token) =>
    token.replace(/([/\-_?&=.])/g, '$1\u200B')
  );
  return t(withBreaks);
}

function isSafeHttpUrl(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim().replace(/[\r\n\t\s]/g, '');
  if (/^https?:\/\/\S+$/i.test(trimmed) || /^mailto:[^\s@]+@[^\s@]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function tLink(url: string | undefined | null, label?: string): string {
  const safe = isSafeHttpUrl(url);
  if (!safe) {
    return label ? t(label) : t(url);
  }
  const displayRaw =
    label?.trim() || safe.replace(/^https?:\/\//i, '').replace(/^mailto:/i, '').replace(/\/$/, '');
  return `#link(${escapeTypstString(safe)})[${breakableText(displayRaw)}]`;
}

function formatDateRange(start?: string, end?: string): string {
  const s = start?.trim();
  const e = end?.trim();
  if (s && e) return `${t(s)} – ${t(e)}`;
  if (s) return t(s);
  if (e) return t(e);
  return '';
}

function formatLocation(profile: CareerProfile): string {
  const loc = profile.basics?.location;
  if (!loc) return '';
  const parts = [loc.city, loc.region, loc.countryCode].filter(
    (p): p is string => Boolean(p && p.trim())
  );
  if (parts.length > 0) return parts.join(', ');
  return [loc.address, loc.postalCode].filter(Boolean).join(' ');
}

function buildContactParts(profile: CareerProfile, showIcons: boolean): string[] {
  const b = profile.basics;
  if (!b) return [];
  const items: string[] = [];
  const loc = formatLocation(profile);
  if (loc) items.push(`${showIcons ? '▪ ' : ''}${t(loc)}`);
  if (b.email?.trim()) {
    items.push(`${showIcons ? '✉ ' : ''}${tLink(`mailto:${b.email.trim()}`, b.email.trim())}`);
  }
  if (b.phone?.trim()) {
    items.push(`${showIcons ? '☎ ' : ''}${t(b.phone)}`);
  }
  if (b.url?.trim()) {
    items.push(`${showIcons ? '⌘ ' : ''}${tLink(b.url)}`);
  }
  for (const p of b.profiles ?? []) {
    if (!p) continue;
    const label = p.username ? `${p.network}: ${p.username}` : p.network;
    if (p.url?.trim()) {
      items.push(tLink(p.url, label));
    } else if (label.trim()) {
      items.push(t(label));
    }
  }
  return items;
}

function sectionHasContent(profile: CareerProfile, key: SectionKey): boolean {
  switch (key) {
    case 'basics':
      return Boolean(profile.basics?.summary?.trim());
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
  }
}

// ---------------------------------------------------------------------------
// Preamble & Shared Entry Renderers
// ---------------------------------------------------------------------------

function buildCommonPreamble(
  archetype: TemplateArchetype,
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const effectiveBodySize =
    archetype === 'compact-dense'
      ? Number(Math.max(8, nt.fontSizePt - 0.8).toFixed(1))
      : nt.fontSizePt;
  const effectiveSectionGap =
    archetype === 'compact-dense'
      ? Math.max(5, Math.round(nt.sectionSpacingPt * 0.72))
      : nt.sectionSpacingPt;

  const academicHeaderFooter =
    archetype === 'academic-cv'
      ? `
  header: context {
    if counter(page).get().first() > 1 {
      grid(
        columns: (1fr, auto),
        text(size: 8.5pt, fill: muted-color)[${t(profile.basics?.name || 'Curriculum Vitae')}],
        text(size: 8.5pt, fill: muted-color)[Curriculum Vitae],
      )
      v(-4pt)
      line(length: 100%, stroke: 0.4pt + accent-border)
    }
  },
  footer: context {
    align(right, text(size: 8.5pt, fill: muted-color)[
      Page #counter(page).display("1 / 1", both: true)
    ])
  },`
      : `
  footer: context {
    if counter(page).final().first() > 1 {
      align(right, text(size: 8pt, fill: muted-color)[#counter(page).display("1 / 1", both: true)])
    }
  },`;

  return `// VibeFolio Typst Document — Archetype: ${archetype} | Locale: ${locale}
#let accent = rgb(${escapeTypstString(nt.accentHex)})
#let accent-tint = rgb(${escapeTypstString(nt.accentTintHex)})
#let accent-border = rgb(${escapeTypstString(nt.accentBorderHex)})
#let body-color = rgb(${escapeTypstString(nt.textHex)})
#let muted-color = rgb(${escapeTypstString(nt.mutedHex)})
#let body-size = ${effectiveBodySize}pt
#let line-height = ${nt.lineHeight}
#let section-gap = ${effectiveSectionGap}pt
#let heading-font = ${nt.headingFontTuple}
#let body-font = ${nt.bodyFontTuple}

#set document(
  title: ${escapeTypstString(profile.basics?.name || 'VibeFolio Resume')},
  author: ${escapeTypstString(profile.basics?.name || '')},
)
#set page(
  paper: ${escapeTypstString(nt.paperName)},
  margin: (x: ${nt.marginX}, y: ${nt.marginY}),${academicHeaderFooter}
)
#set text(
  font: body-font,
  size: body-size,
  fill: body-color,
  lang: ${escapeTypstString(nt.typstLang)},
)
#set par(leading: ${nt.leadingEm}em, justify: false)
#set list(indent: 8pt, body-indent: 5pt, spacing: 3pt)
#show link: it => text(fill: accent)[#it]
`;
}

function renderBullets(highlights: string[] | undefined, compact = false): string {
  const valid = (highlights ?? []).filter((h) => Boolean(h && h.trim()));
  if (valid.length === 0) return '';
  const sizeMod = compact ? '#text(size: 0.94em)[' : '';
  const sizeClose = compact ? ']' : '';
  return valid.map((h) => `- ${sizeMod}${breakableText(h)}${sizeClose}`).join('\n');
}

function renderWorkItems(items: WorkItem[], mode: 'standard' | 'compact' | 'timeline' | 'ats'): string {
  return items
    .map((w) => {
      const dates = formatDateRange(w.startDate, w.endDate);
      const companyText = w.url ? tLink(w.url, w.company) : t(w.company);
      const loc = w.location ? t(w.location) : '';
      const bullets = renderBullets(w.highlights, mode === 'compact');
      const summaryLine = w.summary?.trim() ? `\n#text(fill: muted-color, size: 0.95em)[${breakableText(w.summary)}]` : '';

      if (mode === 'timeline') {
        return `#timeline-item(${escapeTypstString(dates || '—')})[
  #text(weight: "bold")[${t(w.position)}] — #text(fill: accent, weight: "medium")[${companyText}]${loc ? ` #text(fill: muted-color, size: 0.9em)[· ${loc}]` : ''}${summaryLine}
  ${bullets ? `\n${bullets}` : ''}
]`;
      }

      if (mode === 'compact') {
        return `#block(breakable: true, below: 5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 6pt,
    [#text(weight: "bold")[${t(w.position)}] · #text(fill: accent)[${companyText}]],
    [#text(size: 0.88em, fill: muted-color)[${dates}${loc ? ` | ${loc}` : ''}]],
  )${summaryLine}
  ${bullets ? `\n${bullets}` : ''}
]`;
      }

      if (mode === 'ats') {
        return `#block(breakable: true, below: 6pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "bold")[${t(w.position)}] — ${companyText}${loc ? ` (${loc})` : ''}],
    [#text(size: 0.92em, fill: muted-color)[${dates}]],
  )${summaryLine}
  ${bullets ? `\n${bullets}` : ''}
]`;
      }

      return `#block(breakable: true, below: 7pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 10pt,
    [#text(weight: "bold")[${t(w.position)}] #text(fill: muted-color)[at] #text(weight: "semibold", fill: accent)[${companyText}]],
    [#text(size: 0.92em, fill: muted-color)[${dates}]],
  )
  ${loc ? `#v(-2pt)\n  #text(size: 0.9em, style: "italic", fill: muted-color)[${loc}]` : ''}${summaryLine}
  ${bullets ? `\n${bullets}` : ''}
]`;
    })
    .join('\n');
}

function renderEducationItems(
  items: EducationItem[],
  mode: 'standard' | 'compact' | 'timeline'
): string {
  return items
    .map((e) => {
      const dates = formatDateRange(e.startDate, e.endDate);
      const degree = [e.studyType, e.area].filter(Boolean).map(t).join(', ');
      const meta: string[] = [];
      if (e.score?.trim()) meta.push(`GPA: ${t(e.score)}`);
      if (e.advisor?.trim()) meta.push(`Advisor: ${t(e.advisor)}`);
      if (e.thesis?.trim()) meta.push(`Thesis: _${breakableText(e.thesis)}_`);
      if (e.honors && e.honors.length > 0) meta.push(`Honors: ${e.honors.map(t).join(', ')}`);
      if (e.courses && e.courses.length > 0) meta.push(`Courses: ${e.courses.map(t).join(', ')}`);

      if (mode === 'timeline') {
        return `#timeline-item(${escapeTypstString(dates || '—')})[
  #text(weight: "bold")[${t(e.institution)}]${e.location ? ` #text(fill: muted-color, size: 0.9em)[· ${t(e.location)}]` : ''}
  #linebreak()
  #text(fill: accent)[${degree}]
  ${meta.length > 0 ? `#linebreak()\n  #text(size: 0.9em, fill: muted-color)[${meta.join(' · ')}]` : ''}
]`;
      }

      if (mode === 'compact') {
        return `#block(breakable: true, below: 4pt)[
  #text(weight: "bold")[${t(e.institution)}] #text(size: 0.88em, fill: muted-color)[(${dates})]
  #linebreak()
  #text(size: 0.94em)[${degree}]
  ${meta.length > 0 ? `#linebreak()\n  #text(size: 0.86em, fill: muted-color)[${meta.join(' · ')}]` : ''}
]`;
      }

      return `#block(breakable: true, below: 6pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "bold")[${t(e.institution)}]${e.location ? ` #text(fill: muted-color, size: 0.92em)[— ${t(e.location)}]` : ''}],
    [#text(size: 0.92em, fill: muted-color)[${dates}]],
  )
  #v(-2pt)
  #text(fill: accent)[${degree}]
  ${meta.length > 0 ? `#linebreak()\n  #text(size: 0.9em, fill: muted-color)[${meta.join('  |  ')}]` : ''}
]`;
    })
    .join('\n');
}

function renderPublicationsItems(items: PublicationItem[], categorized: boolean): string {
  if (categorized) {
    const groups: Array<{ type: PublicationItem['type']; label: string; prefix: string }> = [
      { type: 'journal', label: 'Journal Articles', prefix: 'J' },
      { type: 'conference', label: 'Conference Papers', prefix: 'C' },
      { type: 'workshop', label: 'Workshop Papers', prefix: 'W' },
      { type: 'book', label: 'Books & Chapters', prefix: 'B' },
      { type: 'preprint', label: 'Preprints & Technical Reports', prefix: 'P' },
    ];
    const blocks: string[] = [];
    for (const grp of groups) {
      const subset = items.filter((p) => p.type === grp.type);
      if (subset.length === 0) continue;
      blocks.push(`#text(weight: "semibold", size: 0.95em, fill: accent)[${grp.label}]\n#v(2pt)`);
      subset.forEach((p, idx) => {
        const tag = `[${grp.prefix}${idx + 1}]`;
        const titlePart = p.url ? tLink(p.url, p.title) : t(p.title);
        const authors = (p.authors ?? []).map(t).join(', ') + (p.equalContribution ? ' (* equal contribution)' : '');
        const doiPart = p.doi ? ` · DOI: ${tLink(`https://doi.org/${p.doi.trim()}`, p.doi.trim())}` : '';
        blocks.push(`#grid(
  columns: (28pt, 1fr),
  column-gutter: 6pt,
  [#text(weight: "bold", size: 0.9em, fill: accent)[${t(tag)}]],
  [
    #text(weight: "semibold")[${titlePart}] #text(size: 0.9em, fill: muted-color)[(${t(p.date)})]
    #linebreak()
    ${authors}
    #linebreak()
    #text(style: "italic", fill: muted-color)[${t(p.venue)}]${doiPart}
    ${p.summary?.trim() ? `#linebreak()\n    #text(size: 0.9em)[${breakableText(p.summary)}]` : ''}
  ],
)
#v(4pt)`);
      });
    }
    return blocks.join('\n');
  }

  return items
    .map((p, idx) => {
      const titlePart = p.url ? tLink(p.url, p.title) : t(p.title);
      const authors = (p.authors ?? []).map(t).join(', ') + (p.equalContribution ? ' (*)' : '');
      const doiPart = p.doi ? ` · ${tLink(`https://doi.org/${p.doi.trim()}`, `doi:${p.doi.trim()}`)}` : '';
      return `#block(breakable: true, below: 5pt)[
  #text(weight: "bold", fill: accent)[${t(`[${idx + 1}]`)}] #text(weight: "semibold")[${titlePart}] #text(size: 0.88em, fill: muted-color)[(${t(p.type)} · ${t(p.date)})]
  #linebreak()
  #text(size: 0.93em)[${authors}] — #text(style: "italic", fill: muted-color)[${t(p.venue)}]${doiPart}
  ${p.summary?.trim() ? `#linebreak()\n  #text(size: 0.9em, fill: muted-color)[${breakableText(p.summary)}]` : ''}
]`;
    })
    .join('\n');
}

function renderProjectsItems(items: ProjectItem[], mode: 'standard' | 'compact' | 'timeline'): string {
  return items
    .map((p) => {
      const dates = formatDateRange(p.startDate, p.endDate);
      const title = p.url ? tLink(p.url, p.name) : t(p.name);
      const stack = p.keywords?.length ? p.keywords.map(t).join(', ') : '';
      const roleInfo = [p.entity, ...(p.roles ?? [])].filter(Boolean).map(t).join(' · ');
      const bullets = renderBullets(p.highlights, mode === 'compact');

      if (mode === 'timeline') {
        return `#timeline-item(${escapeTypstString(dates || '—')})[
  #text(weight: "bold")[${title}]${roleInfo ? ` #text(fill: muted-color, size: 0.9em)[(${roleInfo})]` : ''}
  ${p.description?.trim() ? `#linebreak()\n  ${breakableText(p.description)}` : ''}
  ${stack ? `#linebreak()\n  #text(size: 0.88em, fill: accent)[Stack: ${stack}]` : ''}
  ${bullets ? `\n${bullets}` : ''}
]`;
      }

      return `#block(breakable: true, below: ${mode === 'compact' ? '4pt' : '6pt'})[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "bold")[${title}]${roleInfo ? ` #text(size: 0.9em, fill: muted-color)[— ${roleInfo}]` : ''}],
    [#text(size: 0.9em, fill: muted-color)[${dates}]],
  )
  ${p.description?.trim() ? `#text(size: 0.95em)[${breakableText(p.description)}]` : ''}
  ${stack ? `#linebreak()\n  #text(size: 0.88em, fill: muted-color)[#text(weight: "semibold", fill: accent)[Tech:] ${stack}]` : ''}
  ${bullets ? `\n${bullets}` : ''}
]`;
    })
    .join('\n');
}

function renderSkillsItems(items: SkillGroup[], style: 'inline' | 'table' | 'sidebar' | 'pills'): string {
  if (style === 'table') {
    const rows = items
      .map(
        (s) =>
          `  [#text(weight: "bold")[${t(s.name)}:]], [${(s.keywords ?? []).map(t).join(', ')}${s.level ? ` #text(fill: muted-color, size: 0.88em)[(${t(s.level)})]` : ''}],`
      )
      .join('\n');
    return `#table(
  columns: (auto, 1fr),
  stroke: none,
  inset: (x: 0pt, y: 2.5pt),
  column-gutter: 10pt,
${rows}
)`;
  }

  if (style === 'sidebar' || style === 'pills') {
    return items
      .map((s) => {
        const badges = (s.keywords ?? [])
          .map(
            (kw) =>
              `#box(fill: accent-tint, stroke: 0.4pt + accent-border, inset: (x: 4pt, y: 1.5pt), radius: 2pt)[#text(size: 0.84em)[${t(kw)}]]`
          )
          .join(' ');
        return `#block(breakable: true, below: 5pt)[
  #text(weight: "bold", size: 0.92em, fill: accent)[${t(s.name)}]${s.level ? ` #text(size: 0.82em, fill: muted-color)[· ${t(s.level)}]` : ''}
  #v(1.5pt)
  ${badges}
]`;
      })
      .join('\n');
  }

  return items
    .map(
      (s) =>
        `#block(breakable: true, below: 3.5pt)[#text(weight: "bold")[${t(s.name)}:] ${(s.keywords ?? []).map(t).join(', ')}${s.level ? ` #text(size: 0.88em, fill: muted-color)[(${t(s.level)})]` : ''}]`
    )
    .join('\n');
}

function renderGrantsItems(items: GrantItem[], tabular: boolean, timeline = false): string {
  if (tabular) {
    const rows = items
      .map((g) => {
        const dates = formatDateRange(g.startDate, g.endDate);
        return `  [#text(size: 0.9em, fill: muted-color)[${dates}]], [#text(weight: "semibold")[${t(g.title)}] #linebreak() #text(size: 0.9em, fill: muted-color)[${t(g.funder)} · ${t(g.role)}${g.grantNumber ? ` · ${t(g.grantNumber)}` : ''}]${g.summary ? ` #linebreak() #text(size: 0.88em)[${breakableText(g.summary)}]` : ''}], [#text(weight: "semibold", fill: accent)[${t(g.amount || '')}]],`;
      })
      .join('\n');
    return `#table(
  columns: (72pt, 1fr, auto),
  stroke: (x: none, y: 0.35pt + accent-border),
  inset: (x: 4pt, y: 4pt),
${rows}
)`;
  }

  return items
    .map((g) => {
      const dates = formatDateRange(g.startDate, g.endDate);
      const detail = `${t(g.funder)} · ${t(g.role)}${g.amount ? ` · ${t(g.amount)}` : ''}${g.grantNumber ? ` (${t(g.grantNumber)})` : ''}`;
      if (timeline) {
        return `#timeline-item(${escapeTypstString(dates || '—')})[
  #text(weight: "bold")[${t(g.title)}]
  #linebreak()
  #text(size: 0.92em, fill: accent)[${detail}]
  ${g.summary ? `#linebreak()\n  #text(size: 0.9em, fill: muted-color)[${breakableText(g.summary)}]` : ''}
]`;
      }
      return `#block(breakable: true, below: 5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "bold")[${t(g.title)}]],
    [#text(size: 0.9em, fill: muted-color)[${dates}]],
  )
  #text(size: 0.92em, fill: accent)[${detail}]
  ${g.summary ? `#linebreak()\n  #text(size: 0.9em, fill: muted-color)[${breakableText(g.summary)}]` : ''}
]`;
    })
    .join('\n');
}

function renderTeachingItems(items: TeachingItem[], tabular: boolean): string {
  if (tabular) {
    const rows = items
      .map((tc) => {
        const course = tc.url ? tLink(tc.url, tc.course) : t(tc.course);
        return `  [#text(size: 0.9em, fill: muted-color)[${t(tc.term)}]], [#text(weight: "semibold")[${course}] — ${t(tc.institution)} (${t(tc.role)})${tc.summary ? `#linebreak() #text(size: 0.88em, fill: muted-color)[${breakableText(tc.summary)}]` : ''}],`;
      })
      .join('\n');
    return `#table(
  columns: (72pt, 1fr),
  stroke: (x: none, y: 0.35pt + accent-border),
  inset: (x: 4pt, y: 4pt),
${rows}
)`;
  }

  return items
    .map((tc) => {
      const course = tc.url ? tLink(tc.url, tc.course) : t(tc.course);
      return `#block(breakable: true, below: 5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "bold")[${course}] — #text(fill: accent)[${t(tc.role)}]],
    [#text(size: 0.9em, fill: muted-color)[${t(tc.term)}]],
  )
  #text(size: 0.92em, fill: muted-color)[${t(tc.institution)}]
  ${tc.summary ? `#linebreak()\n  #text(size: 0.9em)[${breakableText(tc.summary)}]` : ''}
]`;
    })
    .join('\n');
}

function renderTalksItems(items: TalkItem[], timeline = false): string {
  return items
    .map((tk) => {
      const title = tk.url ? tLink(tk.url, tk.title) : t(tk.title);
      const meta = `${t(tk.event)}${tk.location ? ` · ${t(tk.location)}` : ''} (${t(tk.type)})`;
      if (timeline) {
        return `#timeline-item(${escapeTypstString(t(tk.date) || '—')})[
  #text(weight: "bold")[${title}]
  #linebreak()
  #text(size: 0.92em, fill: muted-color)[${meta}]
]`;
      }
      return `#block(breakable: true, below: 4.5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "semibold")[${title}] #text(size: 0.86em, fill: accent)[\\[${t(tk.type)}\\]]],
    [#text(size: 0.9em, fill: muted-color)[${t(tk.date)}]],
  )
  #text(size: 0.92em, fill: muted-color)[${t(tk.event)}${tk.location ? ` · ${t(tk.location)}` : ''}]
]`;
    })
    .join('\n');
}

function renderPatentsItems(items: PatentItem[]): string {
  return items
    .map((pt) => {
      const title = pt.url ? tLink(pt.url, pt.title) : t(pt.title);
      const dateStr = pt.issueDate
        ? `Issued ${t(pt.issueDate)}`
        : pt.filingDate
          ? `Filed ${t(pt.filingDate)}`
          : '';
      return `#block(breakable: true, below: 4.5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "semibold")[${title}] #text(size: 0.88em, fill: accent)[(${t(pt.patentNumber)} · ${t(pt.status)})]],
    [#text(size: 0.9em, fill: muted-color)[${dateStr}]],
  )
  ${pt.inventors?.length ? `#text(size: 0.9em, fill: muted-color)[Inventors: ${pt.inventors.map(t).join(', ')}]` : ''}
]`;
    })
    .join('\n');
}

function renderServiceItems(items: ServiceItem[]): string {
  return items
    .map((sv) => {
      const dates = formatDateRange(sv.startDate, sv.endDate);
      return `#block(breakable: true, below: 3.5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "semibold")[${t(sv.role)}], ${t(sv.organization)}${sv.venue ? ` (${t(sv.venue)})` : ''}],
    [#text(size: 0.9em, fill: muted-color)[${dates}]],
  )
]`;
    })
    .join('\n');
}

function renderAdvisingItems(items: AdvisingItem[], tabular: boolean): string {
  if (tabular) {
    const rows = items
      .map((ad) => {
        const dates = formatDateRange(ad.startDate, ad.endDate);
        return `  [#text(weight: "semibold")[${t(ad.studentName)}] (${t(ad.level)})], [${t(ad.institution)}${ad.thesisTitle ? ` · _${breakableText(ad.thesisTitle)}_` : ''}${ad.currentPlacement ? ` → ${t(ad.currentPlacement)}` : ''}], [#text(size: 0.9em, fill: muted-color)[${dates}]],`;
      })
      .join('\n');
    return `#table(
  columns: (auto, 1fr, auto),
  stroke: (x: none, y: 0.35pt + accent-border),
  inset: (x: 4pt, y: 4pt),
${rows}
)`;
  }

  return items
    .map((ad) => {
      const dates = formatDateRange(ad.startDate, ad.endDate);
      return `#block(breakable: true, below: 4pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "semibold")[${t(ad.studentName)}] #text(fill: accent)[(${t(ad.level)})] — ${t(ad.institution)}],
    [#text(size: 0.9em, fill: muted-color)[${dates}]],
  )
  ${ad.thesisTitle ? `#text(size: 0.9em, style: "italic", fill: muted-color)[${breakableText(ad.thesisTitle)}]` : ''}${ad.currentPlacement ? ` #text(size: 0.9em)[→ ${t(ad.currentPlacement)}]` : ''}
]`;
    })
    .join('\n');
}

function renderAwardsItems(items: AwardItem[]): string {
  return items
    .map(
      (aw) => `#block(breakable: true, below: 3.5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "semibold")[${t(aw.title)}] — #text(fill: muted-color)[${t(aw.awarder)}]],
    [#text(size: 0.9em, fill: muted-color)[${t(aw.date)}]],
  )
  ${aw.summary ? `#text(size: 0.9em)[${breakableText(aw.summary)}]` : ''}
]`
    )
    .join('\n');
}

function renderCertificatesItems(items: CertificateItem[]): string {
  return items
    .map((c) => {
      const name = c.url ? tLink(c.url, c.name) : t(c.name);
      return `#block(breakable: true, below: 3.5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "semibold")[${name}] — #text(fill: muted-color)[${t(c.issuer)}]],
    [#text(size: 0.9em, fill: muted-color)[${t(c.date)}]],
  )
]`;
    })
    .join('\n');
}

function renderVolunteerItems(items: VolunteerItem[], timeline = false): string {
  return items
    .map((v) => {
      const dates = formatDateRange(v.startDate, v.endDate);
      const org = v.url ? tLink(v.url, v.organization) : t(v.organization);
      const bullets = renderBullets(v.highlights);
      if (timeline) {
        return `#timeline-item(${escapeTypstString(dates || '—')})[
  #text(weight: "bold")[${t(v.position)}] — #text(fill: accent)[${org}]
  ${v.summary ? `#linebreak()\n  ${breakableText(v.summary)}` : ''}
  ${bullets ? `\n${bullets}` : ''}
]`;
      }
      return `#block(breakable: true, below: 5pt)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 8pt,
    [#text(weight: "bold")[${t(v.position)}] — #text(fill: accent)[${org}]],
    [#text(size: 0.9em, fill: muted-color)[${dates}]],
  )
  ${v.summary ? `#text(size: 0.92em, fill: muted-color)[${breakableText(v.summary)}]` : ''}
  ${bullets ? `\n${bullets}` : ''}
]`;
    })
    .join('\n');
}

function renderLanguagesItems(items: LanguageItem[], stacked = false): string {
  if (stacked) {
    return items
      .map(
        (l) =>
          `#block(breakable: true, below: 3pt)[#text(weight: "semibold")[${t(l.language)}] #linebreak() #text(size: 0.86em, fill: muted-color)[${t(l.fluency)}]]`
      )
      .join('\n');
  }
  return items
    .map((l) => `#text(weight: "semibold")[${t(l.language)}] #text(fill: muted-color)[(${t(l.fluency)})]`)
    .join('  ·  ');
}

function renderInterestsItems(items: InterestItem[]): string {
  return items
    .map(
      (i) =>
        `#block(breakable: true, below: 3pt)[#text(weight: "semibold")[${t(i.name)}]${i.keywords?.length ? `: #text(fill: muted-color)[${i.keywords.map(t).join(', ')}]` : ''}]`
    )
    .join('\n');
}

function renderReferencesItems(items: ReferenceItem[]): string {
  return items
    .map(
      (r) => `#block(breakable: true, below: 4pt)[
  #text(weight: "semibold")[${t(r.name)}]${r.affiliation ? ` — ${t(r.affiliation)}` : ''}${r.email ? ` · ${tLink(`mailto:${r.email.trim()}`, r.email.trim())}` : ''}
  ${r.reference?.trim() ? `#linebreak()\n  #text(size: 0.9em, style: "italic", fill: muted-color)[${breakableText(r.reference)}]` : ''}
]`
    )
    .join('\n');
}

interface SectionRenderOpts {
  archetype: TemplateArchetype;
  skillStyle?: 'inline' | 'table' | 'sidebar' | 'pills';
  stackedLanguages?: boolean;
  compact?: boolean;
  timeline?: boolean;
  academic?: boolean;
}

function renderSectionBody(
  key: SectionKey,
  profile: CareerProfile,
  opts: SectionRenderOpts
): string {
  switch (key) {
    case 'basics':
      return profile.basics?.summary?.trim()
        ? `#block(breakable: true)[${breakableText(profile.basics.summary)}]`
        : '';
    case 'work':
      return renderWorkItems(
        profile.work,
        opts.timeline
          ? 'timeline'
          : opts.compact
            ? 'compact'
            : opts.archetype === 'tech-ats'
              ? 'ats'
              : 'standard'
      );
    case 'education':
      return renderEducationItems(
        profile.education,
        opts.timeline ? 'timeline' : opts.compact ? 'compact' : 'standard'
      );
    case 'publications':
      return renderPublicationsItems(profile.publications, Boolean(opts.academic));
    case 'projects':
      return renderProjectsItems(
        profile.projects,
        opts.timeline ? 'timeline' : opts.compact ? 'compact' : 'standard'
      );
    case 'skills':
      return renderSkillsItems(profile.skills, opts.skillStyle ?? 'inline');
    case 'grants':
      return renderGrantsItems(profile.grants, Boolean(opts.academic), Boolean(opts.timeline));
    case 'teaching':
      return renderTeachingItems(profile.teaching, Boolean(opts.academic));
    case 'talks':
      return renderTalksItems(profile.talks, Boolean(opts.timeline));
    case 'patents':
      return renderPatentsItems(profile.patents);
    case 'service':
      return renderServiceItems(profile.service);
    case 'advising':
      return renderAdvisingItems(profile.advising, Boolean(opts.academic));
    case 'awards':
      return renderAwardsItems(profile.awards);
    case 'certificates':
      return renderCertificatesItems(profile.certificates);
    case 'volunteer':
      return renderVolunteerItems(profile.volunteer, Boolean(opts.timeline));
    case 'languages':
      return renderLanguagesItems(profile.languages, Boolean(opts.stackedLanguages));
    case 'interests':
      return renderInterestsItems(profile.interests);
    case 'references':
      return renderReferencesItems(profile.references);
  }
}

// ---------------------------------------------------------------------------
// 10 Genuinely Distinct Typst Archetype Renderers
// ---------------------------------------------------------------------------

function renderClassicSingle(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('classic-single', profile, nt, locale);

  const sectionFn = `
#let classic-section(title, body) = {
  v(section-gap)
  block(breakable: false)[
    #text(font: heading-font, size: 1.08em, weight: "bold", fill: accent, tracking: 0.08em)[#upper(title)]
    #v(-5pt)
    #line(length: 100%, stroke: 0.8pt + accent)
  ]
  v(4pt)
  body
}
`;

  const header = `
#align(center)[
  #text(font: heading-font, size: 2.05em, weight: "bold", fill: body-color)[${t(b.name)}]
  ${b.nativeName?.trim() ? `#h(6pt)#text(size: 1.25em, fill: muted-color)[(${t(b.nativeName)})]` : ''}
  ${b.pronouns?.trim() ? `#h(5pt)#text(size: 0.85em, fill: muted-color)[${t(b.pronouns)}]` : ''}
  ${b.label?.trim() ? `#linebreak()\n  #text(size: 1.05em, style: "italic", fill: accent)[${t(b.label)}]` : ''}
  ${contacts.length > 0 ? `#v(4pt)\n  #text(size: 0.88em, fill: muted-color)[${contacts.join('  •  ')}]` : ''}
]
#v(4pt)
#line(length: 100%, stroke: 1.4pt + accent)
#v(-6pt)
#line(length: 100%, stroke: 0.4pt + accent-border)
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, { archetype: 'classic-single' });
      return `#classic-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${sectionFn}${header}\n${sections}\n`;
}

function renderModernSidebar(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('modern-sidebar', profile, nt, locale);

  const sidebarKeys = new Set<SectionKey>([
    'skills',
    'languages',
    'certificates',
    'awards',
    'interests',
  ]);

  const leftSections = nt.orderedSections
    .filter((k) => sidebarKeys.has(k) && sectionHasContent(profile, k))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'modern-sidebar',
        skillStyle: 'sidebar',
        stackedLanguages: true,
        compact: true,
      });
      return `#sidebar-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  const rightSections = nt.orderedSections
    .filter((k) => !sidebarKeys.has(k) && sectionHasContent(profile, k))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, { archetype: 'modern-sidebar' });
      return `#main-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  const helpers = `
#let sidebar-section(title, body) = {
  v(calc.max(6pt, section-gap * 0.85))
  text(font: heading-font, size: 0.92em, weight: "bold", fill: accent, tracking: 0.09em)[#upper(title)]
  v(-4pt)
  line(length: 100%, stroke: 0.6pt + accent-border)
  v(4pt)
  body
}
#let main-section(title, body) = {
  v(section-gap)
  grid(
    columns: (auto, 1fr),
    column-gutter: 8pt,
    align: horizon,
    text(font: heading-font, size: 1.06em, weight: "bold", fill: accent, tracking: 0.05em)[#upper(title)],
    line(length: 100%, stroke: 0.7pt + accent-border),
  )
  v(4pt)
  body
}
`;

  const layout = `
#grid(
  columns: (30%, 1fr),
  column-gutter: 16pt,
  [
    #block(width: 100%, fill: accent-tint, stroke: (right: 2pt + accent), inset: 12pt, radius: 4pt)[
      #text(font: heading-font, size: 1.55em, weight: "bold", fill: accent)[${t(b.name)}]
      ${b.nativeName?.trim() ? `#linebreak()\n      #text(size: 1.05em, fill: muted-color)[${t(b.nativeName)}]` : ''}
      ${b.label?.trim() ? `#v(3pt)\n      #text(size: 0.92em, weight: "medium", fill: body-color)[${t(b.label)}]` : ''}
      #v(8pt)
      #line(length: 100%, stroke: 0.7pt + accent-border)
      #v(6pt)
      #text(size: 0.85em, fill: body-color)[
        ${contacts.map((c) => `#block(below: 3pt)[${c}]`).join('\n        ')}
      ]
      ${leftSections}
    ]
  ],
  [
    ${rightSections}
  ],
)
`;

  return `${preamble}${helpers}${layout}\n`;
}

function renderAcademicCv(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('academic-cv', profile, nt, locale);

  const helpers = `
#let cv-section(title, body) = {
  v(section-gap)
  block(breakable: false)[
    #text(font: heading-font, size: 1.12em, weight: "bold", fill: accent)[#title]
    #v(-4pt)
    #line(length: 100%, stroke: 0.9pt + accent)
  ]
  v(5pt)
  body
}
`;

  const header = `
#grid(
  columns: (1fr, auto),
  column-gutter: 12pt,
  [
    #text(font: heading-font, size: 1.95em, weight: "bold", fill: body-color)[${t(b.name)}]
    ${b.nativeName?.trim() ? `#h(6pt)#text(size: 1.15em, fill: muted-color)[${t(b.nativeName)}]` : ''}
    ${b.label?.trim() ? `#linebreak()\n    #text(size: 1.02em, fill: accent)[${t(b.label)}]` : ''}
  ],
  [
    #align(right)[
      #text(size: 0.86em, fill: muted-color)[
        ${contacts.slice(0, 4).join(' #linebreak() ')}
      ]
    ]
  ],
)
${contacts.length > 4 ? `#v(2pt)\n#text(size: 0.84em, fill: muted-color)[${contacts.slice(4).join('  ·  ')}]` : ''}
#v(4pt)
#line(length: 100%, stroke: 1.2pt + accent)
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'academic-cv',
        academic: true,
        skillStyle: 'table',
      });
      return `#cv-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}\n${sections}\n`;
}

function renderSwissGrid(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('swiss-grid', profile, nt, locale);

  const helpers = `
#let swiss-row(label, body) = {
  v(calc.max(6pt, section-gap * 0.85))
  line(length: 100%, stroke: 0.45pt + accent-border)
  v(6pt)
  grid(
    columns: (24%, 1fr),
    column-gutter: 14pt,
    [
      #box(width: 14pt, height: 2pt, fill: accent)
      #linebreak()
      #text(font: heading-font, size: 0.88em, weight: "bold", fill: accent, tracking: 0.1em)[#upper(label)]
    ],
    body,
  )
}
`;

  const header = `
#rect(width: 42pt, height: 4pt, fill: accent)
#v(6pt)
#grid(
  columns: (24%, 1fr),
  column-gutter: 14pt,
  [
    #text(size: 0.82em, weight: "semibold", fill: muted-color, tracking: 0.08em)[CURRICULUM VITAE]
    ${b.pronouns?.trim() ? `#linebreak()\n    #text(size: 0.82em, fill: muted-color)[${t(b.pronouns)}]` : ''}
  ],
  [
    #text(font: heading-font, size: 2.15em, weight: "bold", fill: body-color)[${t(b.name)}]
    ${b.nativeName?.trim() ? `#h(8pt)#text(size: 1.2em, fill: muted-color)[${t(b.nativeName)}]` : ''}
    ${b.label?.trim() ? `#linebreak()\n    #text(size: 1.04em, weight: "medium", fill: accent)[${t(b.label)}]` : ''}
    ${contacts.length > 0 ? `#v(5pt)\n    #text(size: 0.86em, fill: muted-color)[${contacts.join('  /  ')}]` : ''}
  ],
)
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'swiss-grid',
        skillStyle: 'table',
      });
      return `#swiss-row(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}\n${sections}\n`;
}

function renderExecutiveSerif(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('executive-serif', profile, nt, locale);

  const metricRoles = profile.work?.length ?? 0;
  const metricResearch = (profile.publications?.length ?? 0) + (profile.patents?.length ?? 0);
  const metricInitiatives = (profile.projects?.length ?? 0) + (profile.grants?.length ?? 0);
  const metricCredentials = (profile.awards?.length ?? 0) + (profile.languages?.length ?? 0);

  const helpers = `
#let exec-section(title, body) = {
  v(section-gap)
  block(breakable: false)[
    #text(font: heading-font, size: 1.12em, weight: "bold", fill: accent, tracking: 0.06em)[#upper(title)]
    #v(-4pt)
    #line(length: 100%, stroke: 0.6pt + accent-border)
  ]
  v(5pt)
  body
}
#let metric-card(value, caption) = {
  block(
    width: 100%,
    fill: accent-tint,
    stroke: 0.5pt + accent-border,
    inset: (x: 8pt, y: 6pt),
    radius: 2pt,
  )[
    #align(center)[
      #text(font: heading-font, size: 1.35em, weight: "bold", fill: accent)[#value]
      #linebreak()
      #text(size: 0.78em, fill: muted-color, tracking: 0.06em)[#upper(caption)]
    ]
  ]
}
`;

  const header = `
#line(length: 100%, stroke: 2pt + accent)
#v(6pt)
#grid(
  columns: (1fr, auto),
  column-gutter: 12pt,
  [
    #text(font: heading-font, size: 2.1em, weight: "bold", fill: body-color)[${t(b.name)}]
    ${b.nativeName?.trim() ? `#h(6pt)#text(size: 1.15em, fill: muted-color)[${t(b.nativeName)}]` : ''}
    ${b.label?.trim() ? `#linebreak()\n    #text(size: 1.06em, style: "italic", fill: accent)[${t(b.label)}]` : ''}
  ],
  [
    #align(right)[
      #text(size: 0.86em, fill: muted-color)[${contacts.slice(0, 3).join(' #linebreak() ')}]
    ]
  ],
)
#v(4pt)
#line(length: 100%, stroke: 0.6pt + accent-border)
`;

  const summaryCallout = b.summary?.trim()
    ? `
#v(8pt)
#block(
  width: 100%,
  fill: accent-tint,
  stroke: (left: 3pt + accent, rest: 0.5pt + accent-border),
  inset: 10pt,
  radius: 2pt,
)[
  #text(font: heading-font, size: 0.86em, weight: "bold", fill: accent, tracking: 0.08em)[#upper(${escapeTypstString(getSectionHeading(locale, 'basics'))})]
  #v(2pt)
  #text(size: 0.98em)[${breakableText(b.summary)}]
]
`
    : '';

  const metricsStrip = `
#v(6pt)
#grid(
  columns: (1fr, 1fr, 1fr, 1fr),
  column-gutter: 8pt,
  metric-card("${metricRoles}", "Leadership Roles"),
  metric-card("${metricResearch}", "Papers & Patents"),
  metric-card("${metricInitiatives}", "Projects & Grants"),
  metric-card("${metricCredentials}", "Honors & Languages"),
)
`;

  const sections = nt.orderedSections
    .filter((key) => key !== 'basics' && sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'executive-serif',
        skillStyle: 'inline',
      });
      return `#exec-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}${summaryCallout}${metricsStrip}\n${sections}\n`;
}

function renderTechAts(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, false);
  const preamble = buildCommonPreamble('tech-ats', profile, nt, locale);

  const helpers = `
#let ats-section(title, body) = {
  v(section-gap)
  block(breakable: false)[
    #text(font: heading-font, size: 1.02em, weight: "bold", fill: accent)[#upper(title)]
    #v(-5pt)
    #line(length: 100%, stroke: 0.75pt + body-color)
  ]
  v(3pt)
  body
}
`;

  const header = `
#text(font: heading-font, size: 1.85em, weight: "bold", fill: body-color)[${t(b.name)}]${b.nativeName?.trim() ? ` #text(size: 1.1em, fill: muted-color)[(${t(b.nativeName)})]` : ''}
${b.label?.trim() ? `#linebreak()\n#text(size: 1.0em, weight: "medium", fill: accent)[${t(b.label)}]` : ''}
${contacts.length > 0 ? `#linebreak()\n#text(size: 0.88em, fill: muted-color)[${contacts.join('  |  ')}]` : ''}
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'tech-ats',
        skillStyle: 'table',
      });
      return `#ats-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}\n${sections}\n`;
}

function renderCompactDense(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('compact-dense', profile, nt, locale);

  const primaryZoneKeys = new Set<SectionKey>([
    'basics',
    'work',
    'projects',
    'publications',
    'grants',
    'teaching',
    'volunteer',
  ]);

  const leftZone = nt.orderedSections
    .filter((k) => primaryZoneKeys.has(k) && sectionHasContent(profile, k))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'compact-dense',
        compact: true,
        skillStyle: 'inline',
      });
      return `#dense-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  const rightZone = nt.orderedSections
    .filter((k) => !primaryZoneKeys.has(k) && sectionHasContent(profile, k))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'compact-dense',
        compact: true,
        skillStyle: 'pills',
        stackedLanguages: true,
      });
      return `#dense-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  const helpers = `
#let dense-section(title, body) = {
  v(calc.max(5pt, section-gap))
  block(breakable: false)[
    #text(font: heading-font, size: 0.96em, weight: "bold", fill: accent, tracking: 0.06em)[#upper(title)]
    #v(-4.5pt)
    #line(length: 100%, stroke: 0.6pt + accent)
  ]
  v(3pt)
  body
}
`;

  const header = `
#grid(
  columns: (auto, 1fr),
  column-gutter: 10pt,
  align: bottom,
  [
    #text(font: heading-font, size: 1.65em, weight: "bold", fill: body-color)[${t(b.name)}]
    ${b.label?.trim() ? `#h(6pt)#text(size: 0.94em, fill: accent)[${t(b.label)}]` : ''}
  ],
  [
    #align(right)[
      #text(size: 0.82em, fill: muted-color)[${contacts.join('  ·  ')}]
    ]
  ],
)
#v(2pt)
#line(length: 100%, stroke: 1.1pt + accent)
`;

  const body = `
#grid(
  columns: (1.58fr, 1fr),
  column-gutter: 12pt,
  [
    ${leftZone}
  ],
  [
    ${rightZone}
  ],
)
`;

  return `${preamble}${helpers}${header}${body}\n`;
}

function renderSplitHeader(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('split-header', profile, nt, locale);

  const helpers = `
#let split-section(title, body) = {
  v(section-gap)
  block(breakable: false)[
    #box(fill: accent-tint, stroke: (left: 2.5pt + accent), inset: (x: 7pt, y: 3pt), radius: (right: 2pt))[
      #text(font: heading-font, size: 0.98em, weight: "bold", fill: accent, tracking: 0.06em)[#upper(title)]
    ]
  ]
  v(4pt)
  body
}
`;

  const bannerContacts = contacts
    .map((c) => `#text(fill: rgb("#f8fafc"), size: 0.86em)[${c}]`)
    .join(' #linebreak() ');

  const header = `
#block(
  width: 100%,
  fill: accent,
  inset: (x: 16pt, y: 14pt),
  radius: 3pt,
)[
  #show link: it => text(fill: rgb("#e2e8f0"))[#it]
  #grid(
    columns: (1.45fr, 1fr),
    column-gutter: 14pt,
    align: horizon,
    [
      #text(font: heading-font, size: 2.0em, weight: "bold", fill: white)[${t(b.name)}]
      ${b.nativeName?.trim() ? `#h(6pt)#text(size: 1.15em, fill: rgb("#e2e8f0"))[${t(b.nativeName)}]` : ''}
      ${b.label?.trim() ? `#v(3pt)\n      #text(size: 1.0em, fill: rgb("#f1f5f9"))[${t(b.label)}]` : ''}
      ${b.pronouns?.trim() ? `#v(2pt)\n      #text(size: 0.82em, fill: rgb("#cbd5e1"))[${t(b.pronouns)}]` : ''}
    ],
    [
      #align(right)[
        ${bannerContacts}
      ]
    ],
  )
]
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'split-header',
        skillStyle: 'pills',
      });
      return `#split-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}\n${sections}\n`;
}

function renderTimelineNarrative(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('timeline-narrative', profile, nt, locale);

  const timelineSections = new Set<SectionKey>([
    'work',
    'education',
    'projects',
    'grants',
    'talks',
    'volunteer',
  ]);

  const helpers = `
#let timeline-section(title, body) = {
  v(section-gap)
  block(breakable: false)[
    #grid(
      columns: (auto, 1fr),
      column-gutter: 8pt,
      align: horizon,
      [#circle(radius: 3.5pt, fill: accent)],
      [#text(font: heading-font, size: 1.08em, weight: "bold", fill: accent, tracking: 0.05em)[#upper(title)]],
    )
  ]
  v(4pt)
  body
}
#let timeline-item(date-label, content) = {
  block(breakable: true, below: 6pt)[
    #grid(
      columns: (68pt, 14pt, 1fr),
      column-gutter: 6pt,
      [
        #align(right, text(size: 0.84em, weight: "medium", fill: muted-color)[#date-label])
      ],
      [
        #align(center)[
          #v(2pt)
          #circle(radius: 3pt, fill: accent, stroke: 1.2pt + accent-tint)
          #v(-1pt)
          #rect(width: 1.2pt, height: 22pt, fill: accent-border)
        ]
      ],
      [
        #block(
          width: 100%,
          stroke: (left: 0.6pt + accent-border),
          inset: (left: 8pt, y: 1pt),
        )[#content]
      ],
    )
  ]
}
`;

  const header = `
#block(
  width: 100%,
  stroke: (left: 3.5pt + accent),
  inset: (left: 12pt, y: 4pt),
)[
  #text(font: heading-font, size: 2.0em, weight: "bold", fill: body-color)[${t(b.name)}]
  ${b.nativeName?.trim() ? `#h(6pt)#text(size: 1.15em, fill: muted-color)[${t(b.nativeName)}]` : ''}
  ${b.label?.trim() ? `#linebreak()\n  #text(size: 1.02em, fill: accent)[${t(b.label)}]` : ''}
  ${contacts.length > 0 ? `#v(4pt)\n  #text(size: 0.86em, fill: muted-color)[${contacts.join('  •  ')}]` : ''}
]
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const heading = getSectionHeading(locale, key);
      const body = renderSectionBody(key, profile, {
        archetype: 'timeline-narrative',
        timeline: timelineSections.has(key),
        skillStyle: 'pills',
      });
      return `#timeline-section(${escapeTypstString(heading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}\n${sections}\n`;
}

function renderCjkBilingual(
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const b = profile.basics;
  const contacts = buildContactParts(profile, nt.showIcons);
  const preamble = buildCommonPreamble('cjk-bilingual', profile, nt, locale);

  const primaryName =
    locale !== 'en' && b.nativeName?.trim() ? b.nativeName.trim() : b.name;
  const secondaryName =
    locale !== 'en' && b.nativeName?.trim() && b.name !== b.nativeName
      ? b.name
      : b.nativeName?.trim() && b.nativeName !== b.name
        ? b.nativeName
        : '';

  const helpers = `
#let cjk-section(primary-title, secondary-title, body) = {
  v(section-gap)
  block(breakable: false)[
    #box(width: 3pt, height: 10.5pt, fill: accent, baseline: 1.5pt)
    #h(6pt)
    #text(font: heading-font, size: 1.08em, weight: "bold", fill: body-color)[#primary-title]
    #if secondary-title != "" [
      #h(6pt)
      #text(size: 0.84em, weight: "medium", fill: muted-color, tracking: 0.08em)[#upper(secondary-title)]
    ]
    #v(-3pt)
    #line(length: 100%, stroke: 0.5pt + accent-border)
  ]
  v(5pt)
  body
}
`;

  const header = `
#block(
  width: 100%,
  fill: accent-tint,
  stroke: (top: 2.5pt + accent, bottom: 0.6pt + accent-border),
  inset: (x: 12pt, y: 10pt),
)[
  #grid(
    columns: (1fr, auto),
    column-gutter: 12pt,
    align: horizon,
    [
      #text(font: heading-font, size: 2.0em, weight: "bold", fill: body-color)[${t(primaryName)}]
      ${secondaryName ? `#h(8pt)#text(size: 1.15em, fill: accent)[${t(secondaryName)}]` : ''}
      ${b.label?.trim() ? `#v(3pt)\n      #text(size: 0.98em, fill: muted-color)[${t(b.label)}]` : ''}
    ],
    [
      #align(right)[
        #text(size: 0.85em, fill: body-color)[
          ${contacts.slice(0, 4).join(' #linebreak() ')}
        ]
      ]
    ],
  )
  ${contacts.length > 4 ? `#v(4pt)\n  #text(size: 0.82em, fill: muted-color)[${contacts.slice(4).join('  ·  ')}]` : ''}
]
`;

  const sections = nt.orderedSections
    .filter((key) => sectionHasContent(profile, key))
    .map((key) => {
      const primaryHeading = getSectionHeading(locale, key);
      const secondaryHeading = locale !== 'en' ? getSectionHeading('en', key) : '';
      const body = renderSectionBody(key, profile, {
        archetype: 'cjk-bilingual',
        skillStyle: 'table',
      });
      return `#cjk-section(${escapeTypstString(primaryHeading)}, ${escapeTypstString(secondaryHeading)})[\n${body}\n]`;
    })
    .join('\n');

  return `${preamble}${helpers}${header}\n${sections}\n`;
}

// ---------------------------------------------------------------------------
// Custom Template Safe Injection
// ---------------------------------------------------------------------------

/**
 * Serialize any JSON-compatible JS value into a safe Typst literal expression.
 * Avoids `json(...)` / `read(...)` calls so custom templates remain 100% sandboxed.
 */
function toTypstLiteral(value: unknown): string {
  if (value === null || value === undefined) return 'none';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '0';
  if (typeof value === 'string') return escapeTypstString(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '()';
    if (value.length === 1) return `(${toTypstLiteral(value[0])},)`;
    return `(${value.map(toTypstLiteral).join(', ')})`;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).filter(
      ([, v]) => v !== undefined
    );
    if (entries.length === 0) return '(:)';
    const pairs = entries.map(([k, v]) => `${escapeTypstString(k)}: ${toTypstLiteral(v)}`);
    return `(${pairs.join(', ')})`;
  }
  return 'none';
}

function renderCustomTypstTemplate(
  customSource: string,
  profile: CareerProfile,
  nt: NormalizedTokens,
  locale: LocaleCode
): string {
  const sanitized = sanitizeTemplateSource('typst', customSource);
  if (!sanitized.safe) {
    const reasons = sanitized.findings
      .filter((f) => f.severity === 'error')
      .map((f) => `[${f.code}] ${f.message}`)
      .join('; ');
    throw new Error(`Unsafe custom Typst template rejected: ${reasons}`);
  }

  // Strip private compensation before injecting into custom template bindings
  const safeProfile: CareerProfile = {
    ...profile,
    work: (profile.work ?? []).map(({ compensation: _omit, ...rest }) => rest),
  };

  const headingsMap: Record<string, string> = {};
  for (const key of DEFAULT_SECTION_ORDER) {
    headingsMap[key] = getSectionHeading(locale, key);
  }

  const injectedBindings = `// VibeFolio Injected Bindings (Custom Template)
#let profile = ${toTypstLiteral(safeProfile)}
#let profile_json = ${escapeTypstString(JSON.stringify(safeProfile))}
#let tokens = ${toTypstLiteral({
    fontFamily: nt.fontFamily,
    headingFont: nt.headingFont,
    accentColor: nt.accentHex,
    textColor: nt.textHex,
    pageSize: nt.pageSize,
    marginPreset: nt.marginPreset,
    fontSizePt: nt.fontSizePt,
    lineHeight: nt.lineHeight,
    sectionSpacingPt: nt.sectionSpacingPt,
    showIcons: nt.showIcons,
    locale,
  })}
#let headings = ${toTypstLiteral(headingsMap)}
#let accent = rgb(${escapeTypstString(nt.accentHex)})
#let body-color = rgb(${escapeTypstString(nt.textHex)})
`;

  // Also expand optional simple mustache tokens safely if authored in customSource
  const expandedUserSource = sanitized.sanitizedSource
    .replace(/\{\{\s*name\s*\}\}/g, t(profile.basics?.name))
    .replace(/\{\{\s*nativeName\s*\}\}/g, t(profile.basics?.nativeName))
    .replace(/\{\{\s*label\s*\}\}/g, t(profile.basics?.label))
    .replace(/\{\{\s*email\s*\}\}/g, t(profile.basics?.email))
    .replace(/\{\{\s*summary\s*\}\}/g, breakableText(profile.basics?.summary ?? ''))
    .replace(/\{\{\s*accentColor\s*\}\}/g, nt.accentHex)
    .replace(/\{\{\s*textColor\s*\}\}/g, nt.textHex);

  return `${injectedBindings}\n${expandedUserSource}\n`;
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------

/**
 * Render deterministic, escaped Typst source code for any of the 10 built-in archetypes
 * or a sanitized user-authored custom Typst template.
 */
export function renderTypstSource(
  templateId: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode,
  customSource?: string
): string {
  const tpl = getTypstTemplate(templateId);
  const nt = normalizeTokens(tokens, profile, locale, tpl.archetype);

  if (customSource !== undefined && customSource.trim().length > 0) {
    return renderCustomTypstTemplate(customSource, profile, nt, locale);
  }

  switch (tpl.archetype) {
    case 'classic-single':
      return renderClassicSingle(profile, nt, locale);
    case 'modern-sidebar':
      return renderModernSidebar(profile, nt, locale);
    case 'academic-cv':
      return renderAcademicCv(profile, nt, locale);
    case 'swiss-grid':
      return renderSwissGrid(profile, nt, locale);
    case 'executive-serif':
      return renderExecutiveSerif(profile, nt, locale);
    case 'tech-ats':
      return renderTechAts(profile, nt, locale);
    case 'compact-dense':
      return renderCompactDense(profile, nt, locale);
    case 'split-header':
      return renderSplitHeader(profile, nt, locale);
    case 'timeline-narrative':
      return renderTimelineNarrative(profile, nt, locale);
    case 'cjk-bilingual':
      return renderCjkBilingual(profile, nt, locale);
  }
}
