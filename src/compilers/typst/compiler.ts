import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_SECTION_ORDER,
  type CareerProfile,
  type CompileResult,
  type DesignTokens,
  type LocaleCode,
  type SectionKey,
  type TemplateArchetype,
} from '../../types/career';
import { getSectionHeading, profileNeedsCjk } from '../../lib/locales';
import { sanitizeTemplateSource } from '../../lib/texSanitizer';
import { fetchWithCache } from '../cache';
import { getTypstTemplate, renderTypstSource } from './templates';

// ---------------------------------------------------------------------------
// CDN Asset Configuration (CORS-enabled public CDNs cached in OPFS/IndexedDB)
// ---------------------------------------------------------------------------

export const TYPST_CDN_ASSETS = {
  compilerVersion: '0.7.0-rc2',
  compilerWrapperUrl:
    'https://cdn.jsdelivr.net/npm/@myriaddreamin/typst-ts-web-compiler@0.7.0-rc2/pkg/typst_ts_web_compiler.mjs',
  compilerWasmUrl:
    'https://cdn.jsdelivr.net/npm/@myriaddreamin/typst-ts-web-compiler@0.7.0-rc2/pkg/typst_ts_web_compiler_bg.wasm',
  cjkFontUrls: {
    'zh-Hans':
      'https://cdn.jsdelivr.net/gh/typst/typst-dev-assets@v0.13.1/files/fonts/NotoSerifCJKsc-Regular.otf',
    'zh-Hant':
      'https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Sans/SubsetOTF/TC/NotoSansTC-Regular.otf',
    ja: 'https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Sans/SubsetOTF/JP/NotoSansJP-Regular.otf',
    ko: 'https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Sans/SubsetOTF/KR/NotoSansKR-Regular.otf',
  },
} as const;

const COMPILE_TIMEOUT_MS = 20_000;

interface ActiveCompilerState {
  compiler: {
    reset: () => Promise<void>;
    resetShadow: () => void;
    addSource: (path: string, source: string) => void;
    compile: (opts: {
      mainFilePath: string;
      format?: number;
      diagnostics?: 'none' | 'unix' | 'full';
    }) => Promise<{ result?: Uint8Array; diagnostics?: Array<string | { message?: string }> }>;
  };
  hasCjkFonts: boolean;
  loadedLocales: Set<string>;
}

let activeCompiler: ActiveCompilerState | null = null;
let compileQueue: Promise<unknown> = Promise.resolve();

/**
 * Reset the cached in-browser Typst WASM compiler instance.
 */
export function resetTypstCompiler(): void {
  activeCompiler = null;
}

function isBrowserWasmCapable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof fetch === 'function' &&
    // Avoid attempting live CDN WASM loads inside jsdom unit test environments
    !(typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || ''))
  );
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function loadCompilerWrapperFromCdn(): Promise<{
  wrapper: unknown;
  cacheHit: boolean;
}> {
  const { data, cacheHit } = await fetchWithCache(TYPST_CDN_ASSETS.compilerWrapperUrl, {
    cacheKey: `typst-wrapper@${TYPST_CDN_ASSETS.compilerVersion}`,
    contentType: 'text/javascript',
  });

  if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const blob = new Blob([data as unknown as BlobPart], { type: 'text/javascript' });
    const blobUrl = URL.createObjectURL(blob);
    try {
      const mod = await import(/* @vite-ignore */ blobUrl);
      return { wrapper: mod, cacheHit };
    } catch {
      // Fallback to direct CDN ESM import if CSP disallows blob: module imports
    } finally {
      URL.revokeObjectURL(blobUrl);
    }
  }

  const mod = await import(/* @vite-ignore */ TYPST_CDN_ASSETS.compilerWrapperUrl);
  return { wrapper: mod, cacheHit };
}

