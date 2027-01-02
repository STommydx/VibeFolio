import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  Layers,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_DESIGN_TOKENS,
  DEFAULT_SECTION_ORDER,
  type CareerProfile,
  type DesignTokens,
  type LocaleCode,
  type MarginPreset,
  type PageSize,
  type SectionKey,
  type TemplateDefinition,
} from '../../types/career';
import { getSectionHeading, profileNeedsCjk } from '../../lib/locales';

export interface DesignTokensPanelProps {
  tokens: DesignTokens;
  locale: LocaleCode;
  profile: CareerProfile;
  activeTemplate: TemplateDefinition;
  onChangeTokens: (next: DesignTokens) => void;
  onChangeLocale: (next: LocaleCode) => void;
  onNavigate: (path: string) => void;
  initialSection?: 'language' | 'typography' | 'colors' | 'layout' | 'order';
}

const LOCALE_OPTIONS: ReadonlyArray<{ code: LocaleCode; short: string; native: string }> = [
  { code: 'en', short: 'EN', native: 'English' },
  { code: 'zh-Hans', short: '简中', native: '简体中文' },
  { code: 'zh-Hant', short: '繁中', native: '繁體中文' },
  { code: 'ja', short: 'JA', native: '日本語' },
  { code: 'ko', short: 'KO', native: '한국어' },
];

const BODY_FONT_OPTIONS: ReadonlyArray<{ value: DesignTokens['fontFamily']; label: string }> = [
  { value: 'inter', label: 'Inter — Clean Sans' },
  { value: 'georgia', label: 'Georgia — Editorial Serif' },
  { value: 'source-serif', label: 'Source Serif — Scholarly' },
  { value: 'jetbrains', label: 'JetBrains Mono — Technical' },
  { value: 'noto-cjk', label: 'Noto CJK — Bilingual' },
];

const HEADING_FONT_OPTIONS: ReadonlyArray<{ value: DesignTokens['headingFont']; label: string }> = [
  { value: 'newsreader', label: 'Newsreader — Editorial Serif' },
  { value: 'inter', label: 'Inter — Swiss Sans' },
  { value: 'georgia', label: 'Georgia — Classic Serif' },
  { value: 'jetbrains', label: 'JetBrains Mono — Technical' },
  { value: 'noto-cjk', label: 'Noto CJK — Bilingual' },
];

const ACCENT_SWATCHES: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#1e3a5f', name: 'Oxford Navy' },
  { hex: '#3730a3', name: 'Swiss Indigo' },
  { hex: '#0f766e', name: 'Deep Teal' },
  { hex: '#7c2d12', name: 'Sienna Rust' },
  { hex: '#1d4ed8', name: 'Cobalt' },
  { hex: '#b91c1c', name: 'Vermilion' },
  { hex: '#292524', name: 'Charcoal' },
  { hex: '#3f6212', name: 'Moss Olive' },
];

const TEXT_SWATCHES: ReadonlyArray<{ hex: string; name: string }> = [
  { hex: '#1c1917', name: 'Warm Ink' },
  { hex: '#292524', name: 'Stone Charcoal' },
  { hex: '#18181b', name: 'Deep Graphite' },
  { hex: '#111827', name: 'Carbon' },
];

function getSectionCount(profile: CareerProfile, key: SectionKey): number {
  if (key === 'basics') return 1;
  const val = profile[key];
  return Array.isArray(val) ? val.length : 0;
}

