import { getSectionHeading, profileNeedsCjk } from '../../lib/locales';
import { sanitizeTemplateSource } from '../../lib/texSanitizer';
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
import { LATEX_TEMPLATES, renderLatexSource } from './templates';

export const DEFAULT_LATEX_COMPILE_TIMEOUT_MS = 15_000;
const ASSET_FETCH_TIMEOUT_MS = 6_000;

export interface LatexCompileOptions {
  timeoutMs?: number;
  forceFallback?: boolean;
}

// ---------------------------------------------------------------------------
// Public CORS CDN endpoints for SwiftLaTeX pdftex / xetex WASM & CJK Fonts
// ---------------------------------------------------------------------------

const SWIFTLATEX_CDN_ASSETS = {
  pdftexJs: [
    'https://cdn.jsdelivr.net/gh/SwiftLaTeX/SwiftLaTeX@master/dist/swiftlatexpdftex.js',
    'https://unpkg.com/swiftlatex@0.1.0/dist/swiftlatexpdftex.js',
  ],
  pdftexWasm: [
    'https://cdn.jsdelivr.net/gh/SwiftLaTeX/SwiftLaTeX@master/dist/swiftlatexpdftex.wasm',
    'https://unpkg.com/swiftlatex@0.1.0/dist/swiftlatexpdftex.wasm',
  ],
  xetexJs: [
    'https://cdn.jsdelivr.net/gh/SwiftLaTeX/SwiftLaTeX@master/dist/swiftlatexxetex.js',
    'https://unpkg.com/swiftlatex@0.1.0/dist/swiftlatexxetex.js',
  ],
  xetexWasm: [
    'https://cdn.jsdelivr.net/gh/SwiftLaTeX/SwiftLaTeX@master/dist/swiftlatexxetex.wasm',
    'https://unpkg.com/swiftlatex@0.1.0/dist/swiftlatexxetex.wasm',
  ],
  cjkFont: [
    'https://cdn.jsdelivr.net/gh/notofonts/noto-cjk@main/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf',
  ],
};

// ---------------------------------------------------------------------------
// Self-Contained OPFS + IndexedDB + Memory Cache for LaTeX WASM & CJK Fonts
// ---------------------------------------------------------------------------

const MEMORY_ASSET_CACHE = new Map<string, Uint8Array>();
const OPFS_DIR_NAME = 'vibefolio-latex-cache';
const IDB_NAME = 'vibefolio-latex-cache-v1';
const IDB_STORE = 'assets';

function safeCacheFilename(key: string): string {
  return key.replace(/[^a-zA-Z0-9._-]/g, '_');
}

async function readFromOpfs(key: string): Promise<Uint8Array | null> {
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage || typeof storage.getDirectory !== 'function') return null;
    const root = await storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
    const fileHandle = await dir.getFileHandle(safeCacheFilename(key));
    const file = await fileHandle.getFile();
    const buf = await file.arrayBuffer();
    return buf.byteLength > 0 ? new Uint8Array(buf) : null;
  } catch {
    return null;
  }
}

async function writeToOpfs(key: string, bytes: Uint8Array): Promise<boolean> {
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage || typeof storage.getDirectory !== 'function') return false;
    const root = await storage.getDirectory();
    const dir = await root.getDirectoryHandle(OPFS_DIR_NAME, { create: true });
    const fileHandle = await dir.getFileHandle(safeCacheFilename(key), { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(new Uint8Array(bytes));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readFromIdb(key: string): Promise<Uint8Array | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => {
        const val = req.result;
        if (val instanceof Uint8Array) resolve(val);
        else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
        else resolve(null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    } finally {
      db.close();
    }
  });
}

async function writeToIdb(key: string, bytes: Uint8Array): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bytes, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    } finally {
      db.close();
    }
  });
}

async function getCachedAsset(key: string): Promise<Uint8Array | null> {
  const mem = MEMORY_ASSET_CACHE.get(key);
  if (mem) return mem;
  const opfs = await readFromOpfs(key);
  if (opfs) {
    MEMORY_ASSET_CACHE.set(key, opfs);
    return opfs;
  }
  const idb = await readFromIdb(key);
  if (idb) {
    MEMORY_ASSET_CACHE.set(key, idb);
    return idb;
  }
  return null;
}

async function storeCachedAsset(key: string, bytes: Uint8Array): Promise<void> {
  MEMORY_ASSET_CACHE.set(key, bytes);
  const storedOpfs = await writeToOpfs(key, bytes);
  if (!storedOpfs) {
    await writeToIdb(key, bytes);
  }
}

