import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Globe,
  Layers,
  LayoutGrid,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_SECTION_ORDER,
  type CompileEngine,
  type DesignTokens,
  type MarginPreset,
  type PageSize,
  type SanitizerFinding,
  type TemplateArchetype,
  type TemplateDefinition,
} from '../../types/career';
import { SECTION_HEADINGS } from '../../lib/locales';
import { sanitizeTemplateSource } from '../../lib/texSanitizer';
import { validateTemplateServerSide } from '../../lib/firestoreService';

export interface TemplateStudioPanelProps {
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
}

type StudioMode = 'gallery' | 'tokens' | 'editor';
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

const BODY_FONT_OPTIONS: Array<{ value: DesignTokens['fontFamily']; label: string; sample: string }> = [
  { value: 'inter', label: 'Inter (Neo-Grotesque)', sample: 'Clean sans-serif' },
  { value: 'georgia', label: 'Georgia (Transitional Serif)', sample: 'Classic editorial' },
  { value: 'source-serif', label: 'Source Serif (Scholarly)', sample: 'Academic & print' },
  { value: 'jetbrains', label: 'JetBrains Mono (Technical)', sample: 'Structured monospace' },
  { value: 'noto-cjk', label: 'Noto Sans/Serif CJK', sample: '中文・日本語・한국어' },
];

const HEADING_FONT_OPTIONS: Array<{ value: DesignTokens['headingFont']; label: string }> = [
  { value: 'newsreader', label: 'Newsreader (Editorial Serif)' },
  { value: 'inter', label: 'Inter (Swiss Sans)' },
  { value: 'georgia', label: 'Georgia (Classic Serif)' },
  { value: 'jetbrains', label: 'JetBrains Mono (Technical)' },
  { value: 'noto-cjk', label: 'Noto CJK (Bilingual)' },
];

const ACCENT_SWATCHES = [
  { hex: '#1e3a5f', name: 'Oxford Navy' },
  { hex: '#0f766e', name: 'Deep Teal' },
  { hex: '#7c2d12', name: 'Sienna Rust' },
  { hex: '#1d4ed8', name: 'Cobalt' },
  { hex: '#b91c1c', name: 'Swiss Vermilion' },
  { hex: '#1e293b', name: 'Slate Charcoal' },
  { hex: '#3f6212', name: 'Moss Olive' },
  { hex: '#581c87', name: 'Plum Ink' },
];