export function DesignTokensPanel({
  tokens,
  locale,
  profile,
  activeTemplate,
  onChangeTokens,
  onChangeLocale,
  onNavigate,
  initialSection,
}: DesignTokensPanelProps) {
  const [sectionOrderOpen, setSectionOrderOpen] = useState(initialSection === 'order');
  const [showEmptySections, setShowEmptySections] = useState(false);

  const languageSectionRef = useRef<HTMLElement | null>(null);
  const typographySectionRef = useRef<HTMLElement | null>(null);
  const colorsSectionRef = useRef<HTMLElement | null>(null);
  const layoutSectionRef = useRef<HTMLElement | null>(null);
  const orderSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!initialSection) return;
    if (initialSection === 'order') {
      setSectionOrderOpen(true);
    }
    const targetRef =
      initialSection === 'language'
        ? languageSectionRef
        : initialSection === 'typography'
        ? typographySectionRef
        : initialSection === 'colors'
        ? colorsSectionRef
        : initialSection === 'layout'
        ? layoutSectionRef
        : orderSectionRef;

    const el = targetRef.current;
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.focus({ preventScroll: true });
    }
  }, [initialSection]);

  const cjkActive = useMemo(() => profileNeedsCjk(profile, locale), [profile, locale]);

  const orderedSections = useMemo(() => {
    const base =
      tokens.sectionOrder && tokens.sectionOrder.length > 0
        ? [...tokens.sectionOrder]
        : [...DEFAULT_SECTION_ORDER];
    for (const key of DEFAULT_SECTION_ORDER) {
      if (!base.includes(key)) base.push(key);
    }
    return base;
  }, [tokens.sectionOrder]);

  const visibleOrderRows = useMemo(() => {
    return orderedSections
      .map((sec, idx) => ({ sec, idx, count: getSectionCount(profile, sec) }))
      .filter((entry) => showEmptySections || entry.sec === 'basics' || entry.count > 0);
  }, [orderedSections, profile, showEmptySections]);

  function updateToken<K extends keyof DesignTokens>(key: K, value: DesignTokens[K]) {
    onChangeTokens({ ...tokens, [key]: value });
  }

  function moveSection(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (index < 0 || index >= orderedSections.length || target < 0 || target >= orderedSections.length) {
      return;
    }
    const next = [...orderedSections];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    updateToken('sectionOrder', next);
  }

  const safeAccentHex = /^#[0-9a-fA-F]{6}$/.test(tokens.accentColor) ? tokens.accentColor : '#1e3a5f';
  const safeTextHex = /^#[0-9a-fA-F]{6}$/.test(tokens.textColor) ? tokens.textColor : '#1c1917';

  return (
    <div className="divide-y divide-stone-200 text-stone-900">
      {/* 1. Document Language (Single Source of Truth) */}
      <section
        ref={languageSectionRef}
        tabIndex={-1}
        aria-label="Document Language"
        className="pb-5 space-y-3 focus:outline-none"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-stone-600" />
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
              Document Language
            </h3>
          </div>
          <span className="font-code text-[11px] text-stone-500 uppercase">{locale}</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Select document language">
          {LOCALE_OPTIONS.map((opt) => {
            const active = locale === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => onChangeLocale(opt.code)}
                className={`flex items-center justify-between px-2.5 py-2 rounded-md border text-xs transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 focus-visible:ring-offset-1 ${
                  active
                    ? 'bg-indigo-50 border-indigo-200 text-[#3730A3] font-medium'
                    : 'bg-white border-stone-200 text-stone-700 hover:border-stone-300 hover:bg-stone-50'
                }`}
              >
                <span className="truncate">{opt.native}</span>
                <span className="font-code text-[10px] opacity-80 shrink-0 ml-1.5">{opt.short}</span>
              </button>
            );
          })}
        </div>

        {cjkActive && (
          <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200 rounded-md px-3 py-2 leading-relaxed">
            CJK typography active — localized section headings and bilingual CJK font shaping are automatically enabled.
          </p>
        )}
      </section>

      {/* 2. Typography */}
      <section
        ref={typographySectionRef}
        tabIndex={-1}
        aria-label="Typography"
        className="py-5 space-y-3.5 focus:outline-none"
      >
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
          Typography
        </h3>

        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Body Font</span>
            <select
              value={tokens.fontFamily}
              onChange={(e) => updateToken('fontFamily', e.target.value as DesignTokens['fontFamily'])}
              className="w-full text-[13px] bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1.5 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/30"
            >
              {BODY_FONT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-stone-700">Heading Font</span>
            <select
              value={tokens.headingFont}
              onChange={(e) => updateToken('headingFont', e.target.value as DesignTokens['headingFont'])}
              className="w-full text-[13px] bg-stone-50 border border-stone-200 rounded-md px-2.5 py-1.5 text-stone-900 focus:bg-white focus:border-[#3730A3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/30"
            >
              {HEADING_FONT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-4 pt-1">
            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-stone-700">Font Size</span>
                <span className="font-code text-stone-600 tabular-nums">
                  {tokens.fontSizePt.toFixed(1)} pt
                </span>
              </div>
              <input
                type="range"
                min={8.5}
                max={12}
                step={0.5}
                value={tokens.fontSizePt}
                onChange={(e) => updateToken('fontSizePt', Number(e.target.value))}
                className="w-full accent-[#3730A3]"
              />
            </label>

            <label className="block space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-stone-700">Line Height</span>
                <span className="font-code text-stone-600 tabular-nums">
                  {tokens.lineHeight.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={1.15}
                max={1.65}
                step={0.05}
                value={tokens.lineHeight}
                onChange={(e) => updateToken('lineHeight', Number(e.target.value))}
                className="w-full accent-[#3730A3]"
              />
            </label>
          </div>
        </div>
      </section>

      {/* 3. Colors */}
      <section
        ref={colorsSectionRef}
        tabIndex={-1}
        aria-label="Colors"
        className="py-5 space-y-4 focus:outline-none"
      >
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
          Color Palette
        </h3>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-700">Accent Color</span>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Accent color picker"
                value={safeAccentHex}
                onChange={(e) => updateToken('accentColor', e.target.value)}
                className="w-6 h-6 rounded border border-stone-200 cursor-pointer bg-white"
              />
              <input
                type="text"
                aria-label="Accent color hex"
                value={tokens.accentColor}
                onChange={(e) => updateToken('accentColor', e.target.value)}
                className="font-code w-20 text-xs px-1.5 py-1 border border-stone-200 rounded-md bg-stone-50 focus:bg-white text-stone-800"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {ACCENT_SWATCHES.map((s) => {
              const selected = tokens.accentColor.toLowerCase() === s.hex.toLowerCase();
              return (
                <button
                  key={s.hex}
                  type="button"
                  title={s.name}
                  aria-label={`Set accent color to ${s.name}`}
                  aria-pressed={selected}
                  onClick={() => updateToken('accentColor', s.hex)}
                  className={`w-6 h-6 rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/50 focus-visible:ring-offset-1 ${
                    selected ? 'border-stone-900 scale-110' : 'border-white ring-1 ring-stone-200 hover:scale-105'
                  }`}
                  style={{ backgroundColor: s.hex }}
                />
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-stone-700">Body Ink</span>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                aria-label="Body ink color picker"
                value={safeTextHex}
                onChange={(e) => updateToken('textColor', e.target.value)}
                className="w-6 h-6 rounded border border-stone-200 cursor-pointer bg-white"
              />
              <input
                type="text"
                aria-label="Body ink color hex"
                value={tokens.textColor}
                onChange={(e) => updateToken('textColor', e.target.value)}
                className="font-code w-20 text-xs px-1.5 py-1 border border-stone-200 rounded-md bg-stone-50 focus:bg-white text-stone-800"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {TEXT_SWATCHES.map((s) => {
              const selected = tokens.textColor.toLowerCase() === s.hex.toLowerCase();
              return (
                <button
                  key={s.hex}
                  type="button"
                  title={s.name}
                  aria-label={`Set body ink to ${s.name}`}
                  aria-pressed={selected}
                  onClick={() => updateToken('textColor', s.hex)}
                  className={`w-6 h-6 rounded-full border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/50 focus-visible:ring-offset-1 ${
                    selected ? 'border-stone-900 scale-110' : 'border-white ring-1 ring-stone-200 hover:scale-105'
                  }`}
                  style={{ backgroundColor: s.hex }}
                />
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Page & Spacing */}
      <section
        ref={layoutSectionRef}
        tabIndex={-1}
        aria-label="Page and Spacing"
        className="py-5 space-y-3.5 focus:outline-none"
      >
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600">
          Page &amp; Spacing
        </h3>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="text-xs font-medium text-stone-700 block">Page Size</span>
            <div className="grid grid-cols-2 gap-1">
              {(['letter', 'a4'] as PageSize[]).map((size) => {
                const active = tokens.pageSize === size;
                return (
                  <button
                    key={size}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateToken('pageSize', size)}
                    className={`py-1.5 text-xs font-medium rounded-md border transition ${
                      active
                        ? 'bg-indigo-50 border-indigo-200 text-[#3730A3]'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {size === 'letter' ? 'Letter' : 'A4'}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-xs font-medium text-stone-700 block">Margins</span>
            <div className="grid grid-cols-3 gap-1">
              {(['compact', 'balanced', 'airy'] as MarginPreset[]).map((preset) => {
                const active = tokens.marginPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateToken('marginPreset', preset)}
                    className={`py-1.5 text-[11px] font-medium rounded-md border capitalize transition ${
                      active
                        ? 'bg-indigo-50 border-indigo-200 text-[#3730A3]'
                        : 'bg-white border-stone-200 text-stone-700 hover:bg-stone-50'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <label className="block space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-stone-700">Section Spacing</span>
            <span className="font-code text-stone-600 tabular-nums">{tokens.sectionSpacingPt} pt</span>
          </div>
          <input
            type="range"
            min={6}
            max={18}
            step={1}
            value={tokens.sectionSpacingPt}
            onChange={(e) => updateToken('sectionSpacingPt', Number(e.target.value))}
            className="w-full accent-[#3730A3]"
          />
        </label>

        <div className="flex items-center justify-between pt-1">
          <div>
            <span className="text-xs font-medium text-stone-800 block">Contact &amp; Section Icons</span>
            <span className="text-[11px] text-stone-500">Show subtle icons beside contact links</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={tokens.showIcons}
            onClick={() => updateToken('showIcons', !tokens.showIcons)}
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 focus-visible:ring-offset-1 ${
              tokens.showIcons
                ? 'bg-[#3730A3] border-[#3730A3]'
                : 'bg-stone-200 border-stone-300'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                tokens.showIcons ? 'translate-x-4' : 'translate-x-0.5'
              }`}
            />
          </button>
        </div>
      </section>

      {/* 5. Collapsible Section Order */}
      <section
        ref={orderSectionRef}
        tabIndex={-1}
        aria-label="Section Order"
        className="py-5 space-y-3 focus:outline-none"
      >
        <button
          type="button"
          aria-expanded={sectionOrderOpen}
          aria-controls="design-tokens-section-order"
          onClick={() => setSectionOrderOpen((v) => !v)}
          className="w-full flex items-center justify-between text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 rounded"
        >
          <div className="flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-stone-600" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-stone-600 group-hover:text-stone-900">
              Section Order
            </span>
          </div>
          {sectionOrderOpen ? (
            <ChevronDown className="w-4 h-4 text-stone-500" />
          ) : (
            <ChevronRight className="w-4 h-4 text-stone-500" />
          )}
        </button>

        {sectionOrderOpen && (
          <div id="design-tokens-section-order" className="space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <label className="inline-flex items-center gap-1.5 text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showEmptySections}
                  onChange={(e) => setShowEmptySections(e.target.checked)}
                  className="rounded border-stone-300 accent-[#3730A3]"
                />
                <span>Show empty sections</span>
              </label>
              <button
                type="button"
                onClick={() => updateToken('sectionOrder', [...DEFAULT_SECTION_ORDER])}
                className="text-xs text-stone-600 hover:text-stone-900 underline"
              >
                Reset order
              </button>
            </div>

            <div className="divide-y divide-stone-200 border border-stone-200 rounded-lg overflow-hidden bg-white">
              {visibleOrderRows.map(({ sec, idx, count }) => (
                <div
                  key={sec}
                  className="flex items-center justify-between px-2.5 py-1.5 text-xs hover:bg-stone-50"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-code text-[10px] text-stone-500 tabular-nums w-5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-medium text-stone-800 truncate">
                      {getSectionHeading(locale, sec)}
                    </span>
                    {sec !== 'basics' && (
                      <span className="text-[11px] text-stone-500 tabular-nums shrink-0">
                        ({count})
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Move ${getSectionHeading(locale, sec)} up`}
                      disabled={idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      className="p-1 rounded border border-stone-200 text-stone-600 hover:bg-stone-100 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${getSectionHeading(locale, sec)} down`}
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
        )}
      </section>

      {/* 6. Reset & Deep Links */}
      <section className="pt-5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {activeTemplate.defaultTokens && (
            <button
              type="button"
              onClick={() =>
                onChangeTokens({
                  ...tokens,
                  ...activeTemplate.defaultTokens,
                })
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
            >
              <Sparkles className="w-3.5 h-3.5 text-stone-500" />
              Template Defaults
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onChangeTokens({
                ...DEFAULT_DESIGN_TOKENS,
                sectionOrder: [...DEFAULT_SECTION_ORDER],
              })
            }
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-stone-200 bg-white text-stone-700 hover:bg-stone-50 hover:border-stone-300 transition"
          >
            <RotateCcw className="w-3.5 h-3.5 text-stone-500" />
            Reset Defaults
          </button>
        </div>

        <div className="flex flex-col gap-1.5 pt-1 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('/templates')}
            className="inline-flex items-center justify-between px-3 py-2 rounded-md bg-stone-50 border border-stone-200 text-stone-700 hover:bg-stone-100 hover:text-stone-900 font-medium transition"
          >
            <span>Browse Template Gallery</span>
            <ExternalLink className="w-3.5 h-3.5 text-stone-500" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate(`/templates/studio/${encodeURIComponent(activeTemplate.id)}`)}
            className="inline-flex items-center justify-between px-3 py-2 rounded-md bg-stone-50 border border-stone-200 text-stone-700 hover:bg-stone-100 hover:text-stone-900 font-medium transition"
          >
            <span>Edit Template Code ({activeTemplate.engine === 'typst' ? 'Typst' : 'LaTeX'})</span>
            <ExternalLink className="w-3.5 h-3.5 text-stone-500" />
          </button>
        </div>
      </section>
    </div>
  );
}

export default DesignTokensPanel;