async function ensureTypstCompiler(
  needsCjk: boolean,
  locale: LocaleCode
): Promise<{
  state: ActiveCompilerState;
  cacheHit: boolean;
  warnings: string[];
}> {
  const warnings: string[] = [];

  if (
    activeCompiler &&
    (!needsCjk || (activeCompiler.hasCjkFonts && activeCompiler.loadedLocales.has(locale)))
  ) {
    return { state: activeCompiler, cacheHit: true, warnings };
  }

  const [{ createTypstCompiler, loadFonts }, wasmFetch, wrapperRes] = await Promise.all([
    import('@myriaddreamin/typst.ts'),
    fetchWithCache(TYPST_CDN_ASSETS.compilerWasmUrl, {
      cacheKey: `typst-wasm@${TYPST_CDN_ASSETS.compilerVersion}`,
      contentType: 'application/wasm',
    }),
    loadCompilerWrapperFromCdn(),
  ]);

  let allCacheHits = wasmFetch.cacheHit && wrapperRes.cacheHit;

  const extraFontBuffers: Uint8Array[] = [];
  if (needsCjk) {
    const localeCjkUrl =
      locale === 'zh-Hant'
        ? TYPST_CDN_ASSETS.cjkFontUrls['zh-Hant']
        : locale === 'ja'
          ? TYPST_CDN_ASSETS.cjkFontUrls.ja
          : locale === 'ko'
            ? TYPST_CDN_ASSETS.cjkFontUrls.ko
            : null;
    if (localeCjkUrl) {
      try {
        const fontRes = await fetchWithCache(localeCjkUrl, {
          cacheKey: `typst-cjk-font:${locale}`,
          timeoutMs: 15_000,
        });
        extraFontBuffers.push(fontRes.data);
        allCacheHits = allCacheHits && fontRes.cacheHit;
      } catch (err) {
        warnings.push(
          `Optional ${locale} CJK font fetch skipped (${err instanceof Error ? err.message : String(err)}); using base CJK serif fallback.`
        );
      }
    }
  }

  const cachedFontFetcher: typeof fetch = async (input) => {
    const url =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const res = await fetchWithCache(url, { timeoutMs: 20_000 });
    allCacheHits = allCacheHits && res.cacheHit;
    return new Response(res.data as unknown as BodyInit, {
      status: 200,
      headers: { 'content-type': res.contentType || 'application/octet-stream' },
    });
  };

  const compiler = createTypstCompiler();
  await compiler.init({
    getWrapper: async () => wrapperRes.wrapper,
    getModule: async () => wasmFetch.data.slice().buffer,
    beforeBuild: [
      loadFonts(extraFontBuffers, {
        assets: needsCjk ? ['text', 'cjk'] : ['text'],
        fetcher: cachedFontFetcher,
      }),
    ],
  });

  const loadedLocales = new Set<string>(['en']);
  if (needsCjk) {
    loadedLocales.add('zh-Hans');
    loadedLocales.add(locale);
  }

  activeCompiler = {
    compiler: compiler as unknown as ActiveCompilerState['compiler'],
    hasCjkFonts: needsCjk,
    loadedLocales,
  };

  return { state: activeCompiler, cacheHit: allCacheHits, warnings };
}

// ---------------------------------------------------------------------------
// Deterministic Multi-Page SVG Fallback Preview Generator
// ---------------------------------------------------------------------------

