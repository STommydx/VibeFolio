import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  type CareerProfile,
  type CompileEngine,
  type CompileResult,
  type DesignTokens,
  type LocaleCode,
  type SanitizerFinding,
  type TemplateArchetype,
  type TemplateDefinition,
} from '../../types/career';
import { sanitizeTemplateSource } from '../../lib/texSanitizer';
import { validateTemplateServerSide } from '../../lib/firestoreService';
import { compileAnyTemplate, renderPdfToCanvases } from '../../compilers/index';

export { DesignTokensPanel } from './DesignTokensPanel';
export type { DesignTokensPanelProps } from './DesignTokensPanel';

export interface TemplateStudioPanelProps {
  mode: 'gallery' | 'studio';
  initialTemplateId?: string;
  activeBranchName: string;
  activeProfile: CareerProfile;
  locale: LocaleCode;
  tokens: DesignTokens;
  onChangeTokens: (next: DesignTokens) => void;
  activeTemplate: TemplateDefinition;
  builtinTemplates: TemplateDefinition[];
  customTemplates: TemplateDefinition[];
  publicTemplates: TemplateDefinition[];
  currentUserUid?: string;
  currentUserName?: string;
  onSelectTemplate: (id: string) => void;
  onSaveCustomTemplate: (tpl: TemplateDefinition) => Promise<void>;
  onDeleteCustomTemplate?: (id: string) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onNavigate: (path: string) => void;
}

type GallerySourceFilter = 'all' | 'builtin' | 'mine' | 'community';

const ARCHETYPE_LABELS: Record<TemplateArchetype, string> = {
  'classic-single': 'Classic Single-Column',
  'modern-sidebar': 'Modern Sidebar',
  'academic-cv': 'Academic CV',
  'swiss-grid': 'Swiss Editorial Grid',
  'executive-serif': 'Executive Serif',
  'tech-ats': 'Tech / ATS Minimalist',
  'compact-dense': 'Compact One-Pager',
  'split-header': 'Asymmetric Split Header',
  'timeline-narrative': 'Timeline Narrative',
  'cjk-bilingual': 'CJK-First / Bilingual',
};

const ALL_ARCHETYPES: TemplateArchetype[] = [
  'classic-single',
  'modern-sidebar',
  'academic-cv',
  'swiss-grid',
  'executive-serif',
  'tech-ats',
  'compact-dense',
  'split-header',
  'timeline-narrative',
  'cjk-bilingual',
];

const STARTER_TYPST_SOURCE = `// Custom VibeFolio Typst Template
// Injected bindings: profile, tokens, headings, accent, body-color
#set page(paper: if tokens.pageSize == "a4" { "a4" } else { "us-letter" }, margin: 1.6cm)
#set text(size: tokens.fontSizePt * 1pt, fill: body-color)
#set par(leading: (tokens.lineHeight - 0.55) * 1em)

#grid(
  columns: (1fr, auto),
  align: (left + bottom, right + bottom),
  [
    #text(size: 20pt, weight: "bold", fill: accent)[#profile.basics.name]
    #linebreak()
    #text(size: 10.5pt, fill: luma(90))[#profile.basics.label]
  ],
  [
    #text(size: 8.5pt, fill: luma(100))[
      #profile.basics.email
      #if profile.basics.url != none and profile.basics.url != "" [ · #profile.basics.url ]
    ]
  ]
)

#line(length: 100%, stroke: 0.75pt + accent)
#v(6pt)

#if profile.basics.summary != "" [
  #text(size: 9.5pt)[#profile.basics.summary]
  #v(8pt)
]

#if profile.work.len() > 0 [
  #text(size: 10pt, weight: "bold", fill: accent, tracking: 0.08em)[#upper(headings.work)]
  #v(4pt)
  #for item in profile.work [
    #grid(
      columns: (1fr, auto),
      [*#item.position* — #item.company],
      [#text(size: 8.5pt, fill: luma(110))[#item.startDate – #if item.endDate != none and item.endDate != "" { item.endDate } else { "Present" }]]
    )
    #for h in item.highlights [
      - #h
    ]
    #v(4pt)
  ]
]

#if profile.education.len() > 0 [
  #text(size: 10pt, weight: "bold", fill: accent, tracking: 0.08em)[#upper(headings.education)]
  #v(4pt)
  #for edu in profile.education [
    #grid(
      columns: (1fr, auto),
      [*#edu.institution* — #edu.studyType in #edu.area],
      [#text(size: 8.5pt, fill: luma(110))[#edu.startDate – #edu.endDate]]
    )
    #v(3pt)
  ]
]
`;

const STARTER_LATEX_SOURCE = `% Custom VibeFolio LaTeX Template
% Mustache bindings: {{basics.name}}, {{basics.label}}, {{basics.email}}, {{basics.summary}},
% {{tokens.accentColor}}, {{tokens.textColor}}, {{sections.body}}, {{sections.work}}, {{headings.work}}
\\documentclass[10pt,letterpaper]{article}
\\usepackage[margin=0.65in]{geometry}
\\usepackage[T1]{fontenc}
\\usepackage{xcolor}
\\usepackage{hyperref}
\\definecolor{vfaccent}{HTML}{ {{tokens.accentColor}} }
\\definecolor{vftext}{HTML}{ {{tokens.textColor}} }
\\pagestyle{empty}
\\setlength{\\parindent}{0pt}
\\newcommand{\\vfsecgap}{8pt}

\\begin{document}
\\color{vftext}
{\\LARGE\\bfseries\\color{vfaccent} {{basics.name}} }\\\\[2pt]
{\\small\\itshape {{basics.label}} }\\hfill{\\footnotesize {{basics.email}} \\quad {{basics.location}} }\\\\
{\\color{vfaccent}\\rule{\\linewidth}{0.8pt}}

\\vspace{6pt}
{{basics.summary}}

\\vspace{8pt}
{{sections.body}}
\\end{document}
`;

function createForkSource(tpl: TemplateDefinition): string {
  if (tpl.customSource && tpl.customSource.trim().length > 0) {
    return tpl.customSource;
  }
  const headerComment =
    tpl.engine === 'typst'
      ? `// Forked from: ${tpl.name} (${tpl.archetype})\n`
      : `% Forked from: ${tpl.name} (${tpl.archetype})\n`;
  return headerComment + (tpl.engine === 'typst' ? STARTER_TYPST_SOURCE : STARTER_LATEX_SOURCE);
}