async function fetchAssetWithCache(
  key: string,
  urls: string[],
  timeoutMs = ASSET_FETCH_TIMEOUT_MS
): Promise<{ bytes: Uint8Array; cacheHit: boolean }> {
  const cached = await getCachedAsset(key);
  if (cached && cached.byteLength > 0) {
    return { bytes: cached, cacheHit: true };
  }

  if (typeof fetch !== 'function') {
    throw new Error('Fetch API unavailable in current runtime');
  }

  let lastError = 'No CDN URLs configured';
  for (const url of urls) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { mode: 'cors', signal: controller.signal });
      if (!res.ok) {
        lastError = `HTTP ${res.status} from ${url}`;
        continue;
      }
      const buf = await res.arrayBuffer();
      if (buf.byteLength < 64) {
        lastError = `Empty or truncated asset from ${url}`;
        continue;
      }
      const bytes = new Uint8Array(buf);
      await storeCachedAsset(key, bytes);
      return { bytes, cacheHit: false };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error(lastError);
}

export async function getLatexCacheStats(): Promise<{
  memoryEntries: number;
  memoryBytes: number;
}> {
  let memoryBytes = 0;
  for (const v of MEMORY_ASSET_CACHE.values()) {
    memoryBytes += v.byteLength;
  }
  return { memoryEntries: MEMORY_ASSET_CACHE.size, memoryBytes };
}

export async function clearLatexCompilerCache(): Promise<void> {
  MEMORY_ASSET_CACHE.clear();
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (storage && typeof storage.getDirectory === 'function') {
      const root = await storage.getDirectory();
      await root.removeEntry(OPFS_DIR_NAME, { recursive: true });
    }
  } catch {
    // Ignore missing OPFS dir
  }
  const db = await openIdb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      } finally {
        db.close();
      }
    });
  }
}

// ---------------------------------------------------------------------------
// SwiftLaTeX Browser Worker Compiler (with strict 15s Timeout)
// ---------------------------------------------------------------------------

interface WasmCompileOutput {
  pdfBytes: Uint8Array;
  subEngine: 'pdftex-wasm' | 'xetex-wasm';
  cacheHit: boolean;
  warnings: string[];
}

class LatexCompileTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`LaTeX WASM compilation timed out after ${(timeoutMs / 1000).toFixed(1)}s; worker terminated.`);
    this.name = 'LatexCompileTimeoutError';
  }
}

function canRunBrowserWasmWorker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof Blob !== 'undefined' &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function' &&
    typeof WebAssembly !== 'undefined'
  );
}

