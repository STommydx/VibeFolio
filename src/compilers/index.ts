import type {
  CareerProfile,
  CompileResult,
  DesignTokens,
  LocaleCode,
  TemplateDefinition,
} from '../types/career';
import { TYPST_TEMPLATES, renderTypstSource } from './typst/templates';
import { compileTypst } from './typst/compiler';
import { LATEX_TEMPLATES, renderLatexSource } from './latex/templates';
import { compileLatex, clearLatexCompilerCache, getLatexCacheStats } from './latex/compiler';
import { clearCompilerCache as clearTypstCache, getCacheStats as getTypstCacheStats } from './cache';

export { TYPST_TEMPLATES, LATEX_TEMPLATES, renderTypstSource, renderLatexSource, compileTypst, compileLatex };
export { extractTextFromPdf, renderPdfToCanvases, getPdfPageCount } from './pdfPreview';

export const ALL_PREDEFINED_TEMPLATES: TemplateDefinition[] = [
  ...TYPST_TEMPLATES,
  ...LATEX_TEMPLATES,
];

export function findTemplateById(
  templateId: string,
  customTemplates: TemplateDefinition[] = []
): TemplateDefinition {
  const custom = customTemplates.find((t) => t.id === templateId);
  if (custom) return custom;
  const builtin = ALL_PREDEFINED_TEMPLATES.find((t) => t.id === templateId);
  if (builtin) return builtin;
  const fallback = TYPST_TEMPLATES[0];
  if (!fallback) {
    throw new Error(`No predefined templates registered (requested "${templateId}").`);
  }
  return fallback;
}

export function renderAnyTemplateSource(
  template: TemplateDefinition,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): string {
  if (template.engine === 'latex') {
    return renderLatexSource(template.id, profile, tokens, locale, template.customSource);
  }
  return renderTypstSource(template.id, profile, tokens, locale, template.customSource);
}

export async function compileAnyTemplate(
  template: TemplateDefinition,
  profile: CareerProfile,
  tokens: DesignTokens,
  locale: LocaleCode
): Promise<CompileResult> {
  if (template.engine === 'latex') {
    return compileLatex(template.id, profile, tokens, locale, template.customSource);
  }
  return compileTypst(template.id, profile, tokens, locale, template.customSource);
}

export async function getCombinedCacheStats() {
  const [typstStats, latexStats] = await Promise.all([
    getTypstCacheStats().catch(() => ({ backend: 'memory' as const, entryCount: 0, totalBytes: 0, keys: [] })),
    Promise.resolve(getLatexCacheStats()),
  ]);
  return {
    backend: typstStats.backend,
    entries: typstStats.entryCount + latexStats.memoryEntries,
    totalBytes: typstStats.totalBytes + latexStats.memoryBytes,
  };
}

export async function clearAllCompilerCaches(): Promise<void> {
  await Promise.all([
    clearTypstCache().catch(() => {}),
    clearLatexCompilerCache().catch(() => {}),
  ]);
}