function escapeXml(raw: string | undefined | null): string {
  if (!raw) return '';
  return String(raw)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHex(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  return fallback;
}

function tintHex(hex: string, ratio: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mr = Math.round(r * ratio + 255 * (1 - ratio));
  const mg = Math.round(g * ratio + 255 * (1 - ratio));
  const mb = Math.round(b * ratio + 255 * (1 - ratio));
  return `#${mr.toString(16).padStart(2, '0')}${mg.toString(16).padStart(2, '0')}${mb.toString(16).padStart(2, '0')}`;
}

function resolveSvgFontStack(
  family: DesignTokens['fontFamily'] | DesignTokens['headingFont'],
  needsCjk: boolean
): string {
  const cjk = "'Noto Sans CJK SC', 'Noto Sans TC', 'Noto Sans JP', 'PingFang TC', 'Microsoft YaHei', ";
  switch (family) {
    case 'georgia':
    case 'source-serif':
    case 'newsreader':
      return `${needsCjk ? cjk : ''}Georgia, 'Times New Roman', serif`;
    case 'jetbrains':
      return `'JetBrains Mono', ui-monospace, SFMono-Regular, monospace`;
    case 'noto-cjk':
      return `${cjk}system-ui, -apple-system, sans-serif`;
    case 'inter':
    default:
      return `${needsCjk ? cjk : ''}Inter, system-ui, -apple-system, sans-serif`;
  }
}

function wrapTextLines(text: string, maxCharsPerLine: number): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const lines: string[] = [];
  let current = '';
  let currentWidth = 0;

  const charWidth = (ch: string): number =>
    /[\u3000-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/.test(ch) ? 1.85 : 1;

  const tokens = cleaned.split(/(\s+)/);
  for (const tok of tokens) {
    if (!tok) continue;
    let tokWidth = 0;
    for (const ch of tok) tokWidth += charWidth(ch);

    if (tokWidth > maxCharsPerLine) {
      // Force-break ultra-long unbreakable URLs or CJK strings
      for (const ch of tok) {
        const cw = charWidth(ch);
        if (currentWidth + cw > maxCharsPerLine && current) {
          lines.push(current.trimEnd());
          current = ch;
          currentWidth = cw;
        } else {
          current += ch;
          currentWidth += cw;
        }
      }
      continue;
    }

    if (currentWidth + tokWidth > maxCharsPerLine && current.trim()) {
      lines.push(current.trimEnd());
      current = tok.trimStart();
      currentWidth = 0;
      for (const ch of current) currentWidth += charWidth(ch);
    } else {
      current += tok;
      currentWidth += tokWidth;
    }
  }
  if (current.trim()) lines.push(current.trimEnd());
  return lines;
}

interface FallbackEntry {
  title: string;
  subtitle?: string;
  date?: string;
  lines: string[];
}

function extractSectionEntries(profile: CareerProfile, key: SectionKey): FallbackEntry[] {
  switch (key) {
    case 'basics':
      return profile.basics?.summary?.trim()
        ? [{ title: '', lines: [profile.basics.summary.trim()] }]
        : [];
    case 'work':
      return (profile.work ?? []).map((w) => ({
        title: `${w.position} — ${w.company}`,
        subtitle: w.location,
        date: [w.startDate, w.endDate].filter(Boolean).join(' – '),
        lines: [
          ...(w.summary ? [w.summary] : []),
          ...(w.highlights ?? []).map((h) => `• ${h}`),
        ],
      }));
    case 'education':
      return (profile.education ?? []).map((e) => ({
        title: e.institution,
        subtitle: [e.studyType, e.area].filter(Boolean).join(', '),
        date: [e.startDate, e.endDate].filter(Boolean).join(' – '),
        lines: [
          ...(e.score ? [`GPA: ${e.score}`] : []),
          ...(e.thesis ? [`Thesis: ${e.thesis}`] : []),
          ...(e.advisor ? [`Advisor: ${e.advisor}`] : []),
          ...(e.honors?.length ? [`Honors: ${e.honors.join(', ')}`] : []),
        ],
      }));
    case 'publications':
      return (profile.publications ?? []).map((p, idx) => ({
        title: `[${idx + 1}] ${p.title}`,
        subtitle: `${(p.authors ?? []).join(', ')} — ${p.venue}`,
        date: p.date,
        lines: [
          ...(p.doi ? [`DOI: ${p.doi}`] : []),
          ...(p.summary ? [p.summary] : []),
        ],
      }));
    case 'projects':
      return (profile.projects ?? []).map((p) => ({
        title: p.name,
        subtitle: p.keywords?.length ? p.keywords.join(', ') : p.entity,
        date: [p.startDate, p.endDate].filter(Boolean).join(' – '),
        lines: [
          ...(p.description ? [p.description] : []),
          ...(p.highlights ?? []).map((h) => `• ${h}`),
        ],
      }));
    case 'skills':
      return (profile.skills ?? []).map((s) => ({
        title: s.name,
        subtitle: s.level,
        lines: [(s.keywords ?? []).join(', ')],
      }));
    case 'grants':
      return (profile.grants ?? []).map((g) => ({
        title: g.title,
        subtitle: [g.funder, g.role, g.amount, g.grantNumber].filter(Boolean).join(' · '),
        date: [g.startDate, g.endDate].filter(Boolean).join(' – '),
        lines: g.summary ? [g.summary] : [],
      }));
    case 'teaching':
      return (profile.teaching ?? []).map((tc) => ({
        title: `${tc.course} (${tc.role})`,
        subtitle: tc.institution,
        date: tc.term,
        lines: tc.summary ? [tc.summary] : [],
      }));
    case 'talks':
      return (profile.talks ?? []).map((tk) => ({
        title: tk.title,
        subtitle: `${tk.event}${tk.location ? ` · ${tk.location}` : ''} [${tk.type}]`,
        date: tk.date,
        lines: [],
      }));
    case 'patents':
      return (profile.patents ?? []).map((pt) => ({
        title: `${pt.title} (${pt.patentNumber})`,
        subtitle: pt.inventors?.length ? `Inventors: ${pt.inventors.join(', ')}` : pt.status,
        date: pt.issueDate || pt.filingDate,
        lines: [],
      }));
    case 'service':
      return (profile.service ?? []).map((sv) => ({
        title: `${sv.role}, ${sv.organization}`,
        subtitle: sv.venue,
        date: [sv.startDate, sv.endDate].filter(Boolean).join(' – '),
        lines: [],
      }));
    case 'advising':
      return (profile.advising ?? []).map((ad) => ({
        title: `${ad.studentName} (${ad.level}) — ${ad.institution}`,
        subtitle: ad.thesisTitle,
        date: [ad.startDate, ad.endDate].filter(Boolean).join(' – '),
        lines: ad.currentPlacement ? [`Placement: ${ad.currentPlacement}`] : [],
      }));
    case 'awards':
      return (profile.awards ?? []).map((aw) => ({
        title: aw.title,
        subtitle: aw.awarder,
        date: aw.date,
        lines: aw.summary ? [aw.summary] : [],
      }));
    case 'certificates':
      return (profile.certificates ?? []).map((c) => ({
        title: c.name,
        subtitle: c.issuer,
        date: c.date,
        lines: [],
      }));
    case 'volunteer':
      return (profile.volunteer ?? []).map((v) => ({
        title: `${v.position} — ${v.organization}`,
        date: [v.startDate, v.endDate].filter(Boolean).join(' – '),
        lines: [
          ...(v.summary ? [v.summary] : []),
          ...(v.highlights ?? []).map((h) => `• ${h}`),
        ],
      }));
    case 'languages':
      return (profile.languages ?? []).map((l) => ({
        title: `${l.language} — ${l.fluency}`,
        lines: [],
      }));
    case 'interests':
      return (profile.interests ?? []).map((i) => ({
        title: i.name,
        lines: i.keywords?.length ? [i.keywords.join(', ')] : [],
      }));
    case 'references':
      return (profile.references ?? []).map((r) => ({
        title: `${r.name}${r.affiliation ? ` (${r.affiliation})` : ''}`,
        subtitle: r.email,
        lines: r.reference ? [r.reference] : [],
      }));
  }
}

/**
 * Deterministic multi-page SVG fallback renderer reflecting all 10 layout archetypes
 * and DesignTokens when Typst WASM CDN assets are unreachable or running headless.
 */
export function renderFallbackSvgPages(
  templateId: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string[] {
  const tpl = getTypstTemplate(templateId);
  const archetype: TemplateArchetype = tpl.archetype;
  const merged: DesignTokens = { ...DEFAULT_DESIGN_TOKENS, ...(tokens ?? {}) };
  const needsCjk = profileNeedsCjk(profile, locale) || archetype === 'cjk-bilingual';

  const pageW = merged.pageSize === 'a4' ? 595 : 612;
  const pageH = merged.pageSize === 'a4' ? 842 : 792;
  const marginX =
    merged.marginPreset === 'compact' ? 32 : merged.marginPreset === 'airy' ? 58 : 44;
  const marginY =
    merged.marginPreset === 'compact' ? 30 : merged.marginPreset === 'airy' ? 52 : 40;

  const accent = sanitizeHex(merged.accentColor, DEFAULT_DESIGN_TOKENS.accentColor);
  const textCol = sanitizeHex(merged.textColor, DEFAULT_DESIGN_TOKENS.textColor);
  const accentTint = tintHex(accent, 0.09);
  const accentBorder = tintHex(accent, 0.32);
  const mutedCol = tintHex(textCol, 0.56);

  const fontSize = Math.min(12, Math.max(8.5, merged.fontSizePt || 10));
  const lineStep = Number((fontSize * Math.min(1.65, Math.max(1.15, merged.lineHeight || 1.35))).toFixed(1));
  const sectionGap = Math.min(18, Math.max(6, merged.sectionSpacingPt || 10));

  const bodyFont = resolveSvgFontStack(
    archetype === 'cjk-bilingual' ? 'noto-cjk' : merged.fontFamily,
    needsCjk
  );
  const headingFont = resolveSvgFontStack(
    archetype === 'cjk-bilingual' ? 'noto-cjk' : merged.headingFont,
    needsCjk
  );

  const b = profile.basics;
  const loc = [b?.location?.city, b?.location?.region, b?.location?.countryCode]
    .filter(Boolean)
    .join(', ');
  const contactList = [
    loc,
    b?.email,
    b?.phone,
    b?.url?.replace(/^https?:\/\//i, ''),
    ...(b?.profiles ?? []).map((p) => `${p.network}: ${p.username}`),
  ].filter((x): x is string => Boolean(x && x.trim()));

  const contentW = pageW - marginX * 2;
  const pages: string[][] = [];
  let currentEls: string[] = [];
  let cursorY = marginY;

  const startNewPage = (pageNum: number) => {
    currentEls = [];
    pages.push(currentEls);
    currentEls.push(
      `<rect x="0" y="0" width="${pageW}" height="${pageH}" fill="#ffffff" />`
    );

    if (archetype === 'modern-sidebar') {
      const sideW = Math.round(contentW * 0.3);
      currentEls.push(
        `<rect x="${marginX}" y="${marginY}" width="${sideW}" height="${pageH - marginY * 2}" rx="4" fill="${accentTint}" stroke="${accentBorder}" stroke-width="0.6" />`
      );
    }

    if (pageNum > 1 && archetype === 'academic-cv') {
      currentEls.push(
        `<text x="${marginX}" y="${marginY - 12}" font-family="${escapeXml(bodyFont)}" font-size="8" fill="${mutedCol}">${escapeXml(b?.name || '')}</text>`,
        `<text x="${pageW - marginX}" y="${marginY - 12}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="8" fill="${mutedCol}">Curriculum Vitae</text>`,
        `<line x1="${marginX}" y1="${marginY - 7}" x2="${pageW - marginX}" y2="${marginY - 7}" stroke="${accentBorder}" stroke-width="0.5" />`
      );
    }

    cursorY = marginY + 8;
  };

  startNewPage(1);

  const ensureSpace = (needed: number) => {
    if (cursorY + needed > pageH - marginY - 18) {
      startNewPage(pages.length + 1);
    }
  };

  // --- Archetype-Specific Header Rendering ---
  if (archetype === 'split-header') {
    const bannerH = 74;
    currentEls.push(
      `<rect x="${marginX}" y="${marginY}" width="${contentW}" height="${bannerH}" rx="4" fill="${accent}" />`,
      `<text x="${marginX + 16}" y="${marginY + 30}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.9}" font-weight="700" fill="#ffffff">${escapeXml(b?.name || '')}${b?.nativeName ? ` (${escapeXml(b.nativeName)})` : ''}</text>`,
      `<text x="${marginX + 16}" y="${marginY + 49}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.98}" fill="#e2e8f0">${escapeXml(b?.label || '')}</text>`
    );
    contactList.slice(0, 3).forEach((c, idx) => {
      currentEls.push(
        `<text x="${pageW - marginX - 14}" y="${marginY + 24 + idx * 14}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.82}" fill="#f1f5f9">${escapeXml(c)}</text>`
      );
    });
    cursorY = marginY + bannerH + sectionGap;
  } else if (archetype === 'classic-single') {
    const centerX = pageW / 2;
    currentEls.push(
      `<text x="${centerX}" y="${cursorY + 14}" text-anchor="middle" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 2.0}" font-weight="700" fill="${textCol}">${escapeXml(b?.name || '')}${b?.nativeName ? ` (${escapeXml(b.nativeName)})` : ''}</text>`,
      `<text x="${centerX}" y="${cursorY + 31}" text-anchor="middle" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 1.02}" font-style="italic" fill="${accent}">${escapeXml(b?.label || '')}</text>`,
      `<text x="${centerX}" y="${cursorY + 46}" text-anchor="middle" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.84}" fill="${mutedCol}">${escapeXml(contactList.slice(0, 4).join('  •  '))}</text>`,
      `<line x1="${marginX}" y1="${cursorY + 55}" x2="${pageW - marginX}" y2="${cursorY + 55}" stroke="${accent}" stroke-width="1.4" />`,
      `<line x1="${marginX}" y1="${cursorY + 58}" x2="${pageW - marginX}" y2="${cursorY + 58}" stroke="${accentBorder}" stroke-width="0.5" />`
    );
    cursorY += 68;
  } else if (archetype === 'cjk-bilingual') {
    const primaryName = locale !== 'en' && b?.nativeName ? b.nativeName : b?.name || '';
    const secondaryName =
      locale !== 'en' && b?.nativeName && b?.name !== b.nativeName
        ? b.name
        : b?.nativeName && b.nativeName !== b?.name
          ? b.nativeName
          : '';
    currentEls.push(
      `<rect x="${marginX}" y="${marginY}" width="${contentW}" height="64" fill="${accentTint}" />`,
      `<line x1="${marginX}" y1="${marginY}" x2="${pageW - marginX}" y2="${marginY}" stroke="${accent}" stroke-width="2.5" />`,
      `<text x="${marginX + 12}" y="${marginY + 28}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.85}" font-weight="700" fill="${textCol}">${escapeXml(primaryName)} <tspan font-size="${fontSize * 1.1}" fill="${accent}">${escapeXml(secondaryName)}</tspan></text>`,
      `<text x="${marginX + 12}" y="${marginY + 47}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.94}" fill="${mutedCol}">${escapeXml(b?.label || '')}</text>`
    );
    contactList.slice(0, 3).forEach((c, idx) => {
      currentEls.push(
        `<text x="${pageW - marginX - 10}" y="${marginY + 20 + idx * 14}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.82}" fill="${textCol}">${escapeXml(c)}</text>`
      );
    });
    cursorY = marginY + 74;
  } else if (archetype === 'executive-serif') {
    currentEls.push(
      `<line x1="${marginX}" y1="${marginY}" x2="${pageW - marginX}" y2="${marginY}" stroke="${accent}" stroke-width="2" />`,
      `<text x="${marginX}" y="${marginY + 26}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.95}" font-weight="700" fill="${textCol}">${escapeXml(b?.name || '')}</text>`,
      `<text x="${marginX}" y="${marginY + 43}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 1.02}" font-style="italic" fill="${accent}">${escapeXml(b?.label || '')}</text>`,
      `<text x="${pageW - marginX}" y="${marginY + 22}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.84}" fill="${mutedCol}">${escapeXml(contactList.slice(0, 2).join(' · '))}</text>`,
      `<line x1="${marginX}" y1="${marginY + 52}" x2="${pageW - marginX}" y2="${marginY + 52}" stroke="${accentBorder}" stroke-width="0.6" />`
    );
    cursorY = marginY + 62;
    // Key metrics strip
    const metrics = [
      { v: String(profile.work?.length ?? 0), l: 'ROLES' },
      { v: String((profile.publications?.length ?? 0) + (profile.patents?.length ?? 0)), l: 'PAPERS & PATENTS' },
      { v: String((profile.projects?.length ?? 0) + (profile.grants?.length ?? 0)), l: 'PROJECTS & GRANTS' },
      { v: String((profile.awards?.length ?? 0) + (profile.languages?.length ?? 0)), l: 'HONORS & LANGS' },
    ];
    const cardW = (contentW - 24) / 4;
    metrics.forEach((m, i) => {
      const cx = marginX + i * (cardW + 8);
      currentEls.push(
        `<rect x="${cx}" y="${cursorY}" width="${cardW}" height="36" rx="2" fill="${accentTint}" stroke="${accentBorder}" stroke-width="0.5" />`,
        `<text x="${cx + cardW / 2}" y="${cursorY + 17}" text-anchor="middle" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.25}" font-weight="700" fill="${accent}">${m.v}</text>`,
        `<text x="${cx + cardW / 2}" y="${cursorY + 30}" text-anchor="middle" font-family="${escapeXml(bodyFont)}" font-size="7" fill="${mutedCol}">${m.l}</text>`
      );
    });
    cursorY += 46;
  } else if (archetype === 'modern-sidebar') {
    const sideW = Math.round(contentW * 0.3);
    const sideX = marginX + 10;
    let sideY = marginY + 24;
    currentEls.push(
      `<text x="${sideX}" y="${sideY}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.4}" font-weight="700" fill="${accent}">${escapeXml(b?.name || '')}</text>`
    );
    sideY += 16;
    for (const line of wrapTextLines(b?.label || '', 22)) {
      currentEls.push(
        `<text x="${sideX}" y="${sideY}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.85}" fill="${textCol}">${escapeXml(line)}</text>`
      );
      sideY += lineStep * 0.9;
    }
    sideY += 6;
    for (const c of contactList.slice(0, 5)) {
      for (const cl of wrapTextLines(c, 24)) {
        currentEls.push(
          `<text x="${sideX}" y="${sideY}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.78}" fill="${mutedCol}">${escapeXml(cl)}</text>`
        );
        sideY += lineStep * 0.85;
      }
    }
    // Render sidebar sections on page 1
    const sideKeys: SectionKey[] = ['skills', 'languages', 'awards', 'certificates', 'interests'];
    for (const sk of sideKeys) {
      const entries = extractSectionEntries(profile, sk);
      if (entries.length === 0 || sideY > pageH - marginY - 30) continue;
      sideY += 8;
      currentEls.push(
        `<text x="${sideX}" y="${sideY}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 0.85}" font-weight="700" fill="${accent}">${escapeXml(getSectionHeading(locale, sk).toUpperCase())}</text>`,
        `<line x1="${sideX}" y1="${sideY + 3}" x2="${marginX + sideW - 10}" y2="${sideY + 3}" stroke="${accentBorder}" stroke-width="0.6" />`
      );
      sideY += 14;
      for (const e of entries) {
        if (sideY > pageH - marginY - 16) break;
        for (const l of wrapTextLines([e.title, ...e.lines].filter(Boolean).join(': '), 24)) {
          if (sideY > pageH - marginY - 14) break;
          currentEls.push(
            `<text x="${sideX}" y="${sideY}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.78}" fill="${textCol}">${escapeXml(l)}</text>`
          );
          sideY += lineStep * 0.85;
        }
      }
    }
    cursorY = marginY + 18;
  } else {
    // swiss-grid, academic-cv, tech-ats, compact-dense, timeline-narrative
    if (archetype === 'swiss-grid') {
      currentEls.push(`<rect x="${marginX}" y="${marginY}" width="38" height="4" fill="${accent}" />`);
      cursorY += 10;
    }
    if (archetype === 'timeline-narrative') {
      currentEls.push(
        `<rect x="${marginX}" y="${marginY}" width="3.5" height="48" fill="${accent}" />`
      );
    }
    const hx = archetype === 'timeline-narrative' ? marginX + 12 : marginX;
    currentEls.push(
      `<text x="${hx}" y="${cursorY + 14}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.9}" font-weight="700" fill="${textCol}">${escapeXml(b?.name || '')}${b?.nativeName ? ` (${escapeXml(b.nativeName)})` : ''}</text>`,
      `<text x="${hx}" y="${cursorY + 30}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.98}" fill="${accent}">${escapeXml(b?.label || '')}</text>`,
      `<text x="${hx}" y="${cursorY + 44}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.84}" fill="${mutedCol}">${escapeXml(contactList.slice(0, 4).join('  |  '))}</text>`
    );
    cursorY += 54;
  }

  // --- Body Sections respecting sectionOrder ---
  const ordered: SectionKey[] = Array.from(
    new Set([
      ...(merged.sectionOrder ?? DEFAULT_SECTION_ORDER),
      ...DEFAULT_SECTION_ORDER,
    ])
  );

  const sidebarSkip =
    archetype === 'modern-sidebar'
      ? new Set<SectionKey>(['skills', 'languages', 'awards', 'certificates', 'interests'])
      : new Set<SectionKey>();

  const bodyX =
    archetype === 'modern-sidebar'
      ? marginX + Math.round(contentW * 0.3) + 16
      : archetype === 'swiss-grid'
        ? marginX + Math.round(contentW * 0.25)
        : archetype === 'timeline-narrative'
          ? marginX + 74
          : marginX;
  const bodyW = pageW - marginX - bodyX;
  const maxChars = Math.max(36, Math.floor(bodyW / (fontSize * 0.52)));

  for (const key of ordered) {
    if (sidebarSkip.has(key)) continue;
    const entries = extractSectionEntries(profile, key);
    if (entries.length === 0) continue;

    ensureSpace(34);
    cursorY += sectionGap;
    const heading = getSectionHeading(locale, key);

    if (archetype === 'swiss-grid') {
      currentEls.push(
        `<line x1="${marginX}" y1="${cursorY - 6}" x2="${pageW - marginX}" y2="${cursorY - 6}" stroke="${accentBorder}" stroke-width="0.5" />`,
        `<rect x="${marginX}" y="${cursorY + 1}" width="14" height="2" fill="${accent}" />`,
        `<text x="${marginX}" y="${cursorY + 13}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 0.84}" font-weight="700" fill="${accent}">${escapeXml(heading.toUpperCase())}</text>`
      );
    } else if (archetype === 'cjk-bilingual') {
      const enSub = locale !== 'en' ? `  ${getSectionHeading('en', key).toUpperCase()}` : '';
      currentEls.push(
        `<rect x="${bodyX}" y="${cursorY - 8}" width="3" height="11" fill="${accent}" />`,
        `<text x="${bodyX + 8}" y="${cursorY + 1}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.05}" font-weight="700" fill="${textCol}">${escapeXml(heading)}<tspan font-size="${fontSize * 0.8}" fill="${mutedCol}">${escapeXml(enSub)}</tspan></text>`,
        `<line x1="${bodyX}" y1="${cursorY + 5}" x2="${pageW - marginX}" y2="${cursorY + 5}" stroke="${accentBorder}" stroke-width="0.5" />`
      );
      cursorY += 16;
    } else {
      currentEls.push(
        `<text x="${bodyX}" y="${cursorY}" font-family="${escapeXml(headingFont)}" font-size="${fontSize * 1.04}" font-weight="700" fill="${accent}">${escapeXml(heading.toUpperCase())}</text>`,
        `<line x1="${bodyX}" y1="${cursorY + 4}" x2="${pageW - marginX}" y2="${cursorY + 4}" stroke="${accentBorder}" stroke-width="0.7" />`
      );
      cursorY += 16;
    }

    for (const entry of entries) {
      ensureSpace(lineStep * 2.5);
      if (archetype === 'timeline-narrative') {
        currentEls.push(
          `<circle cx="${marginX + 62}" cy="${cursorY - 3}" r="3" fill="${accent}" />`,
          `<line x1="${marginX + 62}" y1="${cursorY}" x2="${marginX + 62}" y2="${cursorY + lineStep * 1.6}" stroke="${accentBorder}" stroke-width="1.2" />`
        );
        if (entry.date) {
          currentEls.push(
            `<text x="${marginX + 54}" y="${cursorY}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.78}" fill="${mutedCol}">${escapeXml(entry.date)}</text>`
          );
        }
      }

      if (entry.title) {
        const titleLines = wrapTextLines(entry.title, maxChars - 12);
        titleLines.forEach((tl, idx) => {
          ensureSpace(lineStep);
          currentEls.push(
            `<text x="${bodyX}" y="${cursorY}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize}" font-weight="700" fill="${textCol}">${escapeXml(tl)}</text>`
          );
          if (idx === 0 && entry.date && archetype !== 'timeline-narrative') {
            currentEls.push(
              `<text x="${pageW - marginX}" y="${cursorY}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.85}" fill="${mutedCol}">${escapeXml(entry.date)}</text>`
            );
          }
          cursorY += lineStep;
        });
      }

      if (entry.subtitle) {
        for (const sl of wrapTextLines(entry.subtitle, maxChars)) {
          ensureSpace(lineStep);
          currentEls.push(
            `<text x="${bodyX}" y="${cursorY}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.9}" font-style="italic" fill="${mutedCol}">${escapeXml(sl)}</text>`
          );
          cursorY += lineStep * 0.94;
        }
      }

      for (const rawLine of entry.lines) {
        for (const wl of wrapTextLines(rawLine, maxChars)) {
          ensureSpace(lineStep);
          currentEls.push(
            `<text x="${bodyX}" y="${cursorY}" font-family="${escapeXml(bodyFont)}" font-size="${fontSize * 0.92}" fill="${textCol}">${escapeXml(wl)}</text>`
          );
          cursorY += lineStep * 0.95;
        }
      }

      cursorY += 3;
    }
  }

  return pages.map((els, idx) => {
    const footer =
      pages.length > 1 || archetype === 'academic-cv'
        ? `<text x="${pageW - marginX}" y="${pageH - 16}" text-anchor="end" font-family="${escapeXml(bodyFont)}" font-size="8" fill="${mutedCol}">Page ${idx + 1} / ${pages.length}</text>`
        : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pageW} ${pageH}" width="${pageW}" height="${pageH}" data-engine="typst-svg-fallback" data-archetype="${escapeXml(archetype)}" data-page="${idx + 1}">${els.join('')}${footer}</svg>`;
  });
}

// ---------------------------------------------------------------------------
// Minimal Valid PDF 1.4 Fallback Generator (for Offline PDF Download)
// ---------------------------------------------------------------------------

function escapePdfAscii(str: string): string {
  return str
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
    .slice(0, 96);
}

/**
 * Generates a compact, standards-compliant PDF 1.4 document with valid xref byte offsets
 * so PDF download remains functional if offline/headless prevents WASM loading.
 */
export function buildMinimalFallbackPdf(
  profile: CareerProfile,
  templateId: string,
  tokens: DesignTokens,
  locale: LocaleCode
): Uint8Array {
  const pageW = tokens.pageSize === 'a4' ? 595 : 612;
  const pageH = tokens.pageSize === 'a4' ? 842 : 792;
  const lines: string[] = [
    profile.basics?.name || 'VibeFolio Resume',
    profile.basics?.label || '',
    [profile.basics?.email, profile.basics?.phone, profile.basics?.url].filter(Boolean).join(' | '),
    `Template: ${templateId} (${locale})`,
    '',
  ];

  const ordered = tokens.sectionOrder?.length ? tokens.sectionOrder : DEFAULT_SECTION_ORDER;
  for (const key of ordered) {
    const entries = extractSectionEntries(profile, key);
    if (entries.length === 0) continue;
    lines.push(getSectionHeading('en', key).toUpperCase());
    for (const e of entries.slice(0, 8)) {
      if (e.title) lines.push(`  ${e.title}${e.date ? ` (${e.date})` : ''}`);
      if (e.subtitle) lines.push(`    ${e.subtitle}`);
      for (const l of e.lines.slice(0, 3)) {
        lines.push(`    ${l}`);
      }
    }
    lines.push('');
    if (lines.length > 52) break;
  }

  const streamCmds: string[] = ['BT', '/F1 11 Tf', `44 ${pageH - 48} Td`, '14 TL'];
  lines.slice(0, 52).forEach((line, idx) => {
    const safe = escapePdfAscii(line);
    streamCmds.push(idx === 0 ? `(${safe}) Tj` : `T* (${safe}) Tj`);
  });
  streamCmds.push('ET');
  const streamBody = streamCmds.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  const encoder = new TextEncoder();
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(encoder.encode(pdf).byteLength);
    pdf += obj;
  }

  const xrefStart = encoder.encode(pdf).byteLength;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return encoder.encode(pdf);
}

// ---------------------------------------------------------------------------
// Public Compiler Entry Point
// ---------------------------------------------------------------------------

/**
 * Compile a VibeFolio CareerProfile + DesignTokens into a Typst PDF via @myriaddreamin/typst.ts
 * WASM (with OPFS/IndexedDB asset caching and lazy CJK font loading), or gracefully fall back
 * to a deterministic multi-page SVG preview when running offline/headless.
 */
export async function compileTypst(
  templateId: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode,
  customSource?: string
): Promise<CompileResult> {
  const startMs = performance.now();
  const warnings: string[] = [];

  // 1. Always sanitize custom Typst source before rendering or compiling
  if (customSource !== undefined && customSource.trim().length > 0) {
    const check = sanitizeTemplateSource('typst', customSource);
    for (const f of check.findings) {
      if (f.severity === 'warning') {
        warnings.push(`[${f.code}] ${f.message}`);
      }
    }
    if (!check.safe) {
      const errorMsg = check.findings
        .filter((f) => f.severity === 'error')
        .map((f) => `[${f.code}] ${f.message}`)
        .join('; ');
      return {
        ok: false,
        engine: 'typst',
        sourceCode: '',
        durationMs: Math.round(performance.now() - startMs),
        cacheHit: false,
        warnings,
        error: errorMsg,
      };
    }
  }

  // 2. Render deterministic Typst source
  let sourceCode: string;
  try {
    sourceCode = renderTypstSource(templateId, profile, tokens, locale, customSource);
  } catch (err) {
    return {
      ok: false,
      engine: 'typst',
      sourceCode: '',
      durationMs: Math.round(performance.now() - startMs),
      cacheHit: false,
      warnings,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  // Defense-in-depth sanitizer pass on rendered source
  const renderedCheck = sanitizeTemplateSource('typst', sourceCode);
  for (const f of renderedCheck.findings) {
    if (f.severity === 'warning') warnings.push(`[${f.code}] ${f.message}`);
  }
  if (!renderedCheck.safe) {
    const errorMsg = renderedCheck.findings
      .filter((f) => f.severity === 'error')
      .map((f) => `[${f.code}] ${f.message}`)
      .join('; ');
    return {
      ok: false,
      engine: 'typst',
      sourceCode,
      durationMs: Math.round(performance.now() - startMs),
      cacheHit: false,
      warnings,
      error: errorMsg,
    };
  }

  const needsCjk = profileNeedsCjk(profile, locale);

  // 3. Attempt real browser Typst WASM compilation when supported
  if (isBrowserWasmCapable()) {
    const runTask = async (): Promise<CompileResult> => {
      try {
        const { state, cacheHit, warnings: initWarnings } = await withTimeout(
          ensureTypstCompiler(needsCjk, locale),
          COMPILE_TIMEOUT_MS,
          'Typst WASM initialization'
        );
        warnings.push(...initWarnings);

        state.compiler.resetShadow();
        state.compiler.addSource('/main.typ', sourceCode);

        // CompileFormatEnum.pdf === 1
        const compiled = await withTimeout(
          state.compiler.compile({
            mainFilePath: '/main.typ',
            format: 1,
            diagnostics: 'unix',
          }),
          COMPILE_TIMEOUT_MS,
          'Typst WASM compilation'
        );

        const diagMessages = (compiled.diagnostics ?? []).map((d) =>
          typeof d === 'string' ? d : d?.message ?? String(d)
        );
        for (const msg of diagMessages) {
          if (/warning/i.test(msg)) warnings.push(msg);
        }

        if (compiled.result && compiled.result.byteLength > 0) {
          return {
            ok: true,
            engine: 'typst',
            subEngine: 'typst-wasm',
            pdfBytes: compiled.result,
            sourceCode,
            durationMs: Math.round(performance.now() - startMs),
            cacheHit,
            warnings,
          };
        }

        // If a user-authored custom template had Typst syntax errors, surface them directly
        const errDiag = diagMessages.join('\n') || 'Typst compiler produced empty PDF output.';
        if (customSource && customSource.trim().length > 0) {
          return {
            ok: false,
            engine: 'typst',
            subEngine: 'typst-wasm',
            sourceCode,
            durationMs: Math.round(performance.now() - startMs),
            cacheHit,
            warnings,
            error: errDiag,
          };
        }

        warnings.push(`Typst WASM returned diagnostics without PDF (${errDiag}); falling back to SVG preview.`);
      } catch (err) {
        warnings.push(
          `Typst WASM unavailable (${err instanceof Error ? err.message : String(err)}); rendered deterministic multi-page SVG fallback preview.`
        );
      }

      const svgPages = renderFallbackSvgPages(templateId, profile, tokens, locale);
      const pdfBytes = buildMinimalFallbackPdf(profile, templateId, tokens, locale);
      return {
        ok: true,
        engine: 'typst',
        subEngine: 'svg-fallback',
        svgPages,
        pdfBytes,
        sourceCode,
        durationMs: Math.round(performance.now() - startMs),
        cacheHit: false,
        warnings,
      };
    };

    const next = compileQueue.then(runTask, runTask);
    compileQueue = next.catch(() => {});
    return next;
  }

  // 4. Deterministic SVG fallback for offline / headless / Node test environments
  warnings.push(
    'Running outside browser WebAssembly runtime; rendered deterministic multi-page SVG fallback preview.'
  );
  const svgPages = renderFallbackSvgPages(templateId, profile, tokens, locale);
  const pdfBytes = buildMinimalFallbackPdf(profile, templateId, tokens, locale);

  return {
    ok: true,
    engine: 'typst',
    subEngine: 'svg-fallback',
    svgPages,
    pdfBytes,
    sourceCode,
    durationMs: Math.round(performance.now() - startMs),
    cacheHit: false,
    warnings,
  };
}
