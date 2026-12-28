import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Database,
  Download,
  Eye,
  FileText,
  Loader2,
  Printer,
  RefreshCw,
  Trash2,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  CareerProfile,
  CompileResult,
  DesignTokens,
  LocaleCode,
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
}

interface CacheStatsSummary {
  backend: string;
  entries: number;
  totalBytes: number;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function subEngineLabel(result: CompileResult): { label: string; tone: string } {
  switch (result.subEngine) {
    case 'typst-wasm':
      return {
        label: 'Typst WASM',
        tone: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200',
      };
    case 'pdftex-wasm':
      return {
        label: 'LaTeX pdfTeX',
        tone: 'bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200',
      };
    case 'xetex-wasm':
      return {
        label: 'XeTeX CJK',
        tone: 'bg-violet-50 text-violet-800 ring-1 ring-violet-200',
      };
    default:
      return {
        label: 'Fast Preview',
        tone: 'bg-stone-100 text-stone-700 ring-1 ring-stone-200',
      };
  }
}

function PdfCanvasMount({ page, zoom }: { page: RenderedPdfPage; zoom: number }) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    host.innerHTML = '';
    const canvas = page.canvas;
    const baseDisplayWidth = Math.min(page.width, 580);
    canvas.style.width = `${Math.round(baseDisplayWidth * zoom)}px`;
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

  return <div ref={hostRef} className="leading-none max-w-full" />;
}