function ArchetypeThumb({ archetype, accent }: { archetype: TemplateArchetype; accent: string }) {
  const safeAccent = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#1e3a5f';

  if (archetype === 'modern-sidebar') {
    return (
      <div className="h-24 w-full rounded-md border border-stone-200 bg-white overflow-hidden flex">
        <div className="w-[32%] h-full p-2 space-y-1.5" style={{ backgroundColor: `${safeAccent}14` }}>
          <div className="h-2 w-10 rounded-sm" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-8 rounded-sm bg-stone-400/60" />
          <div className="pt-1.5 space-y-1">
            <div className="h-1 w-full rounded-sm bg-stone-300" />
            <div className="h-1 w-3/4 rounded-sm bg-stone-300" />
            <div className="h-1 w-5/6 rounded-sm bg-stone-300" />
          </div>
        </div>
        <div className="flex-1 p-2 space-y-1.5">
          <div className="h-1.5 w-16 rounded-sm" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-full rounded-sm bg-stone-200" />
          <div className="h-1 w-5/6 rounded-sm bg-stone-200" />
          <div className="h-1.5 w-12 rounded-sm mt-2" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-full rounded-sm bg-stone-200" />
        </div>
      </div>
    );
  }

  if (archetype === 'split-header') {
    return (
      <div className="h-24 w-full rounded-md border border-stone-200 bg-white overflow-hidden flex flex-col">
        <div className="h-8 w-full px-2.5 py-2 flex items-center justify-between" style={{ backgroundColor: safeAccent }}>
          <div className="space-y-1">
            <div className="h-1.5 w-16 rounded-sm bg-white" />
            <div className="h-1 w-10 rounded-sm bg-white/60" />
          </div>
          <div className="space-y-1 items-end flex flex-col">
            <div className="h-1 w-10 rounded-sm bg-white/80" />
            <div className="h-1 w-8 rounded-sm bg-white/60" />
          </div>
        </div>
        <div className="flex-1 p-2.5 space-y-1.5">
          <div className="h-1.5 w-14 rounded-sm" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-full rounded-sm bg-stone-200" />
          <div className="h-1 w-4/5 rounded-sm bg-stone-200" />
        </div>
      </div>
    );
  }

  if (archetype === 'swiss-grid') {
    return (
      <div className="h-24 w-full rounded-md border border-stone-200 bg-white p-2.5 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: safeAccent }}>
          <div className="h-2 w-16 rounded-sm bg-stone-800" />
          <div className="h-1 w-10 rounded-sm bg-stone-400" />
        </div>
        <div className="grid grid-cols-4 gap-2 flex-1">
          <div className="col-span-1 space-y-1.5">
            <div className="h-1.5 w-full rounded-sm" style={{ backgroundColor: safeAccent }} />
            <div className="h-1 w-3/4 rounded-sm bg-stone-300" />
          </div>
          <div className="col-span-3 space-y-1">
            <div className="h-1 w-full rounded-sm bg-stone-300" />
            <div className="h-1 w-5/6 rounded-sm bg-stone-200" />
            <div className="h-1 w-full rounded-sm bg-stone-200" />
          </div>
        </div>
      </div>
    );
  }

  if (archetype === 'timeline-narrative') {
    return (
      <div className="h-24 w-full rounded-md border border-stone-200 bg-white p-2.5 flex flex-col gap-2">
        <div className="h-2 w-16 rounded-sm bg-stone-800" />
        <div className="flex gap-2.5 flex-1 pl-2">
          <div className="w-0.5 h-full relative" style={{ backgroundColor: `${safeAccent}55` }}>
            <div className="w-1.5 h-1.5 rounded-full -left-[2px] top-0.5 absolute" style={{ backgroundColor: safeAccent }} />
            <div className="w-1.5 h-1.5 rounded-full -left-[2px] top-7 absolute" style={{ backgroundColor: safeAccent }} />
          </div>
          <div className="flex-1 space-y-1.5">
            <div className="h-1.5 w-20 rounded-sm bg-stone-400" />
            <div className="h-1 w-full rounded-sm bg-stone-200" />
            <div className="h-1.5 w-16 rounded-sm bg-stone-400" />
          </div>
        </div>
      </div>
    );
  }

  if (archetype === 'compact-dense') {
    return (
      <div className="h-24 w-full rounded-md border border-stone-200 bg-white p-2 flex flex-col gap-1.5">
        <div className="h-1.5 w-20 rounded-sm" style={{ backgroundColor: safeAccent }} />
        <div className="grid grid-cols-2 gap-2 flex-1">
          <div className="space-y-1">
            <div className="h-1 w-full rounded-sm bg-stone-300" />
            <div className="h-1 w-5/6 rounded-sm bg-stone-200" />
            <div className="h-1 w-full rounded-sm bg-stone-200" />
            <div className="h-1 w-4/5 rounded-sm bg-stone-200" />
          </div>
          <div className="space-y-1">
            <div className="h-1 w-full rounded-sm bg-stone-300" />
            <div className="h-1 w-3/4 rounded-sm bg-stone-200" />
            <div className="h-1 w-full rounded-sm bg-stone-200" />
            <div className="h-1 w-5/6 rounded-sm bg-stone-200" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-24 w-full rounded-md border border-stone-200 bg-white p-2.5 flex flex-col gap-2">
      <div className="flex flex-col items-center gap-1 border-b border-stone-200 pb-1.5">
        <div className="h-2 w-20 rounded-sm" style={{ backgroundColor: safeAccent }} />
        <div className="h-1 w-28 rounded-sm bg-stone-300" />
      </div>
      <div className="space-y-1">
        <div className="h-1.5 w-14 rounded-sm" style={{ backgroundColor: safeAccent }} />
        <div className="h-1 w-full rounded-sm bg-stone-200" />
        <div className="h-1 w-11/12 rounded-sm bg-stone-200" />
        <div className="h-1 w-4/5 rounded-sm bg-stone-200" />
      </div>
    </div>
  );
}

export function TemplateStudioPanel({
  mode,
  initialTemplateId,
  activeBranchName,
  activeProfile,
  locale,
  tokens,
  onChangeTokens: _onChangeTokens,
  activeTemplate,
  builtinTemplates,
  customTemplates,
  publicTemplates,
  currentUserUid,
  currentUserName,
  onSelectTemplate,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onRequireSignIn,
  onNavigate,
}: TemplateStudioPanelProps) {
  // Gallery filters
  const [engineFilter, setEngineFilter] = useState<'all' | CompileEngine>('all');
  const [sourceFilter, setSourceFilter] = useState<GallerySourceFilter>('all');
  const [archetypeFilter, setArchetypeFilter] = useState<'all' | TemplateArchetype>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [galleryToast, setGalleryToast] = useState<string | null>(null);

  // Live Preview Modal state (Gallery mode)
  const [previewTarget, setPreviewTarget] = useState<TemplateDefinition | null>(null);
  const [previewCompiling, setPreviewCompiling] = useState(false);
  const [previewResult, setPreviewResult] = useState<CompileResult | null>(null);
  const [previewPdfUrls, setPreviewPdfUrls] = useState<string[]>([]);

  // Studio Code Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('Untitled Typst Layout');
  const [draftEngine, setDraftEngine] = useState<CompileEngine>('typst');
  const [draftArchetype, setDraftArchetype] = useState<TemplateArchetype>('classic-single');
  const [draftDescription, setDraftDescription] = useState(
    'Custom layout authored in VibeFolio Template Studio.'
  );
  const [draftIsPublic, setDraftIsPublic] = useState(false);
  const [draftForkedFrom, setDraftForkedFrom] = useState<string | undefined>(undefined);
  const [draftSource, setDraftSource] = useState(STARTER_TYPST_SOURCE);
  const [showBindingsHelp, setShowBindingsHelp] = useState(false);
  const [showStudioPreview, setShowStudioPreview] = useState(true);
  const [confirmStudioDelete, setConfirmStudioDelete] = useState(false);

  const [savingTemplate, setSavingTemplate] = useState(false);
  const [validatingServer, setValidatingServer] = useState(false);
  const [serverFindings, setServerFindings] = useState<SanitizerFinding[]>([]);
  const [editorStatus, setEditorStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  // Studio Live Preview state
  const [studioCompiling, setStudioCompiling] = useState(false);
  const [studioCompileResult, setStudioCompileResult] = useState<CompileResult | null>(null);
  const [studioPdfUrls, setStudioPdfUrls] = useState<string[]>([]);

  const lastInitKeyRef = useRef<string | null>(null);

  // Deduplicated gallery catalog
  const galleryTemplates = useMemo(() => {
    const map = new Map<string, TemplateDefinition & { origin: 'builtin' | 'mine' | 'community' }>();
    for (const tpl of builtinTemplates) {
      map.set(tpl.id, { ...tpl, origin: 'builtin' });
    }
    for (const tpl of publicTemplates) {
      if (!map.has(tpl.id)) {
        const isMine = Boolean(currentUserUid && tpl.ownerId === currentUserUid);
        map.set(tpl.id, { ...tpl, isCustom: true, origin: isMine ? 'mine' : 'community' });
      }
    }
    for (const tpl of customTemplates) {
      map.set(tpl.id, { ...tpl, isCustom: true, origin: 'mine' });
    }
    return Array.from(map.values());
  }, [builtinTemplates, customTemplates, publicTemplates, currentUserUid]);

  // Synchronize studio editor state when entering studio mode or changing initialTemplateId
  useEffect(() => {
    if (mode !== 'studio') {
      lastInitKeyRef.current = null;
      return;
    }
    const initKey = `${initialTemplateId ?? '__new__'}::${currentUserUid ?? ''}`;
    if (lastInitKeyRef.current === initKey) return;
    lastInitKeyRef.current = initKey;

    setServerFindings([]);
    setEditorStatus(null);
    setConfirmStudioDelete(false);

    if (!initialTemplateId) {
      setEditingId(null);
      setDraftName('Untitled Typst Layout');
      setDraftEngine('typst');
      setDraftArchetype('classic-single');
      setDraftDescription('Custom content-agnostic layout created in Template Studio.');
      setDraftIsPublic(false);
      setDraftForkedFrom(undefined);
      setDraftSource(STARTER_TYPST_SOURCE);
      return;
    }

    const found = galleryTemplates.find((t) => t.id === initialTemplateId);
    if (!found) return;

    const isOwned = Boolean(currentUserUid && found.ownerId === currentUserUid && found.isCustom);
    if (isOwned) {
      // Edit in-place, preserving forkedFrom immutably
      setEditingId(found.id);
      setDraftName(found.name);
      setDraftEngine(found.engine);
      setDraftArchetype(found.archetype);
      setDraftDescription(found.description || '');
      setDraftIsPublic(Boolean(found.isPublic));
      setDraftForkedFrom(found.forkedFrom);
      setDraftSource(
        found.customSource || (found.engine === 'typst' ? STARTER_TYPST_SOURCE : STARTER_LATEX_SOURCE)
      );
    } else {
      // Remix into a new custom template preserving forkedFrom attribution
      setEditingId(null);
      setDraftName(`${found.name} (Remix)`);
      setDraftEngine(found.engine);
      setDraftArchetype(found.archetype);
      setDraftDescription(found.description || `Remixed from ${found.name}.`);
      setDraftIsPublic(false);
      setDraftForkedFrom(found.id);
      setDraftSource(createForkSource(found));
    }
  }, [mode, initialTemplateId, currentUserUid, galleryTemplates]);

  // Live client-side TeX / Typst sanitizer
  const clientSanitizer = useMemo(
    () => sanitizeTemplateSource(draftEngine, draftSource),
    [draftEngine, draftSource]
  );

  const allEditorFindings = useMemo(() => {
    const merged: Array<SanitizerFinding & { source: 'client' | 'server' }> =
      clientSanitizer.findings.map((f) => ({
        ...f,
        source: 'client',
      }));
    for (const sf of serverFindings) {
      if (!merged.some((m) => m.code === sf.code && m.line === sf.line)) {
        merged.push({ ...sf, source: 'server' });
      }
    }
    return merged;
  }, [clientSanitizer.findings, serverFindings]);

  const errorCount = allEditorFindings.filter((f) => f.severity === 'error').length;
  const warningCount = allEditorFindings.filter((f) => f.severity === 'warning').length;

  // Esc key closes Preview modal
  useEffect(() => {
    if (!previewTarget) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setPreviewTarget(null);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewTarget]);

  // Compile template for Gallery Preview Modal
  useEffect(() => {
    if (!previewTarget) {
      setPreviewResult(null);
      setPreviewPdfUrls([]);
      return;
    }

    let cancelled = false;
    setPreviewCompiling(true);
    setPreviewResult(null);
    setPreviewPdfUrls([]);

    const mergedTokens: DesignTokens = {
      ...tokens,
      ...(previewTarget.defaultTokens ?? {}),
    };

    compileAnyTemplate(previewTarget, activeProfile, mergedTokens, locale)
      .then(async (res) => {
        if (cancelled) return;
        setPreviewResult(res);
        if (res.pdfBytes && res.pdfBytes.byteLength > 0) {
          try {
            const pages = await renderPdfToCanvases(res.pdfBytes, { scale: 1.35 });
            if (!cancelled) {
              setPreviewPdfUrls(pages.map((p) => p.dataUrl || '').filter(Boolean));
            }
          } catch {
            if (!cancelled) setPreviewPdfUrls([]);
          }
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setPreviewResult({
          ok: false,
          engine: previewTarget.engine,
          sourceCode: '',
          durationMs: 0,
          cacheHit: false,
          warnings: [],
          error: err instanceof Error ? err.message : 'Unable to compile preview.',
        });
      })
      .finally(() => {
        if (!cancelled) setPreviewCompiling(false);
      });

    return () => {
      cancelled = true;
    };
  }, [previewTarget, activeProfile, tokens, locale]);

  // Compile draft preview inside Studio mode
  const runStudioCompile = useCallback(async () => {
    if (!clientSanitizer.safe) {
      setStudioCompileResult(null);
      setStudioPdfUrls([]);
      return;
    }
    setStudioCompiling(true);
    const previewDef: TemplateDefinition = {
      id: editingId || 'studio-preview',
      name: draftName.trim() || 'Preview',
      engine: draftEngine,
      archetype: draftArchetype,
      description: draftDescription,
      tags: ['custom', draftEngine],
      supportsCjk: true,
      isCustom: true,
      customSource: draftSource,
    };
    try {
      const res = await compileAnyTemplate(previewDef, activeProfile, tokens, locale);
      setStudioCompileResult(res);
      if (res.pdfBytes && res.pdfBytes.byteLength > 0) {
        try {
          const pages = await renderPdfToCanvases(res.pdfBytes, { scale: 1.25 });
          setStudioPdfUrls(pages.map((p) => p.dataUrl || '').filter(Boolean));
        } catch {
          setStudioPdfUrls([]);
        }
      } else {
        setStudioPdfUrls([]);
      }
    } catch (err: unknown) {
      setStudioCompileResult({
        ok: false,
        engine: draftEngine,
        sourceCode: '',
        durationMs: 0,
        cacheHit: false,
        warnings: [],
        error: err instanceof Error ? err.message : 'Compilation failed.',
      });
      setStudioPdfUrls([]);
    } finally {
      setStudioCompiling(false);
    }
  }, [
    clientSanitizer.safe,
    editingId,
    draftName,
    draftEngine,
    draftArchetype,
    draftDescription,
    draftSource,
    activeProfile,
    tokens,
    locale,
  ]);

  useEffect(() => {
    if (mode !== 'studio' || !showStudioPreview) return;
    const timer = window.setTimeout(() => {
      void runStudioCompile();
    }, 500);
    return () => window.clearTimeout(timer);
  }, [mode, showStudioPreview, runStudioCompile]);

  const filteredGallery = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return galleryTemplates.filter((tpl) => {
      if (engineFilter !== 'all' && tpl.engine !== engineFilter) return false;
      if (sourceFilter !== 'all' && tpl.origin !== sourceFilter) return false;
      if (archetypeFilter !== 'all' && tpl.archetype !== archetypeFilter) return false;
      if (q) {
        const hay = [
          tpl.name,
          tpl.description,
          tpl.archetype,
          ARCHETYPE_LABELS[tpl.archetype] || '',
          tpl.authorName || '',
          ...(tpl.tags || []),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [galleryTemplates, engineFilter, sourceFilter, archetypeFilter, searchQuery]);

  function startNewStarter(engine: CompileEngine) {
    setEditingId(null);
    setDraftName(engine === 'typst' ? 'Untitled Typst Layout' : 'Untitled LaTeX Layout');
    setDraftEngine(engine);
    setDraftArchetype('classic-single');
    setDraftDescription('Custom content-agnostic layout created in Template Studio.');
    setDraftIsPublic(false);
    setDraftForkedFrom(undefined);
    setDraftSource(engine === 'typst' ? STARTER_TYPST_SOURCE : STARTER_LATEX_SOURCE);
    setServerFindings([]);
    setEditorStatus(null);
    setConfirmStudioDelete(false);
  }

  function loadOwnedInStudio(tpl: TemplateDefinition) {
    setEditingId(tpl.id);
    setDraftName(tpl.name);
    setDraftEngine(tpl.engine);
    setDraftArchetype(tpl.archetype);
    setDraftDescription(tpl.description || '');
    setDraftIsPublic(Boolean(tpl.isPublic));
    setDraftForkedFrom(tpl.forkedFrom);
    setDraftSource(tpl.customSource || (tpl.engine === 'typst' ? STARTER_TYPST_SOURCE : STARTER_LATEX_SOURCE));
    setServerFindings([]);
    setEditorStatus(null);
    setConfirmStudioDelete(false);
  }

  async function handleValidateOnly() {
    setEditorStatus(null);
    setServerFindings([]);
    if (!clientSanitizer.safe) {
      setEditorStatus({
        type: 'error',
        message: 'Resolve client-side security sanitizer errors before validating on the server.',
      });
      return;
    }
    const signedIn = await onRequireSignIn();
    if (!signedIn) return;
    setValidatingServer(true);
    try {
      const serverCheck = await validateTemplateServerSide(draftEngine, draftSource);
      setServerFindings(serverCheck.findings || []);
      if (serverCheck.safe) {
        setEditorStatus({
          type: 'success',
          message: 'Server security sanitizer passed — template is safe to save and publish.',
        });
      } else {
        setEditorStatus({
          type: 'error',
          message: 'Server sanitizer flagged blocked primitives. Review the findings below.',
        });
      }
    } catch (err: unknown) {
      setEditorStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to reach template validator.',
      });
    } finally {
      setValidatingServer(false);
    }
  }

  const handleSaveCustom = useCallback(async () => {
    setEditorStatus(null);
    setServerFindings([]);

    const trimmedName = draftName.trim();
    if (!trimmedName) {
      setEditorStatus({ type: 'error', message: 'Please provide a template name before saving.' });
      return;
    }

    if (!clientSanitizer.safe) {
      setEditorStatus({
        type: 'error',
        message: 'Resolve all sanitizer security errors before saving this template.',
      });
      return;
    }

    const signedIn = await onRequireSignIn();
    if (!signedIn) {
      setEditorStatus({ type: 'error', message: 'Sign in with Google to save custom templates.' });
      return;
    }

    setSavingTemplate(true);
    try {
      const serverCheck = await validateTemplateServerSide(draftEngine, draftSource);
      setServerFindings(serverCheck.findings || []);
      if (!serverCheck.safe) {
        setEditorStatus({
          type: 'error',
          message: 'Server validation rejected unsafe primitives. Review the security findings below.',
        });
        return;
      }

      const id =
        editingId ||
        `custom-${draftEngine}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      const templateObj: TemplateDefinition = {
        id,
        name: trimmedName,
        engine: draftEngine,
        archetype: draftArchetype,
        description: draftDescription.trim() || 'Custom template authored in VibeFolio.',
        tags: ['custom', draftEngine, draftArchetype],
        supportsCjk: true,
        isCustom: true,
        ownerId: currentUserUid,
        authorName: currentUserName || 'VibeFolio Member',
        isPublic: draftIsPublic,
        forkedFrom: draftForkedFrom,
        defaultTokens: {
          fontFamily: tokens.fontFamily,
          headingFont: tokens.headingFont,
          accentColor: tokens.accentColor,
          textColor: tokens.textColor,
          pageSize: tokens.pageSize,
          marginPreset: tokens.marginPreset,
        },
        customSource: draftSource,
      };

      await onSaveCustomTemplate(templateObj);
      setEditingId(id);
      onSelectTemplate(id);
      setEditorStatus({
        type: 'success',
        message: draftIsPublic
          ? 'Template validated, applied, and published to the Community Gallery.'
          : 'Template validated, saved to your library, and applied.',
      });
    } catch (err: unknown) {
      setEditorStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to validate or save custom template.',
      });
    } finally {
      setSavingTemplate(false);
    }
  }, [
    draftName,
    clientSanitizer.safe,
    onRequireSignIn,
    draftEngine,
    draftSource,
    editingId,
    draftArchetype,
    draftDescription,
    currentUserUid,
    currentUserName,
    draftIsPublic,
    draftForkedFrom,
    tokens,
    onSaveCustomTemplate,
    onSelectTemplate,
  ]);

  // Cmd/Ctrl + S saves in Studio mode
  useEffect(() => {
    if (mode !== 'studio') return;
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!savingTemplate && clientSanitizer.safe) {
          void handleSaveCustom();
        }
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, savingTemplate, clientSanitizer.safe, handleSaveCustom]);

  async function handleDeleteTemplate(id: string) {
    if (!onDeleteCustomTemplate) return;
    const signedIn = await onRequireSignIn();
    if (!signedIn) return;
    setDeletingId(id);
    try {
      await onDeleteCustomTemplate(id);
      setConfirmDeleteId(null);
      setConfirmStudioDelete(false);
      if (editingId === id) {
        setEditingId(null);
        onNavigate('/templates');
      }
    } catch (err: unknown) {
      setEditorStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to delete custom template.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  function handleApplyFromGallery(tpl: TemplateDefinition) {
    onSelectTemplate(tpl.id);
    setGalleryToast(`Applied "${tpl.name}" to ${activeBranchName}.`);
  }

  // ==================== MODE 1: FULL-WIDTH TEMPLATE GALLERY (/templates) ====================
  if (mode === 'gallery') {
    const communityCount = galleryTemplates.filter((t) => t.origin === 'community').length;

    return (
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-8 space-y-6 text-stone-900">
        {/* Page Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-editorial text-[1.75rem] leading-[2.125rem] font-semibold tracking-[-0.02em] text-stone-900">
              Templates
            </h1>
            <p className="text-sm text-stone-600">
              20 built-in Typst &amp; LaTeX layouts plus custom and community designs.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-stone-200 text-xs text-stone-600">
              <span>Applying to:</span>
              <span className="font-medium text-stone-900">{activeBranchName}</span>
            </span>

            <button
              type="button"
              onClick={() => onNavigate('/templates/studio')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 focus-visible:ring-offset-1"
            >
              <Plus className="w-4 h-4" />
              Create Custom Template
            </button>
          </div>
        </div>

        {/* Toast confirmation after applying a template */}
        {galleryToast && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{galleryToast}</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/editor')}
                className="font-medium text-emerald-900 underline hover:text-emerald-950"
              >
                Open Editor →
              </button>
              <button
                type="button"
                onClick={() => setGalleryToast(null)}
                aria-label="Dismiss notice"
                className="text-emerald-700 hover:text-emerald-950"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Filter Bar — Single clean row */}
        <div className="bg-white border border-stone-200 rounded-lg p-3 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates, archetypes, or tags…"
              className="w-full pl-9 pr-3 py-1.5 text-[13px] bg-stone-50 border border-stone-200 rounded-md text-stone-900 placeholder:text-stone-400 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/30"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter template source"
            className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs"
          >
            {(
              [
                { id: 'all', label: `All (${galleryTemplates.length})` },
                { id: 'builtin', label: `Built-in (${builtinTemplates.length})` },
                { id: 'mine', label: `My Templates (${customTemplates.length})` },
                { id: 'community', label: `Community (${communityCount})` },
              ] as const
            ).map((src) => (
              <button
                key={src.id}
                type="button"
                role="tab"
                aria-selected={sourceFilter === src.id}
                onClick={() => setSourceFilter(src.id)}
                className={`px-2.5 py-1 rounded font-medium transition tabular-nums ${
                  sourceFilter === src.id
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>

          <div
            role="tablist"
            aria-label="Filter template engine"
            className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs"
          >
            {(['all', 'typst', 'latex'] as const).map((eng) => (
              <button
                key={eng}
                type="button"
                role="tab"
                aria-selected={engineFilter === eng}
                onClick={() => setEngineFilter(eng)}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  engineFilter === eng
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {eng === 'all' ? 'All Engines' : eng === 'typst' ? 'Typst' : 'LaTeX'}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by archetype"
            value={archetypeFilter}
            onChange={(e) => setArchetypeFilter(e.target.value as 'all' | TemplateArchetype)}
            className="text-xs bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1.5 text-stone-700 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/30"
          >
            <option value="all">All Archetypes (10)</option>
            {ALL_ARCHETYPES.map((arch) => (
              <option key={arch} value={arch}>
                {ARCHETYPE_LABELS[arch]}
              </option>
            ))}
          </select>
        </div>

        {/* 3-Column Responsive Card Grid */}
        {filteredGallery.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-lg p-12 text-center space-y-2">
            <p className="text-sm font-medium text-stone-800">No templates match your filters.</p>
            <p className="text-xs text-stone-500">
              Try clearing a filter or create a custom layout in Template Code Studio.
            </p>
            <button
              type="button"
              onClick={() => {
                setEngineFilter('all');
                setSourceFilter('all');
                setArchetypeFilter('all');
                setSearchQuery('');
              }}
              className="mt-2 inline-flex items-center px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredGallery.map((tpl) => {
              const isActive = tpl.id === activeTemplate.id;
              const isOwned = Boolean(currentUserUid && tpl.ownerId === currentUserUid && tpl.isCustom);
              const previewAccent = tpl.defaultTokens?.accentColor || tokens.accentColor;
              const isConfirmingDelete = confirmDeleteId === tpl.id;

              return (
                <article
                  key={tpl.id}
                  className={`bg-white rounded-lg border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                    isActive
                      ? 'border-[#3730A3] ring-1 ring-[#3730A3]/20'
                      : 'border-stone-200 hover:border-stone-300'
                  }`}
                >
                  <div className="space-y-3">
                    <ArchetypeThumb archetype={tpl.archetype} accent={previewAccent} />

                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="font-editorial text-[17px] leading-snug font-semibold text-stone-900 truncate">
                          {tpl.name}
                        </h2>
                        <span className="font-code shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700">
                          {tpl.engine === 'typst' ? 'Typst' : 'LaTeX'}
                        </span>
                      </div>

                      <p className="text-xs text-stone-500 truncate">
                        {ARCHETYPE_LABELS[tpl.archetype] || tpl.archetype}
                        {tpl.authorName ? ` · by ${tpl.authorName}` : ''}
                      </p>
                    </div>

                    <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">
                      {tpl.description}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {isActive && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-[#3730A3] border border-indigo-200">
                          <Check className="w-3 h-3" />
                          Active
                        </span>
                      )}
                      {tpl.origin === 'community' && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                          <Globe className="w-3 h-3" />
                          Community
                        </span>
                      )}
                      {tpl.origin === 'mine' && (
                        <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full bg-stone-100 text-stone-700 border border-stone-200">
                          {tpl.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                          {tpl.isPublic ? 'Published' : 'Private'}
                        </span>
                      )}
                      {tpl.supportsCjk && (
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-stone-50 text-stone-600 border border-stone-200">
                          CJK
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Actions — Calm Secondary/Ghost Hierarchy */}
                  <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center justify-between gap-2">
                    {isConfirmingDelete ? (
                      <div className="w-full flex items-center justify-between gap-2 text-xs">
                        <span className="text-red-700 font-medium">Delete template?</span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1 rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingId === tpl.id}
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                            className="px-2.5 py-1 rounded-md bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                          >
                            {deletingId === tpl.id ? 'Deleting…' : 'Confirm'}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewTarget(tpl)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Preview
                          </button>
                          <button
                            type="button"
                            disabled={isActive}
                            onClick={() => handleApplyFromGallery(tpl)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition ${
                              isActive
                                ? 'bg-indigo-50 text-[#3730A3] border-indigo-200 cursor-default'
                                : 'bg-white text-stone-900 border-stone-300 hover:bg-stone-50'
                            }`}
                          >
                            {isActive ? 'Applied' : 'Apply'}
                          </button>
                        </div>

                        <div className="flex items-center gap-1">
                          {isOwned ? (
                            <>
                              <button
                                type="button"
                                onClick={() => onNavigate(`/templates/studio/${encodeURIComponent(tpl.id)}`)}
                                className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition"
                              >
                                <Code2 className="w-3.5 h-3.5" />
                                Edit
                              </button>
                              {onDeleteCustomTemplate && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(tpl.id)}
                                  aria-label={`Delete ${tpl.name}`}
                                  className="inline-flex items-center p-1.5 text-xs rounded-md text-red-700 hover:bg-red-50 transition"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onNavigate(`/templates/studio/${encodeURIComponent(tpl.id)}`)}
                              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition"
                            >
                              <Copy className="w-3.5 h-3.5" />
                              Remix
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Live Template Preview Modal */}
        {previewTarget && (
          <div
            className="fixed inset-0 z-50 bg-stone-900/35 backdrop-blur-[2px] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="template-preview-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPreviewTarget(null);
            }}
          >
            <div className="w-full max-w-3xl max-h-[90vh] bg-white rounded-xl border border-stone-200 shadow-2xl flex flex-col overflow-hidden">
              <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="template-preview-title"
                      className="font-editorial text-lg font-semibold text-stone-900 truncate"
                    >
                      {previewTarget.name}
                    </h2>
                    <span className="font-code text-[11px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700 shrink-0">
                      {previewTarget.engine === 'typst' ? 'Typst' : 'LaTeX'}
                    </span>
                  </div>
                  <p className="text-xs text-stone-500 truncate">
                    Live preview rendered with your active profile ({activeBranchName})
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = previewTarget.id;
                      setPreviewTarget(null);
                      onNavigate(`/templates/studio/${encodeURIComponent(targetId)}`);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                  >
                    <Code2 className="w-3.5 h-3.5" />
                    {currentUserUid && previewTarget.ownerId === currentUserUid && previewTarget.isCustom
                      ? 'Edit Code'
                      : 'Remix in Studio'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleApplyFromGallery(previewTarget);
                      setPreviewTarget(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81]"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Apply Template
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewTarget(null)}
                    aria-label="Close template preview"
                    className="p-1.5 rounded-md border border-stone-200 text-stone-600 hover:bg-stone-100"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto bg-[#F2F1EE] p-5">
                {previewCompiling ? (
                  <div className="bg-white border border-stone-200 rounded-lg p-12 flex items-center justify-center gap-2.5 text-xs text-stone-600">
                    <Loader2 className="w-4 h-4 animate-spin text-[#3730A3]" />
                    <span>Rendering live preview…</span>
                  </div>
                ) : previewResult && !previewResult.ok ? (
                  <div
                    role="alert"
                    className="bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-900 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">Preview failed</p>
                      <p className="mt-0.5">{previewResult.error}</p>
                    </div>
                  </div>
                ) : previewPdfUrls.length > 0 ? (
                  <div className="space-y-4 flex flex-col items-center">
                    {previewPdfUrls.map((url, idx) => (
                      <div
                        key={idx}
                        className="w-full max-w-[680px] bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded overflow-hidden"
                      >
                        <img
                          src={url}
                          alt={`${previewTarget.name} preview page ${idx + 1}`}
                          className="w-full h-auto block"
                        />
                      </div>
                    ))}
                  </div>
                ) : previewResult?.svgPages && previewResult.svgPages.length > 0 ? (
                  <div className="space-y-4 flex flex-col items-center">
                    {previewResult.svgPages.map((svg, idx) => (
                      <div
                        key={idx}
                        className="w-full max-w-[680px] bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded p-3 overflow-x-auto"
                        dangerouslySetInnerHTML={{ __html: svg }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="bg-white border border-stone-200 rounded-lg p-8 text-center text-xs text-stone-600">
                    Preview pages unavailable for this layout.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== MODE 2: TEMPLATE CODE STUDIO (/templates/studio) ====================
  const saveButtonLabel = savingTemplate
    ? 'Validating & Saving…'
    : editingId
    ? 'Save Changes'
    : draftForkedFrom
    ? 'Save Remix'
    : 'Save Template';

  return (
    <div className="min-h-[calc(100vh-56px)] flex flex-col bg-stone-50 text-stone-900">
      {/* Studio Top Bar */}
      <div className="bg-white border-b border-stone-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-10">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('/templates')}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Templates
          </button>

          <span className="h-4 w-px bg-stone-200 hidden sm:inline-block" aria-hidden="true" />

          <input
            type="text"
            aria-label="Template name"
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder="Template name…"
            className="font-editorial text-base font-semibold text-stone-900 bg-transparent border border-transparent hover:border-stone-200 focus:border-[#3730A3] focus:bg-stone-50 rounded-md px-2 py-1 min-w-[180px] sm:w-64 focus-visible:outline-none"
          />

          <div
            role="tablist"
            aria-label="Template engine"
            className="inline-flex rounded-md border border-stone-200 bg-stone-100 p-0.5 text-xs shrink-0"
          >
            {(['typst', 'latex'] as const).map((eng) => (
              <button
                key={eng}
                type="button"
                role="tab"
                aria-selected={draftEngine === eng}
                onClick={() => {
                  setDraftEngine(eng);
                  setServerFindings([]);
                }}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  draftEngine === eng
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {eng === 'typst' ? 'Typst' : 'LaTeX'}
              </button>
            ))}
          </div>

          {draftForkedFrom && (
            <span className="font-code text-[11px] px-2 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-600">
              forked from {draftForkedFrom}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer px-2 py-1 rounded-md hover:bg-stone-50">
            <input
              type="checkbox"
              checked={draftIsPublic}
              onChange={(e) => setDraftIsPublic(e.target.checked)}
              className="rounded border-stone-300 accent-[#3730A3]"
            />
            <span className="font-medium">Publish to Community</span>
          </label>

          <button
            type="button"
            disabled={validatingServer}
            onClick={() => void handleValidateOnly()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 disabled:opacity-50 transition"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {validatingServer ? 'Validating…' : 'Validate'}
          </button>

          <button
            type="button"
            onClick={() => setShowStudioPreview((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 transition"
          >
            {showStudioPreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showStudioPreview ? 'Hide Preview' : 'Show Preview'}
          </button>

          <button
            type="button"
            disabled={savingTemplate || !clientSanitizer.safe}
            onClick={() => void handleSaveCustom()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#3730A3] text-white hover:bg-[#312E81] disabled:opacity-40 disabled:cursor-not-allowed transition"
          >
            <Check className="w-3.5 h-3.5" />
            {saveButtonLabel}
          </button>
        </div>
      </div>

      {/* Main Studio Body */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-4">
        {editorStatus && (
          <div
            role="alert"
            className={`rounded-lg border px-4 py-2.5 text-xs flex items-center justify-between gap-2 ${
              editorStatus.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {editorStatus.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
              )}
              <span>{editorStatus.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setEditorStatus(null)}
              aria-label="Dismiss status"
              className="p-0.5 rounded hover:bg-black/5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <div
          className={`grid grid-cols-1 gap-5 ${
            showStudioPreview ? 'lg:grid-cols-12' : ''
          }`}
        >
          {/* Left Column: Metadata + Code Editor */}
          <div className={`${showStudioPreview ? 'lg:col-span-7' : ''} space-y-4 min-w-0`}>
            {/* Compact Metadata & Quick Load Strip */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startNewStarter('typst')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                  >
                    <Plus className="w-3 h-3" />
                    New Typst
                  </button>
                  <button
                    type="button"
                    onClick={() => startNewStarter('latex')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                  >
                    <Plus className="w-3 h-3" />
                    New LaTeX
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {customTemplates.length > 0 && (
                    <select
                      aria-label="Load saved custom template"
                      value={editingId || ''}
                      onChange={(e) => {
                        const found = customTemplates.find((t) => t.id === e.target.value);
                        if (found) loadOwnedInStudio(found);
                      }}
                      className="text-xs bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1 text-stone-700"
                    >
                      <option value="">Load My Custom Template…</option>
                      {customTemplates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.engine.toUpperCase()})
                        </option>
                      ))}
                    </select>
                  )}

                  {editingId && onDeleteCustomTemplate && (
                    confirmStudioDelete ? (
                      <div className="inline-flex items-center gap-1.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setConfirmStudioDelete(false)}
                          className="px-2 py-1 rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === editingId}
                          onClick={() => void handleDeleteTemplate(editingId)}
                          className="px-2 py-1 rounded bg-red-700 text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          {deletingId === editingId ? 'Deleting…' : 'Confirm Delete'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmStudioDelete(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-red-200 bg-white text-red-700 hover:bg-red-50 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    )
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                    Description
                  </span>
                  <input
                    type="text"
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Short description of layout style and ideal use case…"
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
                    Archetype
                  </span>
                  <select
                    value={draftArchetype}
                    onChange={(e) => setDraftArchetype(e.target.value as TemplateArchetype)}
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none"
                  >
                    {ALL_ARCHETYPES.map((arch) => (
                      <option key={arch} value={arch}>
                        {ARCHETYPE_LABELS[arch]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Collapsible Binding Reference */}
              <div className="pt-1 border-t border-stone-100">
                <button
                  type="button"
                  aria-expanded={showBindingsHelp}
                  aria-controls="studio-bindings-reference"
                  onClick={() => setShowBindingsHelp((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900"
                >
                  {showBindingsHelp ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                  Template Binding Reference ({draftEngine === 'typst' ? 'Typst' : 'LaTeX'})
                </button>

                {showBindingsHelp && (
                  <div
                    id="studio-bindings-reference"
                    className="mt-2 rounded-md bg-stone-50 border border-stone-200 p-3 text-xs text-stone-700 space-y-1.5"
                  >
                    {draftEngine === 'typst' ? (
                      <>
                        <p className="font-semibold text-stone-900">Injected Typst Variables</p>
                        <p className="leading-relaxed">
                          <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#profile</code>,{' '}
                          <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#tokens</code>,{' '}
                          <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#headings</code>,{' '}
                          <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#accent</code>,{' '}
                          <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#body-color</code>.
                        </p>
                        <p className="text-stone-600">
                          Mustache shortcuts: <code className="font-code">{'{{name}}'}</code>,{' '}
                          <code className="font-code">{'{{label}}'}</code>, <code className="font-code">{'{{email}}'}</code>,{' '}
                          <code className="font-code">{'{{summary}}'}</code>.
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-semibold text-stone-900">LaTeX Mustache Bindings</p>
                        <p className="font-code text-[11px] leading-relaxed">
                          {'{{basics.name}}'}, {'{{basics.label}}'}, {'{{basics.email}}'}, {'{{basics.phone}}'},{' '}
                          {'{{basics.location}}'}, {'{{basics.summary}}'}, {'{{tokens.accentColor}}'},{' '}
                          {'{{tokens.textColor}}'}, {'{{sections.body}}'}, {'{{sections.work}}'}, {'{{headings.work}}'}
                        </p>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Sanitizer Status Banner */}
            <div
              role={errorCount > 0 || warningCount > 0 ? 'alert' : 'status'}
              className={`rounded-lg border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                errorCount > 0
                  ? 'bg-red-50 border-red-200 text-red-900'
                  : warningCount > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {errorCount > 0 ? (
                  <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
                ) : warningCount > 0 ? (
                  <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                )}
                <span className="font-medium">
                  {errorCount > 0
                    ? `Security Sanitizer Blocked ${errorCount} Unsafe Primitive${errorCount > 1 ? 's' : ''}`
                    : warningCount > 0
                    ? `Sanitizer Passed with ${warningCount} Warning${warningCount > 1 ? 's' : ''}`
                    : `Live ${draftEngine === 'latex' ? 'TeX' : 'Typst'} Sanitizer Passed — Safe to Compile & Save`}
                </span>
              </div>
              <span className="font-code text-[11px] tabular-nums opacity-85">
                {draftSource.split('\n').length} lines · {draftSource.length.toLocaleString()} chars
              </span>
            </div>

            {/* Security Findings List */}
            {allEditorFindings.length > 0 && (
              <div
                role="alert"
                className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-200 overflow-hidden"
              >
                {allEditorFindings.map((finding, idx) => (
                  <div
                    key={`${finding.code}-${finding.line ?? 'global'}-${idx}`}
                    className={`px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                      finding.severity === 'error' ? 'bg-red-50/50' : 'bg-amber-50/50'
                    }`}
                  >
                    <span
                      className={`font-code text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 border ${
                        finding.severity === 'error'
                          ? 'bg-red-100 text-red-800 border-red-200'
                          : 'bg-amber-100 text-amber-800 border-amber-200'
                      }`}
                    >
                      {finding.code}
                    </span>
                    <div className="space-y-1 min-w-0 flex-1">
                      <p className="text-stone-900 font-medium">
                        {finding.line ? `Line ${finding.line}: ` : ''}
                        {finding.message}
                      </p>
                      {finding.snippet && (
                        <code className="font-code text-[11px] text-red-800 bg-white px-1.5 py-0.5 rounded border border-red-200 inline-block">
                          {finding.snippet}
                        </code>
                      )}
                    </div>
                    <span className="font-code text-[10px] uppercase text-stone-500 shrink-0">
                      {finding.source}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Raw Code Editor */}
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="bg-stone-100 border-b border-stone-200 px-3.5 py-2 flex items-center justify-between text-xs text-stone-600">
                <span className="font-code font-medium text-stone-800">
                  template.{draftEngine === 'typst' ? 'typ' : 'tex'}
                </span>
                <span>Sandboxed — shell escapes, file I/O &amp; macro smuggling blocked</span>
              </div>
              <textarea
                aria-label="Custom template source code"
                value={draftSource}
                onChange={(e) => {
                  setDraftSource(e.target.value);
                  setServerFindings([]);
                }}
                spellCheck={false}
                rows={22}
                className="w-full p-4 font-code text-xs leading-relaxed text-stone-900 bg-white focus:outline-none resize-y"
              />
            </div>
          </div>

          {/* Right Column: Toggleable Live Compiled Preview */}
          {showStudioPreview && (
            <div className="lg:col-span-5 flex flex-col bg-[#F2F1EE] border border-stone-200 rounded-lg overflow-hidden min-h-[520px]">
              <div className="px-3.5 py-2 bg-white border-b border-stone-200 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-700">
                  Live Preview ({activeBranchName})
                </span>
                <button
                  type="button"
                  disabled={studioCompiling || !clientSanitizer.safe}
                  onClick={() => void runStudioCompile()}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 disabled:opacity-40"
                >
                  <RefreshCw className={`w-3 h-3 ${studioCompiling ? 'animate-spin' : ''}`} />
                  Recompile
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4">
                {!clientSanitizer.safe ? (
                  <div className="bg-white border border-red-200 rounded-lg p-6 text-center text-xs text-red-800 space-y-1">
                    <p className="font-semibold">Preview paused</p>
                    <p>Fix the blocked security primitives in your source code to resume live compilation.</p>
                  </div>
                ) : studioCompiling ? (
                  <div className="bg-white border border-stone-200 rounded-lg p-10 flex items-center justify-center gap-2 text-xs text-stone-600">
                    <Loader2 className="w-4 h-4 animate-spin text-[#3730A3]" />
                    <span>Compiling preview…</span>
                  </div>
                ) : studioCompileResult && !studioCompileResult.ok ? (
                  <div
                    role="alert"
                    className="bg-red-50 border border-red-200 rounded-lg p-4 text-xs text-red-900 space-y-1"
                  >
                    <p className="font-semibold">Compilation Error</p>
                    <p className="font-code text-[11px] whitespace-pre-wrap">{studioCompileResult.error}</p>
                  </div>
                ) : studioPdfUrls.length > 0 ? (
                  <div className="space-y-3">
                    {studioPdfUrls.map((url, idx) => (
                      <div
                        key={idx}
                        className="bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded overflow-hidden"
                      >
                        <img
                          src={url}
                          alt={`Compiled template page ${idx + 1}`}
                          className="w-full h-auto block"
                        />
                      </div>
                    ))}
                  </div>
                ) : studioCompileResult?.svgPages && studioCompileResult.svgPages.length > 0 ? (
                  <div className="space-y-3">
                    {studioCompileResult.svgPages.map((svg, idx) => (
                      <div
                        key={idx}
                        className="bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5 rounded p-3 overflow-x-auto"
                        dangerouslySetInnerHTML={{ __html: svg }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="bg-white border border-stone-200 rounded-lg p-8 text-center text-xs text-stone-600">
                    Edit your template source on the left to compile a live preview.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default TemplateStudioPanel;
