import type * as PdfJsNamespace from 'pdfjs-dist';

type PdfJsModule = typeof PdfJsNamespace;

let cachedPdfJsPromise: Promise<PdfJsModule> | null = null;

/**
 * Lazily loads PDF.js and configures its worker safely for Vite browser bundles
 * as well as Node.js / Vitest runtimes (falling back to pdfjs-dist legacy build
 * when DOMMatrix is absent).
 */
async function loadPdfJs(): Promise<PdfJsModule> {
  if (cachedPdfJsPromise) return cachedPdfJsPromise;

  cachedPdfJsPromise = (async () => {
    const isBrowserWithDomMatrix =
      typeof window !== 'undefined' && typeof globalThis.DOMMatrix !== 'undefined';

    if (isBrowserWithDomMatrix) {
      const mod = await import('pdfjs-dist');
      if (!mod.GlobalWorkerOptions.workerSrc) {
        try {
          mod.GlobalWorkerOptions.workerSrc = new URL(
            'pdfjs-dist/build/pdf.worker.min.mjs',
            import.meta.url
          ).toString();
        } catch {
          mod.GlobalWorkerOptions.workerSrc =
            'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.7.284/build/pdf.worker.min.mjs';
        }
      }
      return mod;
    }

    const legacyMod = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsModule;
    if (!legacyMod.GlobalWorkerOptions.workerSrc) {
      try {
        legacyMod.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/legacy/build/pdf.worker.mjs',
          import.meta.url
        ).toString();
      } catch {
        // Leave default worker resolution
      }
    }
    return legacyMod;
  })();

  return cachedPdfJsPromise;
}

export interface PdfRenderOptions {
  scale?: number;
  maxPages?: number;
  devicePixelRatio?: number;
}

export interface RenderedPdfPage {
  pageNumber: number;
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  dataUrl?: string;
}

function toCopiedUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array {
  // Always clone bytes before handing to pdfjs-dist so transferring buffers to a Web Worker
  // never detaches the caller's Uint8Array (e.g., cached pdfBytes for 1-click download).
  if (input instanceof Uint8Array) {
    return new Uint8Array(input.slice());
  }
  return new Uint8Array(input.slice(0));
}

async function normalizePdfInput(
  fileOrBytes: File | Blob | Uint8Array | ArrayBuffer
): Promise<Uint8Array> {
  if (fileOrBytes instanceof Uint8Array || fileOrBytes instanceof ArrayBuffer) {
    return toCopiedUint8Array(fileOrBytes);
  }
  const buf = await fileOrBytes.arrayBuffer();
  return new Uint8Array(buf);
}

/**
 * Render all pages (up to maxPages) of a PDF byte buffer into crisp HiDPI HTMLCanvasElements.
 */
export async function renderPdfToCanvases(
  pdfBytes: Uint8Array | ArrayBuffer,
  options: PdfRenderOptions = {}
): Promise<RenderedPdfPage[]> {
  if (typeof document === 'undefined') {
    throw new Error('renderPdfToCanvases requires a browser DOM environment (document unavailable).');
  }

  const pdfjsLib = await loadPdfJs();

  const scale = options.scale ?? 1.5;
  const maxPages = options.maxPages ?? 20;
  const dpr =
    options.devicePixelRatio ??
    (typeof window !== 'undefined' && window.devicePixelRatio ? Math.min(window.devicePixelRatio, 2) : 1);

  const loadingTask = pdfjsLib.getDocument({
    data: toCopiedUint8Array(pdfBytes),
    useWorkerFetch: false,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  const pdfDoc = await loadingTask.promise;
  const rendered: RenderedPdfPage[] = [];

  try {
    const pageCount = Math.min(pdfDoc.numPages, maxPages);
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
      const page = await pdfDoc.getPage(pageNumber);
      const cssViewport = page.getViewport({ scale });
      const renderViewport = page.getViewport({ scale: scale * dpr });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      canvas.style.width = `${Math.floor(cssViewport.width)}px`;
      canvas.style.height = `${Math.floor(cssViewport.height)}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error(`Failed to acquire 2D canvas context for PDF page ${pageNumber}.`);
      }

      const renderTask = page.render({
        canvas,
        canvasContext: ctx,
        viewport: renderViewport,
      });
      await renderTask.promise;

      let dataUrl: string | undefined;
      try {
        dataUrl = canvas.toDataURL('image/png');
      } catch {
        dataUrl = undefined;
      }

      rendered.push({
        pageNumber,
        width: Math.floor(cssViewport.width),
        height: Math.floor(cssViewport.height),
        canvas,
        dataUrl,
      });

      page.cleanup();
    }
  } finally {
    await pdfDoc.destroy();
  }

  return rendered;
}

/**
 * Extract plain text from an uploaded PDF File/Blob or raw PDF byte buffer using PDF.js.
 * Preserves logical line breaks and multi-page boundaries for AI resume parsing.
 */
export async function extractTextFromPdf(
  fileOrBytes: File | Blob | Uint8Array | ArrayBuffer
): Promise<string> {
  const pdfjsLib = await loadPdfJs();

  const data = await normalizePdfInput(fileOrBytes);
  if (data.byteLength === 0) {
    return '';
  }

  const loadingTask = pdfjsLib.getDocument({
    data,
    useWorkerFetch: false,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });

  const pdfDoc = await loadingTask.promise;
  const pageTexts: string[] = [];

  try {
    for (let pageNumber = 1; pageNumber <= pdfDoc.numPages; pageNumber++) {
      const page = await pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent();

      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const rawItem of textContent.items) {
        if (!('str' in rawItem)) continue;
        const item = rawItem as {
          str: string;
          hasEOL?: boolean;
          transform?: number[];
        };
        const y = Array.isArray(item.transform) ? (item.transform[5] ?? null) : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = item.str;
        } else {
          if (currentLine && item.str && !currentLine.endsWith(' ') && !item.str.startsWith(' ')) {
            currentLine += ' ' + item.str;
          } else {
            currentLine += item.str;
          }
        }

        if (item.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = '';
          lastY = null;
        } else {
          lastY = y;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      pageTexts.push(lines.join('\n'));
      page.cleanup();
    }
  } finally {
    await pdfDoc.destroy();
  }

  return pageTexts.filter(Boolean).join('\n\n').trim();
}

/**
 * Return total page count of a PDF buffer without rendering canvases.
 */
export async function getPdfPageCount(pdfBytes: Uint8Array | ArrayBuffer): Promise<number> {
  const pdfjsLib = await loadPdfJs();
  const loadingTask = pdfjsLib.getDocument({
    data: toCopiedUint8Array(pdfBytes),
    useWorkerFetch: false,
    verbosity: pdfjsLib.VerbosityLevel.ERRORS,
  });
  const pdfDoc = await loadingTask.promise;
  try {
    return pdfDoc.numPages;
  } finally {
    await pdfDoc.destroy();
  }
}