async function compileWithSwiftLatexWasm(
  source: string,
  needsCjk: boolean,
  timeoutMs: number
): Promise<WasmCompileOutput> {
  if (!canRunBrowserWasmWorker()) {
    throw new Error('Browser Web Worker / WebAssembly runtime unavailable');
  }

  const subEngine: 'pdftex-wasm' | 'xetex-wasm' = needsCjk ? 'xetex-wasm' : 'pdftex-wasm';
  const jsKey = needsCjk ? 'swiftlatex-xetex.js' : 'swiftlatex-pdftex.js';
  const wasmKey = needsCjk ? 'swiftlatex-xetex.wasm' : 'swiftlatex-pdftex.wasm';
  const jsUrls = needsCjk ? SWIFTLATEX_CDN_ASSETS.xetexJs : SWIFTLATEX_CDN_ASSETS.pdftexJs;
  const wasmUrls = needsCjk ? SWIFTLATEX_CDN_ASSETS.xetexWasm : SWIFTLATEX_CDN_ASSETS.pdftexWasm;

  const [jsAsset, wasmAsset] = await Promise.all([
    fetchAssetWithCache(jsKey, jsUrls),
    fetchAssetWithCache(wasmKey, wasmUrls),
  ]);

  let cjkFontBytes: Uint8Array | null = null;
  let cacheHit = jsAsset.cacheHit && wasmAsset.cacheHit;
  const warnings: string[] = [];

  if (needsCjk) {
    try {
      const fontAsset = await fetchAssetWithCache(
        'noto-sans-cjk-sc.otf',
        SWIFTLATEX_CDN_ASSETS.cjkFont
      );
      cjkFontBytes = fontAsset.bytes;
      cacheHit = cacheHit && fontAsset.cacheHit;
    } catch (err) {
      warnings.push(
        `CJK font CDN cache miss (${err instanceof Error ? err.message : String(err)}); XeTeX will use default fallback font.`
      );
    }
  }

  const jsBlobUrl = URL.createObjectURL(
    new Blob([new Uint8Array(jsAsset.bytes)], { type: 'application/javascript' })
  );
  const wasmBlobUrl = URL.createObjectURL(
    new Blob([new Uint8Array(wasmAsset.bytes)], { type: 'application/wasm' })
  );

  // Thin wrapper worker hosting the cached SwiftLaTeX script + WASM binary
  const wrapperCode = `
    self.onmessage = async (ev) => {
      const { jsUrl, wasmUrl, texSource, cjkFontBuffer } = ev.data;
      try {
        self.Module = {
          locateFile: (p) => (p.endsWith('.wasm') ? wasmUrl : p),
        };
        importScripts(jsUrl);
        // SwiftLaTeX exposes global compile hook once runtime initializes
        if (typeof self.compileLaTeX === 'function') {
          if (cjkFontBuffer && typeof self.writeMemFSFile === 'function') {
            self.writeMemFSFile('NotoSansCJK-Regular.otf', new Uint8Array(cjkFontBuffer));
          }
          if (typeof self.writeMemFSFile === 'function') {
            self.writeMemFSFile('main.tex', texSource);
          }
          const result = await self.compileLaTeX();
          if (result && result.status === 0 && result.pdf && result.pdf.byteLength > 0) {
            const out = new Uint8Array(result.pdf);
            self.postMessage({ ok: true, pdf: out.buffer, log: result.log || '' }, [out.buffer]);
          } else {
            self.postMessage({ ok: false, error: (result && result.log) || 'SwiftLaTeX returned non-zero status' });
          }
        } else {
          self.postMessage({ ok: false, error: 'SwiftLaTeX worker runtime did not expose compileLaTeX()' });
        }
      } catch (err) {
        self.postMessage({ ok: false, error: String(err && err.message ? err.message : err) });
      }
    };
  `;

  const workerBlobUrl = URL.createObjectURL(
    new Blob([wrapperCode], { type: 'application/javascript' })
  );

  let worker: Worker | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  try {
    const pdfBytes = await new Promise<Uint8Array>((resolve, reject) => {
      worker = new Worker(workerBlobUrl);

      timer = setTimeout(() => {
        if (worker) {
          worker.terminate();
          worker = null;
        }
        reject(new LatexCompileTimeoutError(timeoutMs));
      }, timeoutMs);

      worker.onmessage = (ev: MessageEvent) => {
        if (timer) clearTimeout(timer);
        const data = ev.data as { ok: boolean; pdf?: ArrayBuffer; error?: string; log?: string };
        if (data?.ok && data.pdf && data.pdf.byteLength > 4) {
          const bytes = new Uint8Array(data.pdf);
          // Validate %PDF header
          if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
            resolve(bytes);
            return;
          }
        }
        reject(new Error(data?.error || 'SwiftLaTeX WASM failed to emit valid PDF output'));
      };

      worker.onerror = (err) => {
        if (timer) clearTimeout(timer);
        reject(new Error(err.message || 'SwiftLaTeX worker execution error'));
      };

      const fontCopy = cjkFontBytes ? new Uint8Array(cjkFontBytes).buffer : null;
      const transfer: Transferable[] = fontCopy ? [fontCopy] : [];
      worker.postMessage(
        {
          jsUrl: jsBlobUrl,
          wasmUrl: wasmBlobUrl,
          texSource: source,
          cjkFontBuffer: fontCopy,
        },
        transfer
      );
    });

    return { pdfBytes, subEngine, cacheHit, warnings };
  } finally {
    if (timer) clearTimeout(timer);
    if (worker) {
      (worker as Worker).terminate();
    }
    URL.revokeObjectURL(jsBlobUrl);
    URL.revokeObjectURL(wasmBlobUrl);
    URL.revokeObjectURL(workerBlobUrl);
  }
}

// ---------------------------------------------------------------------------
// Minimal Valid Multi-Page PDF 1.4 Generator (Offline Fallback)
// ---------------------------------------------------------------------------