export function LivePreviewPane({
  profile,
  tokens,
  locale,
  activeTemplate,
  allTemplates,
  onSelectTemplate,
}: LivePreviewPaneProps) {
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview');
  const [zoom, setZoom] = useState<number>(1);
  const [isCompiling, setIsCompiling] = useState<boolean>(false);
  const [compileResult, setCompileResult] = useState<CompileResult | null>(null);
  const [pdfPages, setPdfPages] = useState<RenderedPdfPage[]>([]);
  const [pdfRenderError, setPdfRenderError] = useState<string | null>(null);
  const [sourceCopied, setSourceCopied] = useState(false);
  const [cacheStats, setCacheStats] = useState<CacheStatsSummary | null>(null);
  const [showCacheMenu, setShowCacheMenu] = useState(false);
  const [clearingCache, setClearingCache] = useState(false);
  const [showWarnings, setShowWarnings] = useState(false);

  const compileSeqRef = useRef(0);
  const lastTemplateIdRef = useRef(activeTemplate.id);

  const groupedTemplates = useMemo(() => {
    const typst = allTemplates.filter((t) => t.engine === 'typst' && !t.isCustom);
    const latex = allTemplates.filter((t) => t.engine === 'latex' && !t.isCustom);
    const custom = allTemplates.filter((t) => Boolean(t.isCustom));
    return { typst, latex, custom };
  }, [allTemplates]);

  const refreshCacheStats = useCallback(async () => {
    try {
      const stats = await getCombinedCacheStats();
      setCacheStats(stats);
    } catch {
      // Ignore stats error in restricted contexts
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
      // rasterize real WASM PDF bytes with PDF.js when produced by Typst/pdfTeX/XeTeX WASM.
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
            err instanceof Error ? err.message : 'Unable to rasterize PDF bytes; falling back to SVG preview.'
          );
        }
      } else {
        setPdfPages([]);
      }

      refreshCacheStats();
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

  useEffect(() => {
    void refreshCacheStats();
  }, [refreshCacheStats]);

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

    // Graceful print-to-PDF fallback when only SVG preview pages are available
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

  const badge = compileResult ? subEngineLabel(compileResult) : null;
  const pageCount =
    pdfPages.length > 0 ? pdfPages.length : compileResult?.svgPages?.length ?? 0;
  const sourceExt = activeTemplate.engine === 'latex' ? '.tex' : '.typ';
  const hasRealPdf = Boolean(compileResult?.pdfBytes && compileResult.pdfBytes.byteLength > 0);

  return (
    <div className="flex h-full flex-col bg-stone-100/70 text-stone-900">
      {/* Top Toolbar */}
      <div className="border-b border-stone-200 bg-white px-3.5 py-2.5 space-y-2.5">
        {/* Row 1: Template Picker & View Mode */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
            <select
              aria-label="Select template"
              value={activeTemplate.id}
              onChange={(e) => onSelectTemplate(e.target.value)}
              className="max-w-[200px] truncate rounded-md border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-900 focus:border-indigo-500 focus:bg-white focus:outline-none"
            >
              <optgroup label={`Typst Templates (${groupedTemplates.typst.length})`}>
                {groupedTemplates.typst.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </optgroup>
              <optgroup label={`LaTeX Templates (${groupedTemplates.latex.length})`}>
                {groupedTemplates.latex.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name}
                  </option>
                ))}
              </optgroup>
              {groupedTemplates.custom.length > 0 && (
                <optgroup label={`Custom Templates (${groupedTemplates.custom.length})`}>
                  {groupedTemplates.custom.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.engine})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/70 p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
                  viewMode === 'preview'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Eye className="h-3.5 w-3.5" /> Preview
              </button>
              <button
                type="button"
                onClick={() => setViewMode('source')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition ${
                  viewMode === 'source'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" /> Source {sourceExt}
              </button>
            </div>
          </div>

          {/* Export Buttons */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDownloadSource}
              disabled={!compileResult?.sourceCode}
              title={`Download ${sourceExt} source`}
              className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-40"
            >
              <Code2 className="h-3.5 w-3.5 text-stone-500" />
              <span>{sourceExt}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={!compileResult?.ok}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {hasRealPdf ? (
                <Download className="h-3.5 w-3.5" />
              ) : (
                <Printer className="h-3.5 w-3.5" />
              )}
              <span>{hasRealPdf ? 'Download PDF' : 'Export PDF'}</span>
            </button>
          </div>
        </div>

        {/* Row 2: Compilation Status Pill, Zoom, Cache Stats */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {isCompiling ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700 ring-1 ring-indigo-200">
                <Loader2 className="h-3 w-3 animate-spin" />
                Compiling {activeTemplate.engine === 'latex' ? 'LaTeX' : 'Typst'}…
              </span>
            ) : badge ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${badge.tone}`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {badge.label}
              </span>
            ) : null}

            {compileResult && !isCompiling && (
              <span className="font-code text-[11px] text-stone-500">
                {Math.round(compileResult.durationMs)}ms
              </span>
            )}

            {compileResult?.cacheHit && !isCompiling && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-amber-200/80">
                <Zap className="h-2.5 w-2.5" /> Cache Hit
              </span>
            )}

            {compileResult && compileResult.warnings.length > 0 && (
              <button
                type="button"
                onClick={() => setShowWarnings((w) => !w)}
                className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 hover:bg-amber-100"
              >
                <AlertTriangle className="h-3 w-3" />
                {compileResult.warnings.length} notice
                {compileResult.warnings.length > 1 ? 's' : ''}
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {viewMode === 'preview' && (
              <div className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-1.5 py-0.5">
                <button
                  type="button"
                  title="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                  className="rounded p-0.5 text-stone-600 hover:bg-stone-200/70"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Reset zoom"
                  onClick={() => setZoom(1)}
                  className="px-1 font-code text-[11px] text-stone-700 hover:text-stone-950"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  title="Zoom in"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                  className="rounded p-0.5 text-stone-600 hover:bg-stone-200/70"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {pageCount > 0 && viewMode === 'preview' && (
              <span className="font-code text-[11px] text-stone-500">
                {pageCount} {pageCount === 1 ? 'page' : 'pages'}
              </span>
            )}

            <button
              type="button"
              onClick={() => void runCompilation()}
              title="Recompile now"
              className="rounded-md border border-stone-200 bg-white p-1 text-stone-600 hover:bg-stone-50 hover:text-stone-900"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isCompiling ? 'animate-spin' : ''}`} />
            </button>

            {/* Local Cache Popover Toggle */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowCacheMenu((prev) => !prev);
                  void refreshCacheStats();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-white px-2 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-50"
              >
                <Database className="h-3 w-3 text-stone-500" />
                <span className="font-code">
                  {cacheStats ? formatBytes(cacheStats.totalBytes) : 'Cache'}
                </span>
              </button>

              {showCacheMenu && (
                <div className="absolute right-0 mt-1.5 w-64 rounded-lg border border-stone-200 bg-white p-3 shadow-lg z-30 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-stone-900">Local Compiler Cache</span>
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 font-code text-[10px] uppercase text-stone-600">
                      {cacheStats?.backend ?? 'memory'}
                    </span>
                  </div>
                  <div className="text-[11px] text-stone-600 space-y-0.5">
                    <div className="flex justify-between">
                      <span>Cached assets &amp; builds</span>
                      <span className="font-code font-medium text-stone-900">
                        {cacheStats?.entries ?? 0}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Local storage used</span>
                      <span className="font-code font-medium text-stone-900">
                        {formatBytes(cacheStats?.totalBytes ?? 0)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={clearingCache}
                    onClick={() => void handleClearCache()}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    {clearingCache ? 'Clearing…' : 'Clear Local Cache'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Collapsible Warnings */}
        {showWarnings && compileResult && compileResult.warnings.length > 0 && (
          <div className="rounded-md border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900 space-y-1">
            {compileResult.warnings.map((w, i) => (
              <div key={i} className="flex items-start gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Main Viewport */}
      <div className="flex-1 overflow-auto p-5">
        {compileResult && !compileResult.ok && (
          <div
            role="alert"
            className="mx-auto max-w-2xl rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 space-y-1.5"
          >
            <div className="flex items-center gap-2 font-semibold">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Compilation Error
            </div>
            <p className="font-code text-xs whitespace-pre-wrap text-rose-800">
              {compileResult.error || 'Unable to compile template.'}
            </p>
          </div>
        )}

        {viewMode === 'source' ? (
          <div className="mx-auto max-w-4xl rounded-lg border border-stone-200 bg-white shadow-xs overflow-hidden">
            <div className="flex items-center justify-between border-b border-stone-200 bg-stone-50 px-3.5 py-2">
              <span className="font-code text-xs text-stone-600">
                {fileSlug}
                {sourceExt} · {activeTemplate.engine.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={() => {
                  if (!compileResult?.sourceCode) return;
                  navigator.clipboard?.writeText(compileResult.sourceCode);
                  setSourceCopied(true);
                  setTimeout(() => setSourceCopied(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                {sourceCopied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" /> Copy Source
                  </>
                )}
              </button>
            </div>
            <pre className="overflow-x-auto p-4 font-code text-xs leading-relaxed text-stone-800">
              {compileResult?.sourceCode || '// Waiting for compilation...'}
            </pre>
          </div>
        ) : (
          <div
            className={`flex flex-col items-center gap-6 transition-opacity ${
              isCompiling ? 'opacity-70' : 'opacity-100'
            }`}
          >
            {pdfRenderError && (
              <div className="max-w-xl rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
                {pdfRenderError}
              </div>
            )}

            {/* Case 1: Native WASM PDF rendered via PDF.js canvases */}
            {pdfPages.length > 0 &&
              pdfPages.map((page) => (
                <div key={page.pageNumber} className="flex flex-col items-center gap-1.5">
                  <div className="overflow-hidden rounded-xs bg-white shadow-md ring-1 ring-stone-300/70">
                    <PdfCanvasMount page={page} zoom={zoom} />
                  </div>
                  <span className="font-code text-[11px] text-stone-400">
                    Page {page.pageNumber} of {pdfPages.length}
                  </span>
                </div>
              ))}

            {/* Case 2: Crisp Multi-Page SVG Preview */}
            {pdfPages.length === 0 &&
              compileResult?.svgPages &&
              compileResult.svgPages.length > 0 &&
              compileResult.svgPages.map((svg, idx) => (
                <div key={idx} className="flex flex-col items-center gap-1.5 w-full">
                  <div
                    className="overflow-hidden rounded-xs bg-white shadow-md ring-1 ring-stone-300/70 [&>svg]:w-full [&>svg]:h-auto [&>svg]:block"
                    style={{
                      width: `${Math.round(580 * zoom)}px`,
                      maxWidth: zoom <= 1 ? '100%' : 'none',
                    }}
                    dangerouslySetInnerHTML={{ __html: svg }}
                  />
                  <span className="font-code text-[11px] text-stone-400">
                    Page {idx + 1} of {compileResult.svgPages?.length}
                  </span>
                </div>
              ))}

            {/* Initial Loading State */}
            {!compileResult && (
              <div className="flex flex-col items-center justify-center py-20 text-stone-500 gap-2">
                <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
                <p className="text-xs font-medium">Preparing Live Preview…</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default LivePreviewPane;
