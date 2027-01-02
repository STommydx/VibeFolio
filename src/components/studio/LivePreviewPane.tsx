import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  MoreHorizontal,
  Printer,
  RefreshCw,
  Settings2,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CareerProfile,
  CompileResult,
  DesignTokens,
  LocaleCode,
  TemplateArchetype,
  TemplateDefinition,
} from '../../types/career';
import {
  clearAllCompilerCaches,
  compileAnyTemplate,
  getCombinedCacheStats,
  renderPdfToCanvases,
} from '../../compilers';
import type { RenderedPdfPage } from '../../compilers/pdfPreview';

export interface LivePreviewPaneProps {
  profile: CareerProfile;
  tokens: DesignTokens;
  locale: LocaleCode;
  activeTemplate: TemplateDefinition;
  allTemplates: TemplateDefinition[];
  onSelectTemplate: (templateId: string) => void;
  /** Opens /templates Gallery from the quick-picker footer */
  onOpenTemplateGallery?: () => void;
  /** Opens /settings/ai Browser Storage & Local Preview Cache section from `⋯` menu */
  onOpenCacheSettings?: () => void;
}

interface CacheStatsSummary {
  backend: string;
  entries: number;
  totalBytes: number;
}

const ARCHETYPE_LABELS: Record<TemplateArchetype, string> = {
  'classic-single': 'Classic Single-Column',
  'modern-sidebar': 'Modern Sidebar',
  'academic-cv': 'Academic CV',
  'swiss-grid': 'Swiss Editorial Grid',
  'executive-serif': 'Executive Editorial',
  'tech-ats': 'Technical ATS',
  'compact-dense': 'Compact One-Page',
  'split-header': 'Split Header',
  'timeline-narrative': 'Timeline Narrative',
  'cjk-bilingual': 'CJK Bilingual',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function engineDisplayName(result: CompileResult | null, fallbackEngine: 'typst' | 'latex'): string {
  if (!result) return fallbackEngine === 'latex' ? 'LaTeX' : 'Typst';
  switch (result.subEngine) {
    case 'typst-wasm':
      return 'Typst';
    case 'pdftex-wasm':
      return 'LaTeX (pdfTeX)';
    case 'xetex-wasm':
      return 'LaTeX (XeTeX CJK)';
    default:
      return fallbackEngine === 'latex' ? 'LaTeX Preview' : 'Typst Preview';
  }
}

function PdfCanvasMount({ page, zoom }: { page: RenderedPdfPage; zoom: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = '';
    const canvas = page.canvas;
    const baseDisplayWidth = Math.min(page.width, 680);
    canvas.style.width = zoom === 1 ? '100%' : `${Math.round(baseDisplayWidth * zoom)}px`;
    canvas.style.maxWidth = zoom <= 1 ? '100%' : 'none';
    canvas.style.height = 'auto';
    canvas.style.display = 'block';
    host.appendChild(canvas);
    return () => {
      if (host.contains(canvas)) {
        host.removeChild(canvas);
      }
    };
  }, [page, zoom]);

  return (
    <div
      ref={hostRef}
      className="leading-none max-w-full"
      style={{ width: zoom === 1 ? 'min(100%, 680px)' : 'auto' }}
    />
  );
}