const TEXT_SWATCHES = [
  { hex: '#1c1917', name: 'Warm Ink' },
  { hex: '#0f172a', name: 'Deep Slate' },
  { hex: '#292524', name: 'Stone Charcoal' },
  { hex: '#111827', name: 'Graphite' },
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
      <div className="h-20 w-full rounded border border-stone-200 bg-white overflow-hidden flex">
        <div className="w-[32%] h-full p-1.5 space-y-1" style={{ backgroundColor: `${safeAccent}18` }}>
          <div className="h-2 w-10 rounded-sm" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-8 rounded-sm bg-stone-400/60" />
          <div className="pt-1 space-y-1">
            <div className="h-1 w-full rounded-sm bg-stone-300" />
            <div className="h-1 w-3/4 rounded-sm bg-stone-300" />
            <div className="h-1 w-5/6 rounded-sm bg-stone-300" />
          </div>
        </div>
        <div className="flex-1 p-1.5 space-y-1.5">
          <div className="h-1.5 w-16 rounded-sm" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-full rounded-sm bg-stone-200" />
          <div className="h-1 w-5/6 rounded-sm bg-stone-200" />
          <div className="h-1.5 w-12 rounded-sm mt-1" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-full rounded-sm bg-stone-200" />
        </div>
      </div>
    );
  }

  if (archetype === 'split-header') {
    return (
      <div className="h-20 w-full rounded border border-stone-200 bg-white overflow-hidden flex flex-col">
        <div className="h-7 w-full px-2 py-1.5 flex items-center justify-between" style={{ backgroundColor: safeAccent }}>
          <div className="space-y-1">
            <div className="h-1.5 w-14 rounded-sm bg-white" />
            <div className="h-1 w-10 rounded-sm bg-white/60" />
          </div>
          <div className="space-y-1 items-end flex flex-col">
            <div className="h-1 w-10 rounded-sm bg-white/80" />
            <div className="h-1 w-8 rounded-sm bg-white/60" />
          </div>
        </div>
        <div className="flex-1 p-2 space-y-1.5">
          <div className="h-1.5 w-12 rounded-sm" style={{ backgroundColor: safeAccent }} />
          <div className="h-1 w-full rounded-sm bg-stone-200" />
          <div className="h-1 w-4/5 rounded-sm bg-stone-200" />
        </div>
      </div>
    );
  }

  if (archetype === 'swiss-grid') {
    return (
      <div className="h-20 w-full rounded border border-stone-200 bg-white p-2 flex flex-col gap-1.5">
        <div className="flex items-center justify-between border-b pb-1" style={{ borderColor: safeAccent }}>
          <div className="h-2 w-16 rounded-sm bg-stone-800" />
          <div className="h-1 w-10 rounded-sm bg-stone-400" />
        </div>
        <div className="grid grid-cols-4 gap-1.5 flex-1">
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
      <div className="h-20 w-full rounded border border-stone-200 bg-white p-2 flex flex-col gap-1.5">
        <div className="h-2 w-16 rounded-sm bg-stone-800" />
        <div className="flex gap-2 flex-1 pl-2">
          <div className="w-0.5 h-full relative" style={{ backgroundColor: `${safeAccent}55` }}>
            <div className="w-1.5 h-1.5 rounded-full -left-[2px] top-0.5 absolute" style={{ backgroundColor: safeAccent }} />
            <div className="w-1.5 h-1.5 rounded-full -left-[2px] top-6 absolute" style={{ backgroundColor: safeAccent }} />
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
      <div className="h-20 w-full rounded border border-stone-200 bg-white p-1.5 flex flex-col gap-1">
        <div className="h-1.5 w-20 rounded-sm" style={{ backgroundColor: safeAccent }} />
        <div className="grid grid-cols-2 gap-1.5 flex-1">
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
    <div className="h-20 w-full rounded border border-stone-200 bg-white p-2 flex flex-col gap-1.5">
      <div className="flex flex-col items-center gap-1 border-b border-stone-200 pb-1">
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
  tokens,
  onChangeTokens,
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
}: TemplateStudioPanelProps) {
  const [mode, setMode] = useState<StudioMode>('gallery');

  // Gallery filters
  const [engineFilter, setEngineFilter] = useState<'all' | CompileEngine>('all');
  const [sourceFilter, setSourceFilter] = useState<GallerySourceFilter>('all');
  const [archetypeFilter, setArchetypeFilter] = useState<'all' | TemplateArchetype>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Custom Template Code Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('Custom Editorial Layout');
  const [draftEngine, setDraftEngine] = useState<CompileEngine>('typst');
  const [draftArchetype, setDraftArchetype] = useState<TemplateArchetype>('classic-single');
  const [draftDescription, setDraftDescription] = useState('A tailored resume template built with VibeFolio bindings.');
  const [draftIsPublic, setDraftIsPublic] = useState(false);
  const [draftForkedFrom, setDraftForkedFrom] = useState<string | undefined>(undefined);
  const [draftSource, setDraftSource] = useState(STARTER_TYPST_SOURCE);
  const [showBindingsHelp, setShowBindingsHelp] = useState(false);

  const [savingTemplate, setSavingTemplate] = useState(false);
  const [serverFindings, setServerFindings] = useState<SanitizerFinding[]>([]);
  const [editorStatus, setEditorStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Live client-side TeX / Typst sanitizer
  const clientSanitizer = useMemo(
    () => sanitizeTemplateSource(draftEngine, draftSource),
    [draftEngine, draftSource]
  );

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

  // Normalized section order (ensuring all known sections exist)
  const orderedSections = useMemo(() => {
    const base = tokens.sectionOrder && tokens.sectionOrder.length > 0 ? [...tokens.sectionOrder] : [...DEFAULT_SECTION_ORDER];
    for (const key of DEFAULT_SECTION_ORDER) {
      if (!base.includes(key)) base.push(key);
    }
    return base;
  }, [tokens.sectionOrder]);

  function updateToken<K extends keyof DesignTokens>(key: K, value: DesignTokens[K]) {
    onChangeTokens({ ...tokens, [key]: value });
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (index < 0 || index >= orderedSections.length || target < 0 || target >= orderedSections.length) return;
    const next = [...orderedSections];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    updateToken('sectionOrder', next);
  }

  function startNewTemplate(engine: CompileEngine) {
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
    setMode('editor');
  }

  function forkTemplate(tpl: TemplateDefinition) {
    setEditingId(null);
    setDraftName(`${tpl.name} (Remix)`);
    setDraftEngine(tpl.engine);
    setDraftArchetype(tpl.archetype);
    setDraftDescription(tpl.description || `Forked from ${tpl.name}.`);
    setDraftIsPublic(false);
    setDraftForkedFrom(tpl.id);
    setDraftSource(createForkSource(tpl));
    setServerFindings([]);
    setEditorStatus(null);
    setMode('editor');
  }

  function editOwnedTemplate(tpl: TemplateDefinition) {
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
    setMode('editor');
  }

  async function handleSaveCustom() {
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
      setEditorStatus({ type: 'error', message: 'Sign in with Google to save and share custom templates.' });
      return;
    }

    setSavingTemplate(true);
    try {
      const serverCheck = await validateTemplateServerSide(draftEngine, draftSource);
      setServerFindings(serverCheck.findings || []);
      if (!serverCheck.safe) {
        setEditorStatus({
          type: 'error',
          message: 'Server-side template validation rejected unsafe primitives. Review the security findings below.',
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
    } catch (err) {
      setEditorStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to validate or save custom template.',
      });
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteTemplate(id: string) {
    if (!onDeleteCustomTemplate) return;
    const signedIn = await onRequireSignIn();
    if (!signedIn) return;
    try {
      await onDeleteCustomTemplate(id);
      if (editingId === id) {
        setEditingId(null);
      }
    } catch (err) {
      setEditorStatus({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to delete custom template.',
      });
    }
  }

  const allEditorFindings = useMemo(() => {
    const merged: Array<SanitizerFinding & { source: 'client' | 'server' }> = clientSanitizer.findings.map((f) => ({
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

  return (
    <div className="flex flex-col h-full bg-stone-50 text-stone-900">
      {/* Studio Header & Mode Switcher */}
      <div className="bg-white border-b border-stone-200 px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-editorial text-lg font-semibold text-stone-900 tracking-tight">
              Template Studio &amp; Gallery
            </h2>
            <p className="text-xs text-stone-500">
              Active:{' '}
              <span className="font-medium text-stone-800">{activeTemplate.name}</span>{' '}
              <span className="font-code uppercase text-[10px] px-1.5 py-0.5 rounded bg-stone-100 border border-stone-200 text-stone-700 ml-1">
                {activeTemplate.engine}
              </span>
            </p>
          </div>
          <div className="inline-flex rounded-md border border-stone-200 bg-stone-100/80 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('gallery')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                mode === 'gallery'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Gallery ({galleryTemplates.length})
            </button>
            <button
              type="button"
              onClick={() => setMode('tokens')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                mode === 'tokens'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              Design Tokens
            </button>
            <button
              type="button"
              onClick={() => setMode('editor')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded font-medium transition ${
                mode === 'editor'
                  ? 'bg-white text-stone-900 shadow-xs border border-stone-200/80'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              Code Editor
            </button>
          </div>
        </div>
      </div>

      {/* Mode Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* ================= MODE 3: TEMPLATE GALLERY ================= */}
        {mode === 'gallery' && (
          <div className="space-y-4">
            {/* Filters */}
            <div className="bg-white border border-stone-200 rounded-lg p-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search templates, tags, archetypes..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-stone-50 border border-stone-200 rounded-md focus:outline-none focus:border-stone-400 focus:bg-white"
                  />
                </div>
                <div className="inline-flex rounded-md border border-stone-200 bg-stone-50 p-0.5 text-xs">
                  {(['all', 'typst', 'latex'] as const).map((eng) => (
                    <button
                      key={eng}
                      type="button"
                      onClick={() => setEngineFilter(eng)}
                      className={`px-2.5 py-1 rounded font-medium capitalize transition ${
                        engineFilter === eng
                          ? 'bg-stone-900 text-white'
                          : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      {eng === 'all' ? 'All Engines' : eng === 'typst' ? 'Typst' : 'LaTeX'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => startNewTemplate('typst')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-900 bg-stone-900 text-white hover:bg-stone-800 transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Template
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-100">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {(
                    [
                      { id: 'all', label: `All (${galleryTemplates.length})` },
                      { id: 'builtin', label: `Predefined (${builtinTemplates.length})` },
                      { id: 'mine', label: `My Custom (${customTemplates.length})` },
                      {
                        id: 'community',
                        label: `Community (${galleryTemplates.filter((t) => t.origin === 'community').length})`,
                      },
                    ] as const
                  ).map((src) => (
                    <button
                      key={src.id}
                      type="button"
                      onClick={() => setSourceFilter(src.id)}
                      className={`px-2 py-0.5 rounded-full border transition ${
                        sourceFilter === src.id
                          ? 'bg-stone-900 text-white border-stone-900'
                          : 'bg-white text-stone-600 border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      {src.label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Filter by archetype"
                  value={archetypeFilter}
                  onChange={(e) => setArchetypeFilter(e.target.value as 'all' | TemplateArchetype)}
                  className="text-xs bg-stone-50 border border-stone-200 rounded-md px-2 py-1 text-stone-700 focus:outline-none focus:border-stone-400"
                >
                  <option value="all">All Archetypes (10)</option>
                  {ALL_ARCHETYPES.map((arch) => (
                    <option key={arch} value={arch}>
                      {ARCHETYPE_LABELS[arch]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Template Cards Grid */}
            {filteredGallery.length === 0 ? (
              <div className="bg-white border border-stone-200 rounded-lg p-8 text-center">
                <p className="text-sm font-medium text-stone-700">No templates match your filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setEngineFilter('all');
                    setSourceFilter('all');
                    setArchetypeFilter('all');
                    setSearchQuery('');
                  }}
                  className="mt-2 text-xs text-stone-600 underline hover:text-stone-900"
                >
                  Reset gallery filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredGallery.map((tpl) => {
                  const isActive = tpl.id === activeTemplate.id;
                  const isOwned = Boolean(currentUserUid && tpl.ownerId === currentUserUid && tpl.isCustom);
                  const previewAccent = tpl.defaultTokens?.accentColor || tokens.accentColor;

                  return (
                    <div
                      key={tpl.id}
                      className={`bg-white rounded-lg border p-3 flex flex-col justify-between gap-2.5 transition ${
                        isActive
                          ? 'border-stone-900 ring-1 ring-stone-900/15'
                          : 'border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <div className="space-y-2">
                        <ArchetypeThumb archetype={tpl.archetype} accent={previewAccent} />

                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="font-editorial text-sm font-semibold text-stone-900 leading-snug truncate">
                              {tpl.name}
                            </h3>
                            <p className="text-[11px] text-stone-500 truncate">
                              {ARCHETYPE_LABELS[tpl.archetype] || tpl.archetype}
                              {tpl.authorName ? ` · by ${tpl.authorName}` : ''}
                            </p>
                          </div>
                          <span
                            className={`font-code shrink-0 text-[10px] uppercase px-1.5 py-0.5 rounded border font-medium ${
                              tpl.engine === 'typst'
                                ? 'bg-teal-50 text-teal-800 border-teal-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {tpl.engine}
                          </span>
                        </div>

                        <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">{tpl.description}</p>

                        <div className="flex flex-wrap items-center gap-1">
                          {isActive && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded bg-stone-900 text-white">
                              <Check className="w-2.5 h-2.5" />
                              Active
                            </span>
                          )}
                          {tpl.supportsCjk && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-700 border border-stone-200">
                              CJK Ready
                            </span>
                          )}
                          {tpl.origin === 'community' && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 border border-sky-200">
                              <Globe className="w-2.5 h-2.5" />
                              Community
                            </span>
                          )}
                          {tpl.origin === 'mine' && (
                            <span className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-stone-100 text-stone-800 border border-stone-300">
                              {tpl.isPublic ? <Globe className="w-2.5 h-2.5" /> : <Lock className="w-2.5 h-2.5" />}
                              {tpl.isPublic ? 'My Public' : 'My Private'}
                            </span>
                          )}
                          {(tpl.tags || []).slice(0, 2).map((tag) => (
                            <span
                              key={tag}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-stone-50 text-stone-500 border border-stone-200"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 pt-2 border-t border-stone-100">
                        <button
                          type="button"
                          onClick={() => onSelectTemplate(tpl.id)}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md transition ${
                            isActive
                              ? 'bg-stone-100 text-stone-700 border border-stone-200'
                              : 'bg-stone-900 text-white hover:bg-stone-800'
                          }`}
                        >
                          {isActive ? 'Selected' : 'Apply Template'}
                        </button>
                        <button
                          type="button"
                          onClick={() => forkTemplate(tpl)}
                          title="Fork template into Code Editor"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
                        >
                          <Copy className="w-3 h-3" />
                          Fork
                        </button>
                        {isOwned && (
                          <button
                            type="button"
                            onClick={() => editOwnedTemplate(tpl)}
                            title="Edit your custom template"
                            className="inline-flex items-center px-2 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 transition"
                          >
                            <Code2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isOwned && onDeleteCustomTemplate && (
                          <button
                            type="button"
                            onClick={() => handleDeleteTemplate(tpl.id)}
                            title="Delete custom template"
                            className="inline-flex items-center px-2 py-1.5 text-xs rounded-md border border-stone-200 bg-white text-rose-700 hover:bg-rose-50 hover:border-rose-200 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ================= MODE 1: DESIGN TOKENS CUSTOMIZER ================= */}
        {mode === 'tokens' && (
          <div className="space-y-4">
            <div className="bg-white border border-stone-200 rounded-lg p-3.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-stone-600" />
                <div>
                  <h3 className="text-xs font-semibold text-stone-900 uppercase tracking-wider">
                    Content-Agnostic Design Tokens
                  </h3>
                  <p className="text-[11px] text-stone-500">
                    Adjust typography, palette, and section hierarchy without altering your career data.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {activeTemplate.defaultTokens && (
                  <button
                    type="button"
                    onClick={() =>
                      onChangeTokens({
                        ...tokens,
                        ...activeTemplate.defaultTokens,
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100 transition"
                  >
                    <Sparkles className="w-3 h-3" />
                    Template Defaults
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onChangeTokens({ ...DEFAULT_DESIGN_TOKENS, sectionOrder: [...DEFAULT_SECTION_ORDER] })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  Reset
                </button>
              </div>
            </div>

            {/* Typography */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3.5">
              <h4 className="font-editorial text-sm font-semibold text-stone-900">Typography</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Body Font Family</span>
                  <select
                    value={tokens.fontFamily}
                    onChange={(e) => updateToken('fontFamily', e.target.value as DesignTokens['fontFamily'])}
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-md px-2.5 py-2 text-stone-900 focus:outline-none focus:border-stone-400 focus:bg-white"
                  >
                    {BODY_FONT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label} — {opt.sample}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Heading Font</span>
                  <select
                    value={tokens.headingFont}
                    onChange={(e) => updateToken('headingFont', e.target.value as DesignTokens['headingFont'])}
                    className="w-full text-xs bg-stone-50 border border-stone-200 rounded-md px-2.5 py-2 text-stone-900 focus:outline-none focus:border-stone-400 focus:bg-white"
                  >
                    {HEADING_FONT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1">
                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-700">Font Size</span>
                    <span className="font-code text-stone-600">{tokens.fontSizePt.toFixed(1)} pt</span>
                  </div>
                  <input
                    type="range"
                    min={8.5}
                    max={12}
                    step={0.5}
                    value={tokens.fontSizePt}
                    onChange={(e) => updateToken('fontSizePt', Number(e.target.value))}
                    className="w-full accent-stone-900"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-700">Line Height</span>
                    <span className="font-code text-stone-600">{tokens.lineHeight.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={1.15}
                    max={1.65}
                    step={0.05}
                    value={tokens.lineHeight}
                    onChange={(e) => updateToken('lineHeight', Number(e.target.value))}
                    className="w-full accent-stone-900"
                  />
                </label>

                <label className="block space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-stone-700">Section Spacing</span>
                    <span className="font-code text-stone-600">{tokens.sectionSpacingPt} pt</span>
                  </div>
                  <input
                    type="range"
                    min={6}
                    max={18}
                    step={1}
                    value={tokens.sectionSpacingPt}
                    onChange={(e) => updateToken('sectionSpacingPt', Number(e.target.value))}
                    className="w-full accent-stone-900"
                  />
                </label>
              </div>
            </div>

            {/* Color Palette */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3.5">
              <h4 className="font-editorial text-sm font-semibold text-stone-900">Color Palette</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-stone-700">Accent Color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        aria-label="Accent color picker"
                        value={/^#[0-9a-fA-F]{6}$/.test(tokens.accentColor) ? tokens.accentColor : '#1e3a5f'}
                        onChange={(e) => updateToken('accentColor', e.target.value)}
                        className="w-6 h-6 rounded border border-stone-200 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={tokens.accentColor}
                        onChange={(e) => updateToken('accentColor', e.target.value)}
                        className="font-code w-20 text-xs px-1.5 py-1 border border-stone-200 rounded bg-stone-50"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ACCENT_SWATCHES.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.name}
                        onClick={() => updateToken('accentColor', s.hex)}
                        className={`w-6 h-6 rounded-full border-2 transition ${
                          tokens.accentColor.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-stone-900 scale-110'
                            : 'border-white ring-1 ring-stone-200'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-stone-700">Body Ink Color</span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        aria-label="Text color picker"
                        value={/^#[0-9a-fA-F]{6}$/.test(tokens.textColor) ? tokens.textColor : '#1c1917'}
                        onChange={(e) => updateToken('textColor', e.target.value)}
                        className="w-6 h-6 rounded border border-stone-200 cursor-pointer bg-white"
                      />
                      <input
                        type="text"
                        value={tokens.textColor}
                        onChange={(e) => updateToken('textColor', e.target.value)}
                        className="font-code w-20 text-xs px-1.5 py-1 border border-stone-200 rounded bg-stone-50"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {TEXT_SWATCHES.map((s) => (
                      <button
                        key={s.hex}
                        type="button"
                        title={s.name}
                        onClick={() => updateToken('textColor', s.hex)}
                        className={`w-6 h-6 rounded-full border-2 transition ${
                          tokens.textColor.toLowerCase() === s.hex.toLowerCase()
                            ? 'border-stone-900 scale-110'
                            : 'border-white ring-1 ring-stone-200'
                        }`}
                        style={{ backgroundColor: s.hex }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Page Geometry & Chrome */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3.5">
              <h4 className="font-editorial text-sm font-semibold text-stone-900">Page Geometry &amp; Details</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-stone-700 block">Page Size</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['letter', 'a4'] as PageSize[]).map((size) => (
                      <button
                        key={size}
                        type="button"
                        onClick={() => updateToken('pageSize', size)}
                        className={`py-1.5 text-xs font-medium rounded-md border uppercase transition ${
                          tokens.pageSize === size
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {size === 'letter' ? 'US Letter' : 'A4'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-stone-700 block">Margin Preset</span>
                  <div className="grid grid-cols-3 gap-1">
                    {(['compact', 'balanced', 'airy'] as MarginPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateToken('marginPreset', preset)}
                        className={`py-1.5 text-xs font-medium rounded-md border capitalize transition ${
                          tokens.marginPreset === preset
                            ? 'bg-stone-900 text-white border-stone-900'
                            : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-stone-700 block">Contact &amp; Section Icons</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tokens.showIcons}
                    onClick={() => updateToken('showIcons', !tokens.showIcons)}
                    className={`w-full flex items-center justify-between px-3 py-1.5 rounded-md border text-xs font-medium transition ${
                      tokens.showIcons
                        ? 'bg-stone-900 text-white border-stone-900'
                        : 'bg-stone-50 text-stone-600 border-stone-200'
                    }`}
                  >
                    <span>{tokens.showIcons ? 'Icons Visible' : 'Text Only'}</span>
                    <span
                      className={`w-2 h-2 rounded-full ${tokens.showIcons ? 'bg-emerald-400' : 'bg-stone-400'}`}
                    />
                  </button>
                </div>
              </div>
            </div>

            {/* Section Order */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-stone-600" />
                  <div>
                    <h4 className="font-editorial text-sm font-semibold text-stone-900">Section Order</h4>
                    <p className="text-[11px] text-stone-500">
                      Controls vertical rendering sequence across all templates.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateToken('sectionOrder', [...DEFAULT_SECTION_ORDER])}
                  className="text-xs text-stone-600 hover:text-stone-900 underline"
                >
                  Reset order
                </button>
              </div>

              <div className="divide-y divide-stone-100 border border-stone-200 rounded-md overflow-hidden">
                {orderedSections.map((sec, idx) => (
                  <div
                    key={sec}
                    className="flex items-center justify-between px-3 py-1.5 bg-white hover:bg-stone-50/80 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="font-code text-[10px] text-stone-400 w-5">{String(idx + 1).padStart(2, '0')}</span>
                      <span className="font-medium text-stone-800">{SECTION_HEADINGS.en[sec]}</span>
                      <span className="font-code text-[10px] text-stone-400">{sec}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move ${SECTION_HEADINGS.en[sec]} up`}
                        disabled={idx === 0}
                        onClick={() => moveSection(idx, -1)}
                        className="p-1 rounded border border-stone-200 text-stone-600 hover:bg-stone-100 disabled:opacity-30"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move ${SECTION_HEADINGS.en[sec]} down`}
                        disabled={idx === orderedSections.length - 1}
                        onClick={() => moveSection(idx, 1)}
                        className="p-1 rounded border border-stone-200 text-stone-600 hover:bg-stone-100 disabled:opacity-30"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= MODE 2: CUSTOM TEMPLATE CODE EDITOR ================= */}
        {mode === 'editor' && (
          <div className="space-y-4">
            {/* Quick switcher for owned custom templates or new starters */}
            <div className="bg-white border border-stone-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => startNewTemplate('typst')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100"
                >
                  <Plus className="w-3 h-3" />
                  New Typst
                </button>
                <button
                  type="button"
                  onClick={() => startNewTemplate('latex')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-stone-50 text-stone-800 hover:bg-stone-100"
                >
                  <Plus className="w-3 h-3" />
                  New LaTeX
                </button>
                <button
                  type="button"
                  onClick={() => forkTemplate(activeTemplate)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                >
                  <Copy className="w-3 h-3" />
                  Fork Active
                </button>
              </div>

              {customTemplates.length > 0 && (
                <select
                  aria-label="Load one of your custom templates"
                  value={editingId || ''}
                  onChange={(e) => {
                    const found = customTemplates.find((t) => t.id === e.target.value);
                    if (found) editOwnedTemplate(found);
                  }}
                  className="text-xs bg-stone-50 border border-stone-200 rounded-md px-2 py-1 text-stone-700"
                >
                  <option value="">Edit Saved Custom Template...</option>
                  {customTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({t.engine.toUpperCase()})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Metadata Form */}
            <div className="bg-white border border-stone-200 rounded-lg p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-medium text-stone-700">Template Name</span>
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="e.g., Minimal Swiss Academic CV"
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Compiler Engine</span>
                  <select
                    value={draftEngine}
                    onChange={(e) => {
                      const nextEng = e.target.value as CompileEngine;
                      setDraftEngine(nextEng);
                      setServerFindings([]);
                    }}
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  >
                    <option value="typst">Typst (.typ)</option>
                    <option value="latex">LaTeX (.tex)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 sm:col-span-2">
                  <span className="text-xs font-medium text-stone-700">Description</span>
                  <input
                    type="text"
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    placeholder="Short description of layout style and ideal use case..."
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-stone-700">Layout Archetype</span>
                  <select
                    value={draftArchetype}
                    onChange={(e) => setDraftArchetype(e.target.value as TemplateArchetype)}
                    className="w-full text-xs px-2.5 py-1.5 rounded-md border border-stone-200 bg-stone-50 focus:bg-white focus:outline-none focus:border-stone-400"
                  >
                    {ALL_ARCHETYPES.map((arch) => (
                      <option key={arch} value={arch}>
                        {ARCHETYPE_LABELS[arch]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-stone-700">
                  <input
                    type="checkbox"
                    checked={draftIsPublic}
                    onChange={(e) => setDraftIsPublic(e.target.checked)}
                    className="rounded border-stone-300 accent-stone-900"
                  />
                  <span className="font-medium">Publish to Community Gallery</span>
                  <span className="text-stone-400">
                    ({draftIsPublic ? 'Visible & forkable by others' : 'Private to your account'})
                  </span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowBindingsHelp((v) => !v)}
                  className="text-xs text-stone-600 hover:text-stone-900 underline"
                >
                  {showBindingsHelp ? 'Hide Binding Reference' : 'Template Binding Reference'}
                </button>
              </div>

              {showBindingsHelp && (
                <div className="rounded-md bg-stone-50 border border-stone-200 p-3 text-[11px] text-stone-700 space-y-1.5">
                  {draftEngine === 'typst' ? (
                    <>
                      <p className="font-semibold text-stone-900">Typst Injected Bindings</p>
                      <p>
                        Automatically injected before your template:{' '}
                        <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#profile</code>,{' '}
                        <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#tokens</code>,{' '}
                        <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#headings</code>,{' '}
                        <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#accent</code>,{' '}
                        <code className="font-code bg-white px-1 py-0.5 rounded border border-stone-200">#body-color</code>.
                      </p>
                      <p>
                        Mustache shortcuts also supported:{' '}
                        <code className="font-code">{'{{name}}'}</code>, <code className="font-code">{'{{label}}'}</code>,{' '}
                        <code className="font-code">{'{{email}}'}</code>, <code className="font-code">{'{{summary}}'}</code>.
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-stone-900">LaTeX Mustache Bindings</p>
                      <p className="font-code leading-relaxed">
                        {'{{basics.name}}'}, {'{{basics.label}}'}, {'{{basics.email}}'}, {'{{basics.phone}}'},{' '}
                        {'{{basics.location}}'}, {'{{basics.summary}}'}, {'{{tokens.accentColor}}'},{' '}
                        {'{{tokens.textColor}}'}, {'{{sections.body}}'}, {'{{sections.work}}'}, {'{{headings.work}}'}
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Sanitizer Status Strip */}
            <div
              className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                errorCount > 0
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : warningCount > 0
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-center gap-2">
                {errorCount > 0 ? (
                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                ) : warningCount > 0 ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span className="font-medium">
                  {errorCount > 0
                    ? `Security Sanitizer Blocked ${errorCount} Unsafe Primitive${errorCount > 1 ? 's' : ''}`
                    : warningCount > 0
                    ? `Sanitizer Passed with ${warningCount} Warning${warningCount > 1 ? 's' : ''}`
                    : `Live ${draftEngine === 'latex' ? 'TeX' : 'Typst'} Sanitizer Passed — Safe to Compile & Share`}
                </span>
              </div>
              <span className="font-code text-[10px] opacity-80">
                {draftSource.split('\n').length} lines · {draftSource.length.toLocaleString()} chars
              </span>
            </div>

            {/* Findings List */}
            {allEditorFindings.length > 0 && (
              <div className="bg-white border border-stone-200 rounded-lg divide-y divide-stone-100 overflow-hidden">
                {allEditorFindings.map((finding, idx) => (
                  <div
                    key={`${finding.code}-${finding.line ?? 'global'}-${idx}`}
                    className={`px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                      finding.severity === 'error' ? 'bg-rose-50/40' : 'bg-amber-50/40'
                    }`}
                  >
                    <span
                      className={`font-code text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        finding.severity === 'error'
                          ? 'bg-rose-100 text-rose-800 border border-rose-200'
                          : 'bg-amber-100 text-amber-800 border border-amber-200'
                      }`}
                    >
                      {finding.code}
                    </span>
                    <div className="space-y-0.5 min-w-0 flex-1">
                      <p className="text-stone-900 font-medium">
                        {finding.line ? `Line ${finding.line}: ` : ''}
                        {finding.message}
                      </p>
                      {finding.snippet && (
                        <code className="font-code text-[11px] text-rose-700 bg-white px-1.5 py-0.5 rounded border border-rose-200 inline-block">
                          {finding.snippet}
                        </code>
                      )}
                    </div>
                    <span className="font-code text-[10px] uppercase text-stone-400 shrink-0">
                      {finding.source}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Raw Code Textarea */}
            <div className="bg-white border border-stone-200 rounded-lg overflow-hidden">
              <div className="bg-stone-100/80 border-b border-stone-200 px-3 py-1.5 flex items-center justify-between text-[11px] text-stone-600">
                <span className="font-code font-medium">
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
                rows={16}
                className="w-full p-3 font-code text-xs leading-relaxed text-stone-900 bg-white focus:outline-none resize-y"
              />
            </div>

            {/* Editor Status Banner */}
            {editorStatus && (
              <div
                role="alert"
                className={`rounded-lg border px-3.5 py-2.5 text-xs flex items-center gap-2 ${
                  editorStatus.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
                }`}
              >
                {editorStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span>{editorStatus.message}</span>
              </div>
            )}

            {/* Save Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-stone-500">
                Server-side validation runs automatically before saving or publishing.
              </span>
              <div className="flex items-center gap-2">
                {editingId && onDeleteCustomTemplate && (
                  <button
                    type="button"
                    onClick={() => handleDeleteTemplate(editingId)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-rose-200 bg-white text-rose-700 hover:bg-rose-50 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingTemplate || !clientSanitizer.safe}
                  onClick={handleSaveCustom}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-md bg-stone-900 text-white hover:bg-stone-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {savingTemplate
                    ? 'Validating & Saving...'
                    : draftIsPublic
                    ? 'Validate & Publish to Gallery'
                    : 'Validate & Save Template'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default TemplateStudioPanel;