function toPdfWinAnsi(text: string): string {
  // Built-in Helvetica Type1 font supports printable ASCII (0x20-0x7E); keep clean readable fallback
  const ascii = text
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return ascii.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapTextLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (current.length === 0) {
      current = w.length > maxChars ? w.slice(0, maxChars) : w;
    } else if (current.length + 1 + w.length <= maxChars) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w.length > maxChars ? w.slice(0, maxChars) : w;
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface FallbackLine {
  text: string;
  size: number;
  bold?: boolean;
  isAccent?: boolean;
  gapBefore?: number;
}

function collectFallbackLines(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): FallbackLine[] {
  const lines: FallbackLine[] = [];
  const maxChars = tokens.pageSize === 'a4' ? 84 : 88;

  const fullName = profile.basics.nativeName
    ? `${profile.basics.name} (${profile.basics.nativeName})`
    : profile.basics.name;
  lines.push({ text: fullName || 'Candidate', size: 17, bold: true });
  if (profile.basics.label) {
    lines.push({ text: profile.basics.label, size: 11, isAccent: true, gapBefore: 2 });
  }

  const contactParts = [
    profile.basics.location?.city,
    profile.basics.email,
    profile.basics.phone,
    profile.basics.url,
  ].filter(Boolean);
  if (contactParts.length > 0) {
    lines.push({ text: contactParts.join(' | '), size: 9, gapBefore: 3 });
  }

  const order =
    tokens.sectionOrder && tokens.sectionOrder.length > 0
      ? tokens.sectionOrder
      : DEFAULT_SECTION_ORDER;

  const pushHeading = (sec: SectionKey) => {
    const label = getSectionHeading(locale, sec);
    const enLabel = getSectionHeading('en', sec);
    const heading = locale !== 'en' && label !== enLabel ? `${label} (${enLabel})` : label;
    lines.push({ text: heading.toUpperCase(), size: 11, bold: true, isAccent: true, gapBefore: 10 });
  };

  for (const sec of order) {
    switch (sec) {
      case 'basics':
        if (profile.basics.summary) {
          pushHeading('basics');
          for (const l of wrapTextLines(profile.basics.summary, maxChars)) {
            lines.push({ text: l, size: 9.5 });
          }
        }
        break;
      case 'work':
        if (profile.work.length > 0) {
          pushHeading('work');
          for (const w of profile.work) {
            const range = [w.startDate, w.endDate].filter(Boolean).join(' - ');
            lines.push({
              text: `${w.position} | ${w.company}${range ? ` (${range})` : ''}`,
              size: 10,
              bold: true,
              gapBefore: 4,
            });
            for (const h of w.highlights ?? []) {
              for (const l of wrapTextLines(`- ${h}`, maxChars)) {
                lines.push({ text: l, size: 9.2 });
              }
            }
          }
        }
        break;
      case 'education':
        if (profile.education.length > 0) {
          pushHeading('education');
          for (const ed of profile.education) {
            const range = [ed.startDate, ed.endDate].filter(Boolean).join(' - ');
            lines.push({
              text: `${ed.institution} - ${ed.studyType}, ${ed.area}${range ? ` (${range})` : ''}`,
              size: 9.8,
              bold: true,
              gapBefore: 3,
            });
            if (ed.thesis) {
              for (const l of wrapTextLines(`Thesis: ${ed.thesis}`, maxChars)) {
                lines.push({ text: l, size: 9 });
              }
            }
          }
        }
        break;
      case 'publications':
        if (profile.publications.length > 0) {
          pushHeading('publications');
          profile.publications.forEach((p, idx) => {
            const pubLine = `[${idx + 1}] ${p.authors.join(', ')}. "${p.title}." ${p.venue}, ${p.date}.`;
            for (const l of wrapTextLines(pubLine, maxChars)) {
              lines.push({ text: l, size: 9.2 });
            }
          });
        }
        break;
      case 'projects':
        if (profile.projects.length > 0) {
          pushHeading('projects');
          for (const p of profile.projects) {
            lines.push({ text: `${p.name}: ${p.description}`, size: 9.5, bold: true, gapBefore: 3 });
            for (const h of p.highlights ?? []) {
              for (const l of wrapTextLines(`- ${h}`, maxChars)) {
                lines.push({ text: l, size: 9 });
              }
            }
          }
        }
        break;
      case 'skills':
        if (profile.skills.length > 0) {
          pushHeading('skills');
          for (const s of profile.skills) {
            for (const l of wrapTextLines(`${s.name}: ${s.keywords.join(', ')}`, maxChars)) {
              lines.push({ text: l, size: 9.2 });
            }
          }
        }
        break;
      case 'grants':
        if (profile.grants.length > 0) {
          pushHeading('grants');
          for (const g of profile.grants) {
            const line = `${g.title} - ${g.funder} (${g.role}${g.amount ? `, ${g.amount}` : ''})`;
            for (const l of wrapTextLines(line, maxChars)) {
              lines.push({ text: l, size: 9.2 });
            }
          }
        }
        break;
      case 'teaching':
        if (profile.teaching.length > 0) {
          pushHeading('teaching');
          for (const t of profile.teaching) {
            lines.push({
              text: `${t.course} (${t.role}, ${t.institution}, ${t.term})`,
              size: 9.2,
            });
          }
        }
        break;
      case 'talks':
        if (profile.talks.length > 0) {
          pushHeading('talks');
          for (const t of profile.talks) {
            lines.push({ text: `[${t.type.toUpperCase()}] ${t.title} - ${t.event} (${t.date})`, size: 9.2 });
          }
        }
        break;
      case 'patents':
        if (profile.patents.length > 0) {
          pushHeading('patents');
          for (const p of profile.patents) {
            lines.push({ text: `${p.title} (${p.patentNumber}, ${p.status})`, size: 9.2 });
          }
        }
        break;
      case 'advising':
        if (profile.advising.length > 0) {
          pushHeading('advising');
          for (const a of profile.advising) {
            lines.push({ text: `${a.studentName} (${a.level}, ${a.institution})`, size: 9.2 });
          }
        }
        break;
      case 'service':
        if (profile.service.length > 0) {
          pushHeading('service');
          for (const s of profile.service) {
            lines.push({ text: `${s.role}, ${s.organization}${s.venue ? ` (${s.venue})` : ''}`, size: 9.2 });
          }
        }
        break;
      case 'awards':
        if (profile.awards.length > 0) {
          pushHeading('awards');
          for (const a of profile.awards) {
            lines.push({ text: `${a.title} - ${a.awarder} (${a.date})`, size: 9.2 });
          }
        }
        break;
      case 'certificates':
        if (profile.certificates.length > 0) {
          pushHeading('certificates');
          for (const c of profile.certificates) {
            lines.push({ text: `${c.name} - ${c.issuer} (${c.date})`, size: 9.2 });
          }
        }
        break;
      case 'volunteer':
        if (profile.volunteer.length > 0) {
          pushHeading('volunteer');
          for (const v of profile.volunteer) {
            lines.push({ text: `${v.position}, ${v.organization}`, size: 9.2 });
          }
        }
        break;
      case 'languages':
        if (profile.languages.length > 0) {
          pushHeading('languages');
          lines.push({
            text: profile.languages.map((l) => `${l.language} (${l.fluency})`).join(' | '),
            size: 9.2,
          });
        }
        break;
      case 'interests':
        if (profile.interests.length > 0) {
          pushHeading('interests');
          for (const i of profile.interests) {
            lines.push({ text: `${i.name}: ${i.keywords.join(', ')}`, size: 9.2 });
          }
        }
        break;
      case 'references':
        if (profile.references.length > 0) {
          pushHeading('references');
          for (const r of profile.references) {
            lines.push({ text: `${r.name}${r.affiliation ? `, ${r.affiliation}` : ''} - ${r.reference}`, size: 9.2 });
          }
        }
        break;
    }
  }

  return lines;
}

function hexToRgbUnit(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
  const m = String(hex ?? '').trim().match(/^#?([0-9a-fA-F]{6})$/);
  const h = m?.[1];
  if (!h) return fallback;
  return [
    +(parseInt(h.slice(0, 2), 16) / 255).toFixed(3),
    +(parseInt(h.slice(2, 4), 16) / 255).toFixed(3),
    +(parseInt(h.slice(4, 6), 16) / 255).toFixed(3),
  ];
}

/**
 * Generates a syntactically valid PDF 1.4 document with exact xref byte offsets
 * so offline downloads and PDF.js preview/text extraction work seamlessly.
 */
export function generateFallbackPdfBytes(
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): Uint8Array {
  const pageWidth = tokens.pageSize === 'a4' ? 595 : 612;
  const pageHeight = tokens.pageSize === 'a4' ? 842 : 792;
  const marginX = tokens.marginPreset === 'compact' ? 38 : tokens.marginPreset === 'airy' ? 60 : 48;
  const marginTop = 52;
  const marginBottom = 48;

  const accentRgb = hexToRgbUnit(tokens.accentColor, [0.118, 0.227, 0.373]);
  const textRgb = hexToRgbUnit(tokens.textColor, [0.11, 0.098, 0.09]);

  const allLines = collectFallbackLines(profile, tokens, locale);

  // Paginate lines across pages
  const pageStreams: string[] = [];
  let currentCommands: string[] = [];
  let cursorY = pageHeight - marginTop;

  const flushPage = () => {
    if (currentCommands.length > 0) {
      pageStreams.push(currentCommands.join('\n'));
      currentCommands = [];
    }
    cursorY = pageHeight - marginTop;
  };

  for (const item of allLines) {
    const safeText = toPdfWinAnsi(item.text);
    if (!safeText) continue;
    const lineAdvance = item.size * 1.35 + (item.gapBefore ?? 0);
    if (cursorY - lineAdvance < marginBottom) {
      flushPage();
    }
    cursorY -= item.gapBefore ?? 0;
    const fontRef = item.bold ? '/F2' : '/F1';
    const [r, g, b] = item.isAccent ? accentRgb : textRgb;
    currentCommands.push(
      `BT ${fontRef} ${item.size.toFixed(1)} Tf ${r} ${g} ${b} rg ${marginX} ${cursorY.toFixed(1)} Td (${safeText}) Tj ET`
    );
    cursorY -= item.size * 1.35;
  }
  flushPage();

  if (pageStreams.length === 0) {
    pageStreams.push(`BT /F1 12 Tf 48 ${pageHeight - 60} Td (VibeFolio Resume) Tj ET`);
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: Font Helvetica, 4: Font Helvetica-Bold,
  // then for each page i: (5 + 2*i) = Page, (6 + 2*i) = Content Stream
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  for (let i = 0; i < pageStreams.length; i++) {
    pageObjNums.push(5 + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  );

  for (let i = 0; i < pageStreams.length; i++) {
    const pageNum = 5 + i * 2;
    const streamNum = 6 + i * 2;
    const streamData = pageStreams[i];
    const streamLen = new TextEncoder().encode(streamData).byteLength;

    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${streamNum} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamData}\nendstream\nendobj\n`
    );
  }

  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let byteOffset = 0;

  const pushStr = (s: string) => {
    const b = encoder.encode(s);
    chunks.push(b);
    byteOffset += b.byteLength;
  };

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  for (const obj of objects) {
    offsets.push(byteOffset);
    pushStr(obj);
  }

  const xrefStart = byteOffset;
  pushStr(`xref\n0 ${objects.length + 1}\n`);
  pushStr('0000000000 65535 f \n');
  for (const off of offsets) {
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }

  pushStr(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  const totalLen = chunks.reduce((acc, c) => acc + c.byteLength, 0);
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Archetype-Aware Multi-Page SVG Fallback Preview Generator
// ---------------------------------------------------------------------------

function escapeXml(raw: string | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function svgFontFamily(tokens: DesignTokens): string {
  switch (tokens.fontFamily) {
    case 'georgia':
    case 'source-serif':
      return 'Georgia, "Noto Serif CJK SC", serif';
    case 'jetbrains':
      return '"JetBrains Mono", ui-monospace, monospace';
    case 'noto-cjk':
      return '"Noto Sans CJK SC", "Noto Sans CJK TC", "Noto Sans", sans-serif';
    default:
      return 'Inter, "Noto Sans CJK SC", system-ui, sans-serif';
  }
}

export function generateLatexFallbackSvgPages(
  templateId: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string[] {
  const tpl = LATEX_TEMPLATES.find((t) => t.id === templateId);
  const archetype: TemplateArchetype = tpl?.archetype ?? 'classic-single';

  const width = tokens.pageSize === 'a4' ? 794 : 816;
  const height = tokens.pageSize === 'a4' ? 1123 : 1056;
  const accent = /^#[0-9a-fA-F]{6}$/.test(tokens.accentColor) ? tokens.accentColor : '#1e3a5f';
  const text = /^#[0-9a-fA-F]{6}$/.test(tokens.textColor) ? tokens.textColor : '#1c1917';
  const font = svgFontFamily(tokens);

  const allLines = collectFallbackLines(profile, tokens, locale);
  const marginX = tokens.marginPreset === 'compact' ? 42 : tokens.marginPreset === 'airy' ? 68 : 54;
  const isSidebar = archetype === 'modern-sidebar';
  const isSplitBanner = archetype === 'split-header';
  const isSwiss = archetype === 'swiss-grid';
  const isTimeline = archetype === 'timeline-narrative';
  const isAcademic = archetype === 'academic-cv';

  const bodyStartX = isSidebar ? 268 : isSwiss ? 210 : isTimeline ? 140 : marginX;
  const headerBottomY = isSplitBanner ? 156 : 126;
  const maxY = height - 56;

  // Slice lines into pages (skip first 3 header lines rendered in custom archetype header on page 1)
  const bodyLines = allLines.slice(3);
  const pages: string[] = [];

  const renderPageSvg = (pageIdx: number, slice: FallbackLine[]): string => {
    const els: string[] = [
      `<rect x="0" y="0" width="${width}" height="${height}" fill="#ffffff"/>`,
    ];

    if (isSidebar) {
      els.push(`<rect x="0" y="0" width="242" height="${height}" fill="${accent}" fill-opacity="0.07"/>`);
      els.push(`<line x1="242" y1="0" x2="242" y2="${height}" stroke="${accent}" stroke-opacity="0.25" stroke-width="1"/>`);
    }

    if (isAcademic && pageIdx > 0) {
      els.push(`<text x="${marginX}" y="34" font-family="${font}" font-size="10" fill="#78716c">${escapeXml(profile.basics.name)}</text>`);
      els.push(`<text x="${width - marginX}" y="34" text-anchor="end" font-family="${font}" font-size="10" fill="#78716c">Curriculum Vitae</text>`);
      els.push(`<line x1="${marginX}" y1="42" x2="${width - marginX}" y2="42" stroke="#d6d3d1" stroke-width="0.75"/>`);
    }

    if (pageIdx === 0) {
      if (isSplitBanner) {
        els.push(`<rect x="0" y="0" width="${width}" height="136" fill="${accent}"/>`);
        els.push(`<text x="${marginX}" y="58" font-family="${font}" font-size="26" font-weight="700" fill="#ffffff">${escapeXml(profile.basics.name)}</text>`);
        els.push(`<text x="${marginX}" y="86" font-family="${font}" font-size="13" fill="#e2e8f0">${escapeXml(profile.basics.label)}</text>`);
        els.push(`<text x="${width - marginX}" y="58" text-anchor="end" font-family="${font}" font-size="11" fill="#f8fafc">${escapeXml(profile.basics.email)}</text>`);
        els.push(`<text x="${width - marginX}" y="78" text-anchor="end" font-family="${font}" font-size="11" fill="#e2e8f0">${escapeXml(profile.basics.location?.city ?? '')}</text>`);
      } else if (isSidebar) {
        els.push(`<text x="24" y="60" font-family="${font}" font-size="20" font-weight="700" fill="${accent}">${escapeXml(profile.basics.name)}</text>`);
        els.push(`<text x="24" y="84" font-family="${font}" font-size="11" fill="${text}">${escapeXml(profile.basics.label.slice(0, 34))}</text>`);
        els.push(`<line x1="24" y1="98" x2="218" y2="98" stroke="${accent}" stroke-width="1.5"/>`);
        els.push(`<text x="24" y="122" font-family="${font}" font-size="10" fill="#57534e">${escapeXml(profile.basics.email)}</text>`);
        els.push(`<text x="24" y="140" font-family="${font}" font-size="10" fill="#57534e">${escapeXml(profile.basics.location?.city ?? '')}</text>`);
        let sideY = 182;
        els.push(`<text x="24" y="${sideY}" font-family="${font}" font-size="11" font-weight="700" fill="${accent}">${escapeXml(getSectionHeading(locale, 'skills').toUpperCase())}</text>`);
        sideY += 18;
        for (const s of (profile.skills ?? []).slice(0, 4)) {
          els.push(`<text x="24" y="${sideY}" font-family="${font}" font-size="10" font-weight="600" fill="${text}">${escapeXml(s.name)}</text>`);
          sideY += 15;
          els.push(`<text x="24" y="${sideY}" font-family="${font}" font-size="9.5" fill="#57534e">${escapeXml(s.keywords.slice(0, 4).join(', '))}</text>`);
          sideY += 18;
        }
      } else {
        const align = archetype === 'classic-single' || archetype === 'executive-serif' ? 'middle' : 'start';
        const hx = align === 'middle' ? width / 2 : marginX;
        const displayName =
          archetype === 'cjk-bilingual' && profile.basics.nativeName
            ? `${profile.basics.nativeName}  ${profile.basics.name}`
            : profile.basics.name;
        els.push(`<text x="${hx}" y="58" text-anchor="${align}" font-family="${font}" font-size="25" font-weight="700" fill="${text}">${escapeXml(displayName)}</text>`);
        els.push(`<text x="${hx}" y="82" text-anchor="${align}" font-family="${font}" font-size="13" fill="${accent}">${escapeXml(profile.basics.label)}</text>`);
        const contactLine = [profile.basics.location?.city, profile.basics.email, profile.basics.url]
          .filter(Boolean)
          .join('  •  ');
        els.push(`<text x="${hx}" y="104" text-anchor="${align}" font-family="${font}" font-size="10.5" fill="#57534e">${escapeXml(contactLine)}</text>`);
        els.push(`<line x1="${marginX}" y1="116" x2="${width - marginX}" y2="116" stroke="${accent}" stroke-width="${isSwiss ? 2.2 : 1}"/>`);
      }
    }

    if (isTimeline) {
      els.push(`<line x1="122" y1="${pageIdx === 0 ? headerBottomY : 56}" x2="122" y2="${height - 46}" stroke="${accent}" stroke-opacity="0.35" stroke-width="1.5"/>`);
    }

    let y = pageIdx === 0 ? (isSidebar ? 58 : headerBottomY) : 64;
    for (const line of slice) {
      y += line.gapBefore ? line.gapBefore * 1.2 : 0;
      const isSectionHeader = Boolean(line.bold && line.isAccent);
      if (isSectionHeader && isSwiss) {
        els.push(`<line x1="${marginX}" y1="${y - 12}" x2="${width - marginX}" y2="${y - 12}" stroke="#d6d3d1" stroke-width="0.75"/>`);
        els.push(`<text x="${marginX}" y="${y + 2}" font-family="${font}" font-size="10.5" font-weight="700" fill="${accent}">${escapeXml(line.text.slice(0, 20))}</text>`);
      } else if (isSectionHeader) {
        els.push(`<text x="${bodyStartX}" y="${y}" font-family="${font}" font-size="12" font-weight="700" fill="${accent}">${escapeXml(line.text)}</text>`);
        els.push(`<line x1="${bodyStartX}" y1="${y + 4}" x2="${width - marginX}" y2="${y + 4}" stroke="${accent}" stroke-opacity="0.4" stroke-width="0.75"/>`);
      } else {
        if (isTimeline && line.bold) {
          els.push(`<circle cx="122" cy="${y - 4}" r="3.5" fill="${accent}"/>`);
        }
        els.push(
          `<text x="${bodyStartX}" y="${y}" font-family="${font}" font-size="${(line.size * 1.15).toFixed(1)}" font-weight="${line.bold ? 600 : 400}" fill="${line.isAccent ? accent : text}">${escapeXml(line.text)}</text>`
        );
      }
      y += line.size * 1.55;
    }

    els.push(
      `<text x="${width / 2}" y="${height - 20}" text-anchor="middle" font-family="${font}" font-size="9.5" fill="#a8a29e">${escapeXml(archetype)} · Page ${pageIdx + 1}</text>`
    );

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${els.join('')}</svg>`;
  };

  let curSlice: FallbackLine[] = [];
  let y = isSidebar ? 58 : headerBottomY;
  let pageIndex = 0;

  for (const line of bodyLines) {
    const needed = (line.gapBefore ? line.gapBefore * 1.2 : 0) + line.size * 1.55;
    if (y + needed > maxY && curSlice.length > 0) {
      pages.push(renderPageSvg(pageIndex, curSlice));
      pageIndex++;
      curSlice = [];
      y = 64;
    }
    curSlice.push(line);
    y += needed;
  }

  pages.push(renderPageSvg(pageIndex, curSlice));
  return pages;
}

// ---------------------------------------------------------------------------
// Main Public Compiler Entrypoint
// ---------------------------------------------------------------------------

export async function compileLatex(
  templateId: string,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode,
  customSource?: string,
  options?: LatexCompileOptions
): Promise<CompileResult> {
  const startedAt = performance.now();
  const resolvedTokens: DesignTokens = {
    ...DEFAULT_DESIGN_TOKENS,
    ...tokens,
    sectionOrder:
      tokens?.sectionOrder && tokens.sectionOrder.length > 0
        ? tokens.sectionOrder
        : [...DEFAULT_SECTION_ORDER],
  };

  // Step 1a: Sanitize customSource directly before interpolation so blocked commands
  // anywhere in user-authored templates are immediately caught.
  if (customSource && customSource.trim().length > 0) {
    const customCheck = sanitizeTemplateSource('latex', customSource);
    if (!customCheck.safe) {
      const errorReasons = customCheck.findings
        .filter((f) => f.severity === 'error')
        .map((f) => `[${f.code}] ${f.message}`)
        .join('; ');
      return {
        ok: false,
        engine: 'latex',
        sourceCode: customSource,
        durationMs: Math.round(performance.now() - startedAt),
        cacheHit: false,
        warnings: customCheck.findings
          .filter((f) => f.severity === 'warning')
          .map((f) => f.message),
        error: `Security sanitizer blocked custom LaTeX template: ${errorReasons}`,
      };
    }
  }

  // Step 1b: Render final LaTeX source & run mandatory sanitizer gate
  const sourceCode = renderLatexSource(
    templateId,
    profile,
    resolvedTokens,
    locale,
    customSource
  );
  const sanitized = sanitizeTemplateSource('latex', sourceCode);

  if (!sanitized.safe) {
    const errorReasons = sanitized.findings
      .filter((f) => f.severity === 'error')
      .map((f) => `[${f.code}] ${f.message}`)
      .join('; ');
    return {
      ok: false,
      engine: 'latex',
      sourceCode,
      durationMs: Math.round(performance.now() - startedAt),
      cacheHit: false,
      warnings: sanitized.findings
        .filter((f) => f.severity === 'warning')
        .map((f) => f.message),
      error: `Security sanitizer blocked LaTeX source: ${errorReasons}`,
    };
  }

  const warnings: string[] = sanitized.findings
    .filter((f) => f.severity === 'warning')
    .map((f) => f.message);

  const needsCjk = profileNeedsCjk(profile, locale);
  const targetSubEngine = needsCjk ? 'xetex-wasm' : 'pdftex-wasm';
  const timeoutMs = options?.timeoutMs ?? DEFAULT_LATEX_COMPILE_TIMEOUT_MS;

  // Step 2: Attempt browser-side SwiftLaTeX WASM compilation (pdftex or lazy xetex)
  if (!options?.forceFallback) {
    try {
      const wasmOut = await compileWithSwiftLatexWasm(sourceCode, needsCjk, timeoutMs);
      return {
        ok: true,
        engine: 'latex',
        subEngine: wasmOut.subEngine,
        pdfBytes: wasmOut.pdfBytes,
        sourceCode,
        durationMs: Math.round(performance.now() - startedAt),
        cacheHit: wasmOut.cacheHit,
        warnings: [...warnings, ...wasmOut.warnings],
      };
    } catch (err) {
      // Explicit timeout during active WASM execution should fail loudly rather than silently fall back
      if (err instanceof LatexCompileTimeoutError) {
        return {
          ok: false,
          engine: 'latex',
          subEngine: targetSubEngine,
          sourceCode,
          durationMs: Math.round(performance.now() - startedAt),
          cacheHit: false,
          warnings,
          error: err.message,
        };
      }
      const reason = err instanceof Error ? err.message : String(err);
      warnings.push(
        `SwiftLaTeX ${targetSubEngine} CDN/WASM unavailable (${reason}); rendered deterministic multi-page SVG & PDF fallback.`
      );
    }
  } else {
    warnings.push(
      `Fallback preview mode requested; rendered deterministic multi-page SVG & PDF fallback (${targetSubEngine} skipped).`
    );
  }

  // Step 3: Clean deterministic multi-page SVG preview + minimal valid PDF fallback
  const svgPages = generateLatexFallbackSvgPages(
    templateId,
    profile,
    resolvedTokens,
    locale
  );
  const pdfBytes = generateFallbackPdfBytes(profile, resolvedTokens, locale);

  return {
    ok: true,
    engine: 'latex',
    subEngine: 'svg-fallback',
    pdfBytes,
    svgPages,
    sourceCode,
    durationMs: Math.round(performance.now() - startedAt),
    cacheHit: false,
    warnings,
  };
}