export function LivePreviewPane({
  profile,
  tokens,
  locale,
  activeTemplate,
  allTemplates,
  onSelectTemplate,
  onOpenTemplateGallery,
  onOpenCacheSettings,
}: LivePreviewPaneProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview');
  const [zoom, setZoom] = useState<number>(1);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [pdfRenderError, setPdfRenderError] = useState<string | null>(null);
  const [sourceCopied, setSourceCopied] = useState(false);
  const [cacheStats, setCacheStats] = useState<CacheStatsSummary | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);

  const [templateMenuOpen, setTemplateMenuOpen] = useState(false);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);

  const compileSeqRef = useRef(0);
  const lastTemplateIdRef = useRef(activeTemplate.id);
  const templateMenuRef = useRef<HTMLDivElement | null>(null);
  const overflowMenuRef = useRef<HTMLDivElement | null>(null);

  // Group templates cleanly by archetype for the lightweight quick-picker popover
  const archetypeGroups = useMemo(() => {
    const map = new Map<string, { label: string; templates: TemplateDefinition[] }>();
    const customList: TemplateDefinition[] = [];

    for (const tpl of allTemplates) {
      if (tpl.isCustom) {
        customList.push(tpl);
        continue;
      }
      const key = tpl.archetype;
      const existing = map.get(key);
      if (existing) {
        existing.templates.push(tpl);
      } else {
        map.set(key, {
          label: ARCHETYPE_LABELS[key] ?? key,
          templates: [tpl],
        });
      }
    }

    const groups = Array.from(map.entries()).map(([key, val]) => ({
      key,
      label: val.label,
      templates: val.templates,
    }));

    if (customList.length > 0) {
      groups.unshift({
        key: 'custom',
        label: 'My & Community Templates',
        templates: customList,
      });
    }

    return groups;
  }, [allTemplates]);

  // Close popovers on Esc or outside click
  useEffect(() => {
    if (!templateMenuOpen && !overflowMenuOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setTemplateMenuOpen(false);
        setOverflowMenuOpen(false);
      }
    }

    function handleMouseDown(e: MouseEvent) {
      const target = e.target as Node;
      if (templateMenuOpen && templateMenuRef.current && !templateMenuRef.current.contains(target)) {
        setTemplateMenuOpen(false);
      }
      if (overflowMenuOpen && overflowMenuRef.current && !overflowMenuRef.current.contains(target)) {
        setOverflowMenuOpen(false);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handleMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [templateMenuOpen, overflowMenuOpen]);

  const refreshCacheStats = useCallback(async () => {
    try {
      const stats = await getCombinedCacheStats();
      setCacheStats(stats);
    } catch {
      // Ignore cache stat errors in restricted browser contexts
    }
  }, []);

  const runCompilation = useCallback(async () => {
    const seq = ++compileSeqRef.current;
    setIsCompiling(true);
    setPdfRenderError(null);

    try {
      const result = await compileAnyTemplate(activeTemplate, profile, tokens, locale);
      if (seq !== compileSeqRef.current) return;

      setCompileResult(result);

      // Prefer native browser SVG rendering for svg-fallback so CJK/Unicode glyphs render crisply;
      // rasterize real compiled PDF bytes with PDF.js when produced by Typst/pdfTeX/XeTeX.
      const shouldRasterizePdf =
        result.ok &&
        result.pdfBytes &&
        result.pdfBytes.byteLength > 0 &&
        (result.subEngine !== 'svg-fallback' || !result.svgPages?.length);

      if (shouldRasterizePdf && result.pdfBytes) {
        try {
          const pages = await renderPdfToCanvases(result.pdfBytes, { scale: 1.35 });
          if (seq !== compileSeqRef.current) return;
          setPdfPages(pages);
        } catch (err) {
          if (seq !== compileSeqRef.current) return;
          setPdfPages([]);
          setPdfRenderError(
            err instanceof Error
              ? err.message
              : 'Unable to rasterize PDF bytes; falling back to vector preview.'
          );
        }
      } else {
        setPdfPages([]);
      }

      void refreshCacheStats();
    } catch (err) {
      if (seq !== compileSeqRef.current) return;
      setCompileResult({
        ok: false,
        engine: activeTemplate.engine,
        sourceCode: '',
        durationMs: 0,
        cacheHit: false,
        warnings: [],
        error: err instanceof Error ? err.message : 'Compilation failed unexpectedly.',
      });
      setPdfPages([]);
    } finally {
      if (seq === compileSeqRef.current) {
        setIsCompiling(false);
      }
    }
  }, [activeTemplate, profile, tokens, locale, refreshCacheStats]);

  // Debounce profile/token edits; compile immediately when switching templates
  useEffect(() => {
    const templateChanged = lastTemplateIdRef.current !== activeTemplate.id;
    lastTemplateIdRef.current = activeTemplate.id;
    const delayMs = templateChanged ? 20 : 280;

    const timer = window.setTimeout(() => {
      void runCompilation();
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [runCompilation, activeTemplate.id]);

  const fileSlug = useMemo(() => {
    const name = (profile.basics.name || 'resume')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return `${name || 'resume'}-${activeTemplate.id}`;
  }, [profile.basics.name, activeTemplate.id]);

  function handleDownloadPdf() {
    if (!compileResult) return;
    if (compileResult.pdfBytes && compileResult.pdfBytes.byteLength > 0) {
      const copy = new Uint8Array(compileResult.pdfBytes.byteLength);
      copy.set(compileResult.pdfBytes);
      const blob = new Blob([copy.buffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileSlug}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      return;
    }

    // Graceful print-to-PDF fallback when only vector preview pages are available
    if (compileResult.svgPages && compileResult.svgPages.length > 0) {
      const win = window.open('', '_blank', 'noopener,noreferrer');
      if (!win) return;
      const pagesHtml = compileResult.svgPages
        .map(
          (svg) =>
            `<div class="page" style="page-break-after:always;display:flex;justify-content:center;">${svg}</div>`
        )
        .join('');
      win.document.write(
        `<!doctype html><html><head><title>${fileSlug}</title><style>@page{margin:0}body{margin:0;background:#fff}svg{width:100%;height:auto;display:block}</style></head><body>${pagesHtml}<script>window.onload=function(){window.print();}</script></body></html>`
      );
      win.document.close();
    }
  }

  function handleDownloadSource() {
    if (!compileResult?.sourceCode) return;
    const ext = activeTemplate.engine === 'latex' ? 'tex' : 'typ';
    const blob = new Blob([compileResult.sourceCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileSlug}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async function handleClearCache() {
    setClearingCache(true);
    try {
      await clearAllCompilerCaches();
      await refreshCacheStats();
    } finally {
      setClearingCache(false);
    }
  }

  const pageCount =
    pdfPages.length > 0 ? pdfPages.length : compileResult?.svgPages?.length ?? 0;
  const sourceExt = activeTemplate.engine === 'latex' ? '.tex' : '.typ';
  const hasRealPdf = Boolean(compileResult?.pdfBytes && compileResult.pdfBytes.byteLength > 0);
  const warningCount = compileResult?.warnings.length ?? 0;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#F2F1EE] text-stone-900">
      {/* Slim Single-Row Preview Toolbar (<= 5 visible controls) */}
      <div className="shrink-0 border-b border-stone-200/80 bg-[#F2F1EE]/95 backdrop-blur">
        <div className="flex h-11 items-center justify-between gap-2 px-3">
          {/* Control 1: Active Template Quick-Picker Pill */}
          <div ref={templateMenuRef} className="relative flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              aria-expanded={templateMenuOpen}
              aria-haspopup="menu"
              onClick={() => {
                setOverflowMenuOpen(false);
                setTemplateMenuOpen((prev) => !prev);
              }}
              className="inline-flex h-8 max-w-[160px] sm:max-w-[220px] items-center gap-1.5 rounded-md border border-stone-300/90 bg-white px-2.5 text-xs font-medium text-stone-900 hover:border-stone-400 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40"
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${
                  activeTemplate.engine === 'typst' ? 'bg-[#3730A3]' : 'bg-stone-700'
                }`}
              />
              <span className="truncate">{activeTemplate.name}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-stone-500" />
            </button>

            {isCompiling && (
              <Loader2
                aria-label="Updating preview"
                className="h-3.5 w-3.5 shrink-0 animate-spin text-[#3730A3]"
              />
            )}

            {!isCompiling && warningCount > 0 && (
              <button
                type="button"
                aria-expanded={showWarnings}
                onClick={() => setShowWarnings((w) => !w)}
                title={`${warningCount} typesetting notice${warningCount > 1 ? 's' : ''}`}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-amber-50 px-2 text-[11px] font-medium text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100"
              >
                <AlertTriangle className="h-3 w-3 shrink-0" />
                <span className="tabular-nums">{warningCount}</span>
              </button>
            )}

            {templateMenuOpen && (
              <div
                role="menu"
                className="absolute left-0 top-full mt-1.5 z-40 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-stone-200 bg-white shadow-xl overflow-hidden"
              >
                <div className="max-h-80 overflow-y-auto py-1.5 divide-y divide-stone-100">
                  {archetypeGroups.map((grp) => (
                    <div key={grp.key} className="py-1">
                      <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                        {grp.label}
                      </div>
                      {grp.templates.map((tpl) => {
                        const selected = tpl.id === activeTemplate.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={selected}
                            onClick={() => {
                              onSelectTemplate(tpl.id);
                              setTemplateMenuOpen(false);
                            }}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-left text-xs transition ${
                              selected
                                ? 'bg-indigo-50 text-[#3730A3] font-medium'
                                : 'text-stone-800 hover:bg-stone-50'
                            }`}
                          >
                            <span className="truncate">{tpl.name}</span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              <span className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[10px] text-stone-600">
                                {tpl.engine === 'typst' ? 'Typst' : 'LaTeX'}
                              </span>
                              {selected && <Check className="h-3.5 w-3.5 text-[#3730A3]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))}
                </div>
                {onOpenTemplateGallery && (
                  <div className="border-t border-stone-200 bg-stone-50 p-2">
                    <button
                      type="button"
                      onClick={() => {
                        setTemplateMenuOpen(false);
                        onOpenTemplateGallery();
                      }}
                      className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-[#3730A3] hover:bg-indigo-50 transition"
                    >
                      <span>Browse All {allTemplates.length} Templates</span>
                      <ExternalLink className="h-3 w-3" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Cluster: Control 2 (Page Counter), Control 3 (Zoom), Control 4 (Export PDF), Control 5 (Overflow) */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Control 2: Page Counter */}
            {viewMode === 'preview' && pageCount > 0 && (
              <span
                aria-label={`${pageCount} ${pageCount === 1 ? 'page' : 'pages'}`}
                className="hidden sm:inline-flex items-center px-1.5 font-code text-[11px] tabular-nums text-stone-600"
              >
                {pageCount === 1 ? '1 / 1' : `1 / ${pageCount}`}
              </span>
            )}

            {/* Control 3: Zoom Controls */}
            {viewMode === 'preview' && (
              <div className="inline-flex h-8 items-center rounded-md border border-stone-300/90 bg-white px-1">
                <button
                  type="button"
                  title="Zoom out"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.15).toFixed(2))))}
                  className="rounded p-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Reset zoom to fit"
                  onClick={() => setZoom(1)}
                  className="px-1.5 font-code text-[11px] tabular-nums text-stone-700 hover:text-stone-900"
                >
                  {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
                </button>
                <button
                  type="button"
                  title="Zoom in"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(1.9, Number((z + 0.15).toFixed(2))))}
                  className="rounded p-1 text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Control 4: Single Export PDF Button (Secondary outline — Editor Save is sole Primary CTA) */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!compileResult?.ok}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-900 hover:bg-stone-50 hover:border-stone-400 disabled:opacity-40 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40"
            >
              {hasRealPdf ? (
                <Download className="h-3.5 w-3.5 text-stone-700" />
              ) : (
                <Printer className="h-3.5 w-3.5 text-stone-700" />
              )}
              <span>Export PDF</span>
            </button>

            {/* Control 5: Overflow Menu (`⋯`) */}
            <div ref={overflowMenuRef} className="relative">
              <button
                type="button"
                aria-label="More preview options"
                aria-expanded={overflowMenuOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setTemplateMenuOpen(false);
                  const next = !overflowMenuOpen;
                  setOverflowMenuOpen(next);
                  if (next) void refreshCacheStats();
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-stone-300/90 bg-white text-stone-700 hover:bg-stone-50 hover:text-stone-900 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {overflowMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-1.5 z-40 w-64 rounded-xl border border-stone-200 bg-white p-1.5 shadow-xl space-y-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setViewMode((m) => (m === 'source' ? 'preview' : 'source'));
                      setOverflowMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-100"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Code2 className="h-3.5 w-3.5 text-stone-500" />
                      {viewMode === 'source'
                        ? 'Back to Document Preview'
                        : `View Source (${sourceExt})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={!compileResult?.sourceCode}
                    onClick={() => {
                      handleDownloadSource();
                      setOverflowMenuOpen(false);
                    }}
                    className="w-full flex items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5 text-stone-500" />
                    Download Source ({sourceExt})
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setOverflowMenuOpen(false);
                      void runCompilation();
                    }}
                    className="w-full flex items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs font-medium text-stone-800 hover:bg-stone-100"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 text-stone-500 ${isCompiling ? 'animate-spin' : ''}`} />
                    Recompile Document
                  </button>

                  <div className="my-1 border-t border-stone-200" />

                  {/* Quiet Typesetter & Local Cache Summary */}
                  <div className="px-2.5 py-1.5 space-y-1 text-[11px] text-stone-600">
                    <div className="flex items-center justify-between">
                      <span>Typesetter</span>
                      <span className="font-medium text-stone-800">
                        {engineDisplayName(compileResult, activeTemplate.engine)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Local preview cache</span>
                      <span className="font-code tabular-nums text-stone-800">
                        {cacheStats
                          ? `${cacheStats.entries} · ${formatBytes(cacheStats.totalBytes)}`
                          : 'Ready'}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={clearingCache}
                    onClick={() => void handleClearCache()}
                    className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {clearingCache ? 'Clearing Cache…' : 'Clear Local Cache'}
                  </button>

                  {onOpenCacheSettings && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setOverflowMenuOpen(false);
                        onOpenCacheSettings();
                      }}
                      className="w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-medium text-[#3730A3] hover:bg-indigo-50"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Settings2 className="h-3.5 w-3.5" />
                        Cache Settings
                      </span>
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible Typesetting Notices (only visible when expanded) */}
        {showWarnings && compileResult && compileResult.warnings.length > 0 && (
          <div
            role="status"
            className="border-t border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 space-y-1"
          >
            {compileResult.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-700" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Drafting Stage Viewport */}
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        {compileResult && !compileResult.ok && (
          <div
            role="alert"
            className="mx-auto mb-4 max-w-2xl rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-red-700" />
              Typesetting Error
            </div>
            <p className="font-code text-xs whitespace-pre-wrap text-red-800">
              {compileResult.error || 'Unable to render this template.'}
            </p>
          </div>
        )}

        {viewMode === 'source' ? (
          <div className="mx-auto max-w-4xl rounded-lg border border-stone-200 bg-white overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-stone-50 px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setViewMode('preview')}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-stone-800 hover:bg-stone-100"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to PDF
                </button>
                <span className="font-code text-xs text-stone-600">
                  {fileSlug}
                  {sourceExt}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (!compileResult?.sourceCode) return;
                    void navigator.clipboard?.writeText(compileResult.sourceCode);
                    setSourceCopied(true);
                    window.setTimeout(() => setSourceCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100"
                >
                  {sourceCopied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!compileResult?.sourceCode}
                  onClick={handleDownloadSource}
                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </button>
              </div>
            </div>
            <pre className="overflow-x-auto p-4 font-code text-xs leading-relaxed text-stone-800">
              {compileResult?.sourceCode || '// Waiting for document compilation…'}
            </pre>
          </div>
        ) : (
          <div
            className={`flex flex-col items-center gap-6 transition-opacity ${
              isCompiling ? 'opacity-75' : 'opacity-100'
            }`}
          >
            {pdfRenderError && (
              <div
                role="alert"
                className="max-w-xl rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900"
              >
                {pdfRenderError}
              </div>
            )}

            {/* Case 1: Compiled PDF rendered via PDF.js canvases */}
            {pdfPages.length > 0 &&
              pdfPages.map((page) => (
                <div key={page.pageNumber} className="flex flex-col items-center gap-2 w-full">
                  <div className="overflow-hidden rounded-[2px] bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 max-w-full">
                    <PdfCanvasMount page={page} zoom={zoom} />
                  </div>
                  <span className="font-code text-[11px] tabular-nums text-stone-500">
                    Page {page.pageNumber} of {pdfPages.length}
                  </span>
                </div>
              ))}

            {/* Case 2: Crisp Multi-Page Vector Preview (preserves full CJK glyphs) */}
            {pdfPages.length === 0 &&
              compileResult?.svgPages &&
              compileResult.svgPages.length > 0 &&
              compileResult.svgPages.map((svg, idx) => (
                <div key={idx} className="flex flex-col items-center gap-2 w-full">
                  <div
                    className="overflow-hidden rounded-[2px] bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 [&>svg]:w-full [&>svg]:h-auto [&>svg]:block"
                    style={{
                      width: zoom === 1 ? 'min(100%, 680px)' : `${Math.round(680 * zoom)}px`,
                      maxWidth: zoom <= 1 ? '100%' : 'none',
                    }}
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                  <span className="font-code text-[11px] tabular-nums text-stone-500">
                    Page {idx + 1} of {compileResult.svgPages?.length}
                  </span>
                </div>
              ))}

            {/* Initial Loading State */}
            {!compileResult && (
              <div className="flex flex-col items-center justify-center py-20 text-stone-600 gap-2.5">
                <Loader2 className="h-5 w-5 animate-spin text-[#3730A3]" />
                <p className="text-xs font-medium">Preparing document preview…</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default LivePreviewPane;
