# VibeFolio — Implementation-Ready UI/UX Redesign Plan

> **Status:** Draft 2 — Addresses all Round 1 `@ux-critic` findings (3 Critical, 2 High)  
> **Synthesizes:** [`docs/UX-GUIDELINE.md`](./UX-GUIDELINE.md) & [`docs/UX-AUDIT.md`](./UX-AUDIT.md)  
> **Scope:** Complete frontend UI/UX refactor of all 11 existing UI source files + 5 focused new modules (`router.ts`, `AppShell.tsx`, `Drawer.tsx`, `ResumesHubPage.tsx`, `SettingsPage.tsx`) across **3 strictly disjoint parallel Swarm workers**. Zero backend changes required (`server/index.ts:1016` already serves the SPA fallback `app.get(/.*/, ...)` cleanly while returning JSON `404` for `/api/*`).

---

## 1. Architecture Summary & Root-Cause Resolution

This redesign eliminates every `Critical` and `High` finding in `docs/UX-AUDIT.md` while preserving **100% of VibeFolio's functionality**:

| Audit Problem (`UX-AUDIT.md`) | Architectural Fix in This Plan |
| :--- | :--- |
| 7 flat top-level tabs on one URL (`/`), 2-row `~97px` header below `1536px` | Typed History-API router (`src/lib/router.ts`) + `56px` single-row `AppShell` with **5 calm destinations** (`Resumes`, `Templates`, `Shares`, `Community`, `Settings`). |
| Permanent 50/50 PDF split pane wastes 50% width on 5 of 7 tabs & misleads on Privacy | 50/50 live PDF split pane mounts **exclusively** on `/editor` & `/editor/:branchId` (plus optional preview toggle inside `/templates/studio`). All other routes are full-width. |
| `ProfileEditor.tsx` stacks 4 header rows (~230px) + all 18 sections + expanded forms | Left Section Outline (5 Core + populated optional sections only) + `+ Add Section` popover + 1-expanded-card-at-a-time accordions (`<= 4` collapsed data points) + `More & private fields` disclosure + unified JSON/BibTeX Import/Export modal. |
| `LivePreviewPane.tsx` wraps 2 toolbar rows + duplicates template picker + prints ms/cache bytes | Single quiet toolbar (`<= 5` controls: active template quick-picker pill, page count, zoom, single `Export PDF` button with print fallback, and `⋯` source/recompile/cache-settings menu). Local Cache UI moves to `/settings/ai`. |
| `AiAssistantPanel.tsx` opens ~380px AES-GCM vault by default + crushed 240px diff columns | Full BYOK Key Vault moves to `/settings/ai`. Editor `AI` drawer shows a 1-line provider status pill (with inline 1-line unlock if encrypted vault exists, or `Configure AI Key → /settings/ai`) + readable vertical diff cards preserving all provenance & claim warnings. |
| `TemplateStudioPanel.tsx` crushes 20+ cards & 20 black CTAs beside raw TeX editor | Split cleanly into `/templates` (full-width 3-col visual gallery, quiet `Apply`, live Preview modal, owned `Edit`/`Delete`), Editor `Style` drawer (`DesignTokensPanel`), and `/templates/studio` (dedicated raw code + sanitizer studio with edit vs remix `forkedFrom` parity). |
| `VisibilitySharePanel.tsx` defaults to 32+ row matrix with duplicate status badges | Flipped to lead with Active Share Links on `/shares` + `+ New Share Link` Quick Share modal (shared with Editor `Share` & Hub `Quick Share`, preserving `blindReview`, `maskOrganizations`, `circleIds`, `customExpiry`, `templateId`). `/shares/visibility` uses 3 collapsible accordions with single styled `<select>` + conditional inline `circleIds` picker. |
| `SocialAtprotoPanel.tsx` welds People Directory + raw ATProto XRPC/JWT tooling | People Directory moves to full-width `/community`; Bluesky Mutuals sync + collapsed `Advanced Protocol Publishing` (`/client-metadata.json` & manual PDS `putRecord`) move to `/settings/integrations`, hydrated cleanly from `myPublicCard`. |
| `ApiTokensPanel.tsx` promoted to top nav, 3x duplicate OpenAPI links, clipped `curl` | Moves to `/settings/api` inside Linear-style `SettingsPage`. Active tokens first, `+ Generate Token` modal, single header OpenAPI link pair, collapsible tabbed `API Quickstart`. |
| `slate-900` vs `stone-900` drift + double padding + nested scroll traps | Unified Swiss Editorial tokens in `src/index.css`; `AppShell` owns page scroll so panels never double-pad or nest scrollbars. |

---

## 2. Client-Side URL Router (`src/lib/router.ts`) & App Shell (`src/components/layout/AppShell.tsx`)

### 2.1 Canonical Route Table

`src/lib/router.ts` exports a zero-dependency, strictly typed History-API router (`parseRoute`, `useRouter`, `AppLink`) covering every route:

```ts
export type AppRoute =
  | { name: 'hub' }                                            // / or /resumes
  | { name: 'editor'; branchId?: string }                      // /editor or /editor/:branchId
  | { name: 'templates' }                                      // /templates
  | { name: 'template-studio'; templateId?: string }           // /templates/studio or /templates/studio/:templateId
  | { name: 'shares'; subRoute: 'links' | 'visibility' | 'circles' } // /shares, /shares/links, /shares/visibility, /shares/circles
  | { name: 'community' }                                      // /community
  | { name: 'settings'; section: 'ai' | 'integrations' | 'api' } // /settings, /settings/ai, /settings/integrations, /settings/api
  | { name: 'share-viewer'; shareId: string };                 // /s/:shareId
```

**Routing Rules & Edge Cases:**
1. **Normalization & Trailing Slashes:** Strip trailing slash (except `/`). `/resumes` resolves identically to `/` (`{ name: 'hub' }`). `/shares` defaults to `subRoute: 'links'`. `/settings` defaults to `section: 'ai'`.
2. **Deep-Link Branch Sync (`/editor/:branchId`):** When navigating to `/editor/:branchId`, `App.tsx` syncs `activeBranchId` to `branchId` if it exists in `branches`; if unknown (or `/editor` without param), it redirects cleanly via `replaceState` to `/editor/${activeBranch.branchId}` so the URL always reflects the active branch.
3. **Unknown Routes:** Any unrecognized path (not matching `/api/*` or `/s/:shareId`) gracefully falls back to `{ name: 'hub' }` via `replaceState('/', ...)`.
4. **Native Link Semantics (`AppLink`):** Renders a real `<a href={to}>` with `aria-current="page"` when active; intercepts plain left-clicks with `history.pushState` + custom `vf:navigate` event, while letting `Cmd/Ctrl/Shift/middle-click` open natively in a new tab.
5. **Document Title Sync:** Updates `document.title` per screen (e.g., `Resumes — VibeFolio`, `Master Profile — VibeFolio Editor`, `Templates — VibeFolio`, `Sharing & Privacy — VibeFolio`, `Settings — VibeFolio`).

### 2.2 Global Shell (`AppShell.tsx`) vs. Studio Top Bar

- **Non-Editor Routes (`/`, `/templates`, `/shares/*`, `/community`, `/settings/*`):** Wrapped in `<AppShell>`:
  - Visually-hidden-until-focused `Skip to main content` link (`#main-content`).
  - Single-row sticky `<header>` (`h-14`, `56px`, `bg-white/95 backdrop-blur border-b border-stone-200`):
    - **Left:** `V` editorial monogram (`bg-stone-900 text-stone-50`) + `VibeFolio` (`font-editorial text-lg font-semibold`) linking to `/`. (No noisy `Interactive Playground` pill beside the logo.)
    - **Center (`hidden md:flex`):** 4 workspace links (`Resumes` `/`, `Templates` `/templates`, `Shares` `/shares`, `Community` `/community`) with crisp active underline/pill (`aria-current="page"`).
    - **Right:** `Settings` link (`/settings/ai`, counts as the 5th nav item) + compact Account control (if signed out: secondary outline `Sign in` button; if signed in: `28px` avatar button opening a clean popover with name/email, `Saved to your account` status, `Settings`, and `Sign out`).
  - **Mobile Navigation (`< 768px`, `390px`):** Single compact top bar (Brand + Sign in/Avatar) + fixed bottom `<nav aria-label="Primary">` bar with the 5 destinations (`Resumes`, `Templates`, `Shares`, `Community`, `Settings`), each `min-h-11` (`44px`), with `pb-16 md:pb-0` on `<main>` so content is never obscured.
  - **Single Scroll Owner:** `<main id="main-content" className="flex-1">` lets the browser window scroll naturally on all non-editor routes — zero nested scrollbars and zero double padding!

- **Focused Document Studio (`/editor/:branchId`):** Replaces `<AppShell>` top nav with a single-row **`56px` Studio Top Bar** (`h-14 bg-white border-b border-stone-200 px-3 sm:px-4 flex items-center justify-between gap-2`), strictly honoring the `<= 6` right-cluster control budget:
  - **Left cluster (2 controls — zero nested interactive elements):**
    1. `← Resumes` ghost link (`AppLink to="/"`).
    2. **Branch & Language Joined Pill** (`inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 divide-x divide-stone-200`):
       - Left sibling `<button>`: **Branch Switcher** (`max-w-[160px] lg:max-w-[200px] truncate`) opening a clean dropdown of all branches (Title, monospace slug, locale badge, active checkmark) + `+ Fork new branch…`.
       - Right sibling `<button aria-label="Document language — open Style settings">`: Compact locale trigger (`EN`, `中文`, `JA`, `KO`) that opens the `Style` drawer directly to the **Document Language** section at the top — delivering 1-click CJK language discoverability without duplicating a `<select>` (`G6`).
  - **Right cluster (strictly `6` visible controls at `>= 1024px` — zero wrapping!):**
    1. `Style` ghost trigger (opens `Style` Drawer — Document Language & Design Tokens).
    2. `History` ghost trigger (opens `History` Drawer — Snapshots, Diff & Pull from Master).
    3. `AI` ghost trigger (opens `AI` Drawer — Tailor to JD, Import & Guided Coach).
       - *(At `1024px–1150px`, `Style`, `History`, `AI` use compact `px-2 text-xs` spacing so all 6 controls sit effortlessly on one `56px` row.)*
    4. `Share` secondary outline button (opens Quick Share Modal for the active branch).
    5. **`Save`** — **Single Primary CTA** (`bg-[#3730A3] text-white hover:bg-[#312E81]` when dirty with unsaved dot; calm muted outline `Saved ✓` when clean). Bound to `Cmd/Ctrl + S`.
    6. `⋯` Overflow popover (`Import / Export JSON & BibTeX`, `Account / Sign in or Sign out`).
    - *(Note: The single `Export PDF` action lives directly on `LivePreviewPane`'s calm 5-control toolbar right above the document — eliminating both top-bar crowding AND cross-worker ref coupling!)*
  - **Mobile (`< 1024px`, including `390px`):** Compact Studio Top Bar shows `←`, Branch/Language pill (`max-w-[150px] truncate`), `Save`, and `⋯`. The mobile `⋯` popover uses 3 clean labeled groups:
    - **Tools:** `Style & Language`, `History & Diff`, `AI Assistant`
    - **Document:** `Share Link`, `Import / Export JSON & BibTeX`
    - **Account:** `Sign in with Google` / `Sign out`
    - Immediately below the top bar, a full-width segmented toggle switches between `Edit` and `Preview` (where `Export PDF` sits directly on the preview toolbar).

- **Reusable Accessible Overlay Primitives (`src/components/layout/Drawer.tsx`):**
  - Exports `<Drawer open title subtitle width="md" | "lg" onClose children />` and `<Modal open title subtitle maxWidth="md" | "lg" onClose children />`.
  - Both implement `role="dialog" aria-modal="true" aria-labelledby`, `Esc` key dismissal, Tab focus trapping, automatic focus restoration to the triggering button on close, body scroll lock, backdrop click dismissal, and full-width mobile sheet adaptation (`w-full sm:w-[420px]` / `sm:w-[480px]`).

---

## 3. Design System Foundation (`src/index.css`)

Worker A updates `src/index.css` to define the Swiss Editorial Studio tokens cleanly so all 3 workers share identical visual DNA:

- **CSS Custom Properties (`:root`):**
  - `--vf-canvas: #FAFAF9;` (Warm parchment canvas)
  - `--vf-desk: #F2F1EE;` (Drafting desk backdrop for live PDF & share reader)
  - `--vf-surface: #FFFFFF;` (Crisp paper cards, modals, drawers)
  - `--vf-surface-subtle: #F5F5F4;` (Inset fills, outline rail, table headers)
  - `--vf-border: #E7E5E4;` / `--vf-border-strong: #D6D3D1;`
  - `--vf-ink: #1C1917;` / `--vf-ink-secondary: #57534E;` / `--vf-ink-muted: #78716C;`
  - `--vf-accent: #3730A3;` / `--vf-accent-hover: #312E81;` / `--vf-accent-soft: #EEF2FF;`
  - Semantic muted tones: `--vf-success: #15803D;`, `--vf-warning: #B45309;`, `--vf-danger: #B91C1C;`
- **Typography & Utility Rules:**
  - Preserve `.font-editorial` (`Newsreader`) and `.font-code` (`JetBrains Mono`), apply `tabular-nums` to counts/zoom/pages.
  - Global `:focus-visible` rule: `outline: 2px solid rgba(55, 48, 163, 0.45); outline-offset: 2px;` so no control ever loses keyboard focus visibility.
  - Cross-browser scrollbars: `scrollbar-width: thin; scrollbar-color: rgba(120, 113, 108, 0.3) transparent;` alongside WebKit rules.
  - `@media (prefers-reduced-motion: reduce)` resetting transitions and animations.
- **Strict Color Consistency Rule for All 3 Workers:**
  - **BANNED:** `bg-slate-*`, `text-slate-*`, `border-slate-*`, `bg-indigo-600`, `text-stone-400` on readable text, `animate-pulse` status dots.
  - **REQUIRED:** Warm `stone-*` neutrals + single primary accent `bg-[#3730A3] hover:bg-[#312E81]` (or `indigo-800` / `indigo-900`) + `text-stone-500` (`#78716C`) minimum ink for helper text/timestamps (`>= 4.7:1` WCAG AA contrast).

---

## 4. Disjoint 3-Worker Parallel Implementation Plan & Exact Contracts

To guarantee **zero merge conflicts** and **independent parallel compilation**, each worker owns a strictly disjoint file set. **Workers B and C MUST NOT import files created by Worker A** (`router.ts`, `AppShell.tsx`, `Drawer.tsx`), and **Workers B and C MUST NOT import from each other**. Instead, `src/App.tsx` injects `onNavigate: (path: string) => void` callbacks, render slots, and wraps drawer/modal content in `<Drawer>` / `<Modal>`.

### 4.1 Disjoint File Ownership Matrix

| Worker | Owned Files (Exclusive Write Access) | Forbidden Files |
| :--- | :--- | :--- |
| **Worker A (`ui-shell-hub`)** | • `src/index.css`<br>• `src/lib/router.ts` *(new)*<br>• `src/components/layout/AppShell.tsx` *(new)*<br>• `src/components/layout/Drawer.tsx` *(new)*<br>• `src/components/hub/ResumesHubPage.tsx` *(new)*<br>• `src/App.tsx` | All files in `src/components/studio/*`, `src/components/social/*`, `server/*`, `docs/*` |
| **Worker B (`ui-editor-studio`)** | • `src/components/studio/ProfileEditor.tsx`<br>• `src/components/studio/LivePreviewPane.tsx`<br>• `src/components/studio/VersioningPanel.tsx`<br>• `src/components/studio/AiAssistantPanel.tsx` | `src/App.tsx`, `src/index.css`, `src/lib/router.ts`, `src/components/layout/*`, `src/components/hub/*`, `src/components/social/*` |
| **Worker C (`ui-screens-settings`)** | • `src/components/social/TemplateStudioPanel.tsx`<br>• `src/components/social/VisibilitySharePanel.tsx`<br>• `src/components/social/SocialAtprotoPanel.tsx`<br>• `src/components/social/ApiTokensPanel.tsx`<br>• `src/components/social/SettingsPage.tsx` *(new)*<br>• `src/components/social/ShareViewerPage.tsx` | `src/App.tsx`, `src/index.css`, `src/lib/router.ts`, `src/components/layout/*`, `src/components/hub/*`, `src/components/studio/*` |

---

### 4.2 Worker A (`ui-shell-hub`) Detailed Specification

1. **`src/index.css`:** Add Swiss Editorial Studio `:root` variables, `:focus-visible`, Firefox `scrollbar-width: thin`, and `prefers-reduced-motion` rules.
2. **`src/lib/router.ts`:** Implement `AppRoute`, `parseRoute(pathname)`, `useRouter()`, and `AppLink` as specified in §2.1.
3. **`src/components/layout/AppShell.tsx`:** Implement global single-row `56px` top nav (`Resumes`, `Templates`, `Shares`, `Community`, `Settings` + Auth/Avatar popover), mobile `390px` bottom nav bar, skip link, auth fallback `role="alert"` banner slot, and `role="status"` toast slot.
4. **`src/components/layout/Drawer.tsx`:** Implement accessible `<Drawer>` and `<Modal>` primitives with `Esc` close, focus trap, focus restoration, and mobile full-width sheet behavior.
5. **`src/components/hub/ResumesHubPage.tsx`:**
   - Full-width centered container (`max-w-[1160px] mx-auto px-4 sm:px-6 py-8`).
   - **Pre-Sign-In Playground Strip (dismissible, shown when `!user`):** Single subtle `bg-white border border-stone-200 rounded-lg px-4 py-3` bar — calm human copy (*"Explore with a sample multilingual profile — edit live, try 20 layouts, and sign in when ready to save or share."*) with quiet link `Open Bilingual CJK Sample →` (`/editor/apac-bilingual-zh`). Zero infrastructure jargon.
   - **Header:** `Resumes` (`Newsreader` 28px) + count subtitle (`1 master profile · N tailored variants`); right actions: secondary `Import` button + **Single Primary CTA** `+ New Branch` (opens concise Fork Branch modal: Source branch selector, Branch title, auto-derived editable slug, short role description, Locale selector).
   - **Hub Import Modal (decoupled via render slot — zero `studio/*` import in `ResumesHubPage`):**
     - Target selector at top of modal: radio toggle `Update existing branch` (dropdown defaulting to `main`) OR `Create new tailored branch` (with branch name input).
     - 3 clean tabs: `JSON Resume` (file upload or paste via `importJsonResume` from `src/lib/importers`), `BibTeX` (appends parsed publications via `parseBibtex`), and `AI PDF / Text Parse` (renders `renderAiImportPane({ onApplyParsed })` slot passed from `App.tsx`, which mounts `<AiAssistantPanel initialMode="import" allowedModes={['import']} ... />` so zero `Tailor`/`Guided` tabs leak into the modal!).
     - On apply, updates or forks the chosen target branch and navigates directly to `/editor/${targetBranchId}` with a toast.
   - **3-Column Branch Document Card Grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5`):**
     - Immediately showcases the 3 seeded Playground branches (`main`, `academic-cv`, `apac-bilingual-zh`) or user's synced branches.
     - **Strict Accessible Card DOM (zero nested interactive elements, `G11`):** Each card is `<article className="bg-white border border-stone-200 hover:border-stone-300 rounded-lg p-5 flex flex-col justify-between">` with:
       - Top clickable `<AppLink to={/editor/${b.branchId}}>` wrapping ONLY the miniature archetype layout strip, branch title (`Newsreader` 18px), slug/locale badges, and metadata line (`Updated <relative> · N active shares`).
       - Separate **sibling** footer row (`mt-4 pt-3 border-t border-stone-100 flex items-center justify-between`) containing `<AppLink to={/editor/${b.branchId}}>Open Editor →</AppLink>` and a sibling `⋯` `<button>` menu (`Fork branch`, `Quick Share`, `Delete` for non-main with inline confirmation). NEVER nest `<button>` inside `<a>`!
6. **`src/App.tsx`:**
   - Replaces `activeTab` state with `useRouter()`.
   - Preserves 100% of existing Firebase Auth, Firestore subscriptions, Playground state seeding, branch/commit/visibility/circle/shareLink/template/social handlers, and `/s/:shareId` immediate route handling.
   - **Critical Firestore Rules Fix in `handleCreateShareLink(link: ShareLink)`:** Resolve `const targetBranch = branches.find((b) => b.branchId === link.branchId) ?? activeBranch;` and persist `targetBranch` via `saveBranch({ ...targetBranch, ownerId: signedUser.uid, updatedAt: new Date().toISOString() })` BEFORE `saveShareLink(...)`! This guarantees Hub `⋯ → Quick Share` on a non-active branch or branch switches inside the Quick Share modal always satisfy Firestore Rules.
   - Computes `myPublicCard = useMemo(() => user ? publicProfiles.find((p) => p.uid === user.uid) : undefined, [publicProfiles, user])` and passes it to `<SettingsPage>` so `/settings/integrations` hydrates saved Bluesky handle / DID / headline on mount.
   - Registers global `Cmd/Ctrl + S` shortcut on `editor` route to trigger `handleSaveToCloud()`.
   - Renders the **Editor Screen (`/editor/:branchId`)** with the minimal `56px` Studio Top Bar, 50/50 desktop split (`lg:grid-cols-12`, 6/6) / mobile segmented `Edit | Preview` toggle, passes **`key={activeBranch.branchId}`** to `<ProfileEditor>` (ensuring `expandedItemId` and session-added empty sections reset cleanly on branch switch!), and coordinates the 4 Tier 2 overlays via `<Drawer>` & `<Modal>`:
     - `activeDrawer: 'style' | 'history' | 'ai' | null` (mutually exclusive).
     - `quickShareBranchId: string | null` (supports Quick Share from both Editor active branch AND any Hub card's `⋯ → Quick Share`!).
     - `editorImportExportOpen: boolean` (triggered from Editor Top Bar `⋯` menu).

---

### 4.3 Worker B (`ui-editor-studio`) Detailed Specification & Exact Prop Contracts

All 4 files MUST adopt the Swiss Editorial palette (`stone-*` + `#3730A3` accent — **zero `slate-*` classes**).

#### 1. `src/components/studio/ProfileEditor.tsx`
- **Exact Props Contract:**
```ts
export interface ProfileEditorProps {
  profile: CareerProfile;
  locale: LocaleCode;
  onChangeProfile: (next: CareerProfile) => void;
  onImportProfile: (next: CareerProfile, commitMsg: string) => void;
  /** Controlled by Editor Top Bar `⋯` menu to open the unified JSON Resume / BibTeX / VibeFolio JSON modal */
  importExportModalOpen?: boolean;
  onCloseImportExportModal?: () => void;
}
```
*(Note: `onChangeLocale` is intentionally removed because Document Language lives exclusively in `DesignTokensPanel` inside the `Style` drawer — preventing unused-prop lint warnings and enforcing `G6` Single Source of Truth!)*

- **UX Refactoring Requirements:**
  - **Eliminate 4-row stacked header (`L445–571`):** Remove the permanent Import/Export JSON bar, the Document Locale bar, the 3-group segmented tabs (`Core / Academic / Additional`), and the debug `Heading: ...` readout.
  - **Clean Two-Part Layout inside the Editor Left Pane:**
    - On `>= 1280px` (`xl:flex`): Slim sticky left **Section Outline Rail (`w-44 shrink-0 bg-stone-50/70 border-r border-stone-200 py-4 px-2.5`)** + scrollable active section form (`flex-1 px-6 py-6 max-w-[640px] mx-auto`).
    - On `< 1280px`: Single-row horizontally scrollable section pill strip at top of editor + `+ Add Section` button (zero vertical stacking!).
  - **Progressive Section Visibility:**
    - Always list the **5 Core sections** (`Basics`, `Experience`, `Education`, `Projects`, `Skills`).
    - Automatically list any **Academic** or **Additional** section that currently has `length > 0` items OR was explicitly added by the user during the session, grouped under subtle `Academic` / `Additional` dividers.
    - **`+ Add Section` Popover:** Lists remaining unadded sections grouped into `Academic CV` (`Publications`, `Grants`, `Teaching`, `Talks`, `Patents`, `Service`, `Advising`) and `Additional` (`Awards`, `Certificates`, `Volunteer`, `Languages`, `Interests`, `References`). Clicking a section adds it to the outline and selects it immediately!
  - **Accordion Entry Cards (`<= 4` collapsed data points, 1 expanded at a time):**
    - Every list section renders items as calm collapsed cards showing: (1) Title/Role, (2) Org/Institution/Venue, (3) Date Range, (4) Bullet/Tag count + Reorder (`↑`/`↓`), Expand/Collapse chevron (`aria-expanded`), and Delete button.
    - Clicking a card header expands **only that item** (`expandedItemId` state; adding a new item auto-expands it).
    - **Progressive Field Disclosure (`More & private fields`):** Inside each expanded card, display `<= 6` essential fields first. Tuck optional, specialized, and sensitive fields behind a clean `<button aria-expanded>` toggle (`More & private fields ▸`):
      - `Basics`: Core = Full Name, Professional Headline, Email, Phone, City/Region, Summary, Profiles list (compact). `More & private fields` = Native/CJK Name, Pronouns, Photo URL, Website URL, Street Address, Postal Code, Country Code (quiet lock icon on private-by-default fields).
      - `Work`: Core = Position, Company, Location, Start/End Dates, Summary, Highlights. `More & private fields` = Company URL, Compensation Notes (quiet lock icon: `Private by default`).
      - `Education`: Core = Institution, Study Type, Field/Area, Start/End Dates, GPA/Score (quiet lock icon). `More & private fields` = Thesis/Dissertation Title, Advisor, Honors & Fellowships, Relevant Courses.
      - `Publications`: Core = Title, Authors, Venue, Date, Type. `More & private fields` = DOI, URL, Equal Contribution toggle, Summary/Award Note, Raw BibTeX textarea.
  - **Unified Import / Export Modal (`JSON Resume` | `BibTeX` | `VibeFolio JSON`):**
    - Triggered from Editor Top Bar `⋯ → Import / Export JSON & BibTeX` (`importExportModalOpen`), so academics can import BibTeX immediately even before adding `Publications` (importing BibTeX automatically populates & reveals `Publications` in the outline!).
    - Also triggerable contextually right inside the `Publications` section header via `Import / Export BibTeX`, opening directly to the `BibTeX` tab.

#### 2. `src/components/studio/LivePreviewPane.tsx`
- **Exact Props Contract:**
```ts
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
```
- **UX Refactoring Requirements:**
  - **Single Calm Toolbar (`h-11 px-3 border-b border-stone-200/80 bg-[#F2F1EE]/95 flex items-center justify-between gap-2` — strictly `<= 5` visible controls):**
    1. **Active Template Quick-Picker Pill** (`max-w-[160px] sm:max-w-[220px] truncate` so it never overflows `390px`!): shows template name + engine dot (`Typst` / `LaTeX`), opens lightweight archetype-grouped quick-switch popover + footer link `Browse All 20+ Templates →` calling `onOpenTemplateGallery?.()`.
    2. **Page Counter** (`1 / 2`, `tabular-nums`, hidden if single page on narrow `< 440px` or compact `1/2`).
    3. **Zoom Controls** (`-` / `Fit` / `+`, `tabular-nums`).
    4. **Single `Export PDF` Button** (secondary outline button with guaranteed print-to-PDF fallback when WASM PDF bytes are unavailable — single PDF export control in the entire Editor!).
    5. **`⋯` Overflow Popover:** Contains `View Generated Source` (toggles inline source viewer with clear `← Back to PDF` bar), `Download .typ / .tex Source`, `Recompile`, and quiet link `Cache Settings →` calling `onOpenCacheSettings?.()`.
  - **Zero Noisy Telemetry:** Show a subtle spinner only while compiling and a compact warning badge ONLY if `warnings.length > 0` or `error` — never print `Fast Preview`, `142ms`, `Cache Hit`, or `Local Compiler Cache 420 KB` on the toolbar!
  - **Responsive Paper Stage (`bg-[#F2F1EE]`):** Replace hardcoded `580 * zoom` width with container-responsive width (`min(100%, 680px)` scaled cleanly by `zoom` with `Fit` default) and crisp paper elevation (`bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5`).

#### 3. `src/components/studio/VersioningPanel.tsx`
- **Exact Props Contract:**
```ts
export interface VersioningPanelProps {
  branches: ResumeBranch[];
  activeBranch: ResumeBranch;
  commits: BranchCommit[];
  onSelectBranch: (branchId: string) => void;
  onForkBranch: (source: ResumeBranch, slug: string, name: string, desc: string) => void;
  onCommitSnapshot: (message: string) => void;
  onApplyPull: (nextData: CareerProfile, summary: string) => void;
  onDeleteBranch?: (branchId: string) => void;
  /** Slim drawer mode (default true) omits duplicate Branch cards/Fork form since Hub & Top Bar own them */
  drawerMode?: boolean;
}
```
- **UX Refactoring Requirements:**
  - Designed cleanly for the Editor's **`480px` History Drawer**.
  - **Zero Duplicate Controls:** In `drawerMode` (default `true`), omit the redundant 2-column Branches grid and inline Fork form (owned by `/` Hub & Editor Branch Switcher).
  - **Clean 3-Segment Switcher (`Snapshots` | `Compare` | `Pull from Master`):**
    - *Snapshots:* Single-line named snapshot input (`Snapshot note…`) + `Save Snapshot` button, followed by a calm chronological timeline (message, relative timestamp, quiet 7-char monospace SHA, and `Compare` action).
    - *Compare (Visual Diff):* Clean commit-A vs commit-B (or Branch vs Master) pickers. **All diff entries start collapsed** (`expandedDiffKeys[key] ?? false`) with scannable field-level summary badges (`+2 added`, `~1 edited`, `-1 removed`). Expanding shows clean vertical stacked `Before` / `After` human-readable field comparisons (never crushed `245px` 2-col JSON `<pre>` boxes!), with an optional `Expand Wide View` modal for side-by-side inspection.
    - *Pull from Master:* Plain-language badges (`New in Master`, `Updated in Master`, `Edited in Both`), hiding raw internal `itemId`s, with checkboxes and `Pull Selected Updates` CTA.

#### 4. `src/components/studio/AiAssistantPanel.tsx`
- **Exact Props Contract:**
```ts
export interface AiAssistantPanelProps {
  masterProfile: CareerProfile;
  activeProfile: CareerProfile;
  onApplyParsedProfile: (profile: CareerProfile) => void;
  onApplyTailoredProfile: (profile: CareerProfile, commitMsg: string) => void;
  /** Optional fork action for JD Tailoring ("Fork to New Branch") */
  onForkTailoredProfile?: (profile: CareerProfile, commitMsg: string) => void;
  onApplyGuidedPatch: (patch: Partial<CareerProfile>) => void;
  /** Optional initial mode ('tailor' in Editor AI drawer, 'import' in Hub Import modal) */
  initialMode?: 'tailor' | 'import' | 'guided';
  /** Restrict visible modes (e.g., ['import'] in Hub Import modal hides Tailor & Guided tabs) */
  allowedModes?: Array<'tailor' | 'import' | 'guided'>;
  /** Navigate to /settings/ai to configure or manage the BYOK Key Vault */
  onOpenAiSettings?: () => void;
}
```
- **UX Refactoring Requirements:**
  - **Shared BYOK Vault State (`src/ai/vault.ts`):** Reads `getSessionConfig()` and `hasEncryptedVault()` on mount so any key saved in `/settings/ai` is immediately active when opening the `AI` drawer (and unlocking inline immediately updates the shared session store).
  - **Remove Default-Open ~380px Crypto Vault:** Replace the expanded AES-GCM/PBKDF2 form (`L498–721`) with a **compact 1-line Provider Status Strip**:
    - Active session key: `Connected · OpenAI (gpt-4o-mini)` + quiet `Manage →` link calling `onOpenAiSettings?.()`.
    - Encrypted local vault locked: `AI Key Locked` + inline 1-line passphrase input + `Unlock` button + `Settings →`.
    - Unconfigured: `No AI provider connected` + clean secondary button `Configure API Key →` calling `onOpenAiSettings?.()`.
  - **Mode Filtering:** Render the segmented mode bar (`Tailor to JD` | `Import Resume` | `Guided Coach`) ONLY when `allowedModes` is omitted or has `> 1` mode. When `allowedModes={['import']}` (Hub Import modal), render the Import workflow directly with zero extra tabs!
  - **Readable Diffs & Grounding Honesty:**
    - *Tailor to JD:* Render rewrites as **readable full-width vertical Original → Proposed diff cards** (max 2 nesting levels, zero crushed `240px` side-by-side boxes!). Preserve every `sourceItemIds[]` provenance pill, inline amber `role="alert"` **"Unsupported Claim — Verify"** badge, missing-qualifications honesty callout, and mandatory approval actions (`Apply to Branch` + `Fork to New Branch` when `onForkTailoredProfile` is provided).
    - *Import Resume:* Upload PDF (client-side PDF.js extraction) or paste resume text → field-by-field preview & merge.
    - *Guided Coach:* Topic selector + calm chat bubbles summarizing suggested patches in **plain English** with a collapsed `View raw JSON` toggle + `Apply Patch`.

---

### 4.4 Worker C (`ui-screens-settings`) Detailed Specification & Exact Prop Contracts

All 6 files MUST adopt the Swiss Editorial palette (`stone-*` + `#3730A3` accent — **zero `slate-*` classes**). Worker C MUST NOT import anything from `src/components/studio/*` (use `compileAnyTemplate` and `renderPdfToCanvases` from `src/compilers/index` directly for previews, just like `ShareViewerPage.tsx:41`).

#### 1. `src/components/social/TemplateStudioPanel.tsx`
- **Exports:**
  1. `export function TemplateStudioPanel(props: TemplateStudioPanelProps)` — handles `/templates` (`mode="gallery"`) and `/templates/studio` (`mode="studio"`).
  2. `export function DesignTokensPanel(props: DesignTokensPanelProps)` — slim panel mounted inside the Editor's **`400px` Style Drawer**.
- **Exact Props Contracts:**
```ts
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

export interface DesignTokensPanelProps {
  tokens: DesignTokens;
  locale: LocaleCode;
  profile: CareerProfile;
  activeTemplate: TemplateDefinition;
  onChangeTokens: (next: DesignTokens) => void;
  onChangeLocale: (next: LocaleCode) => void;
  onNavigate: (path: string) => void;
}
```
- **UX Refactoring Requirements:**
  - **`mode="gallery"` (`/templates`, full-width `max-w-[1280px] mx-auto px-4 sm:px-6 py-8`):**
    - Page header: `Templates` (`Newsreader` 28px), subtitle (`20 built-in Typst & LaTeX layouts plus community designs`), target branch chip (`Applying to: <activeBranchName>`), and secondary button `Template Code Studio →` (`onNavigate('/templates/studio')`).
    - Single clean filter row: Search input, Source segmented pills (`All`, `Built-in`, `My Templates`, `Community`), Engine filter (`All`, `Typst`, `LaTeX`), Archetype dropdown (all 10 archetypes).
    - 3-column responsive card grid (`grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5`). Each card shows a crisp miniature layout schematic for its archetype, title, 1-line description, single quiet engine pill (`Typst` or `LaTeX`), and `#3730A3` active ring + `Active` pill ONLY on the selected template.
    - **Card Actions (100% Parity, Zero 20 Black Buttons):**
      - All cards: quiet secondary `Preview` (opens accessible modal compiling `activeProfile` live via `compileAnyTemplate` + `renderPdfToCanvases` from `src/compilers/index`) and quiet `Apply` button.
      - Owned custom templates (`tpl.ownerId === currentUserUid`): `Edit` (`onNavigate('/templates/studio/' + tpl.id)`) + `Delete` (with inline confirmation calling `onDeleteCustomTemplate?.(tpl.id)`).
      - Built-in & other community templates: `Remix` (`onNavigate('/templates/studio/' + tpl.id)`).
  - **`mode="studio"` (`/templates/studio` & `/templates/studio/:templateId`, Tier 3 dedicated author route):**
    - Minimal top bar (`← Templates`, Template Name, Engine toggle `Typst`/`LaTeX`, Archetype select, `Publish to Community` toggle, `Validate`, and single Primary CTA `Save Template` / `Save Changes`).
    - **Edit vs. Remix Parity:**
      - If `initialTemplateId` matches a custom template owned by `currentUserUid`: load for in-place editing (`Save Changes`), show `Delete` button with confirmation, and preserve `forkedFrom` immutably.
      - If `initialTemplateId` matches a built-in or another user's community template: initialize as a **remix** with a new custom template ID (`Save Remix`) and set `forkedFrom: source.id` attribution.
      - If no `initialTemplateId`: initialize a clean new custom template starter.
    - Two-column author layout: `JetBrains Mono` raw code editor + collapsible Binding Reference accordion on left; real-time Client + Server **TeX Security Sanitizer** diagnostics banner (`role="alert"` on blocked primitives like `\write18`, `\input`, `\catcode`) + toggleable live compiled PDF preview (rendered via `compileAnyTemplate` + `renderPdfToCanvases` from `src/compilers/index`) on right.
  - **`DesignTokensPanel` (Editor `Style` Drawer, `400px`):**
    - Very first section at top: **Document Language** (`EN`, `简体中文`, `繁體中文`, `日本語`, `한국어` — single source of truth for locale, immediately visible when clicked from the Studio Top Bar locale pill!) with subtle CJK typography status when CJK script is active.
    - Grouped controls: Typography (`fontFamily`, `headingFont`, `fontSizePt`, `lineHeight`), Color Swatches (`accentColor`, `textColor`), Page & Spacing (`pageSize` Letter/A4, `marginPreset` Compact/Balanced/Airy, `sectionSpacingPt`, `showIcons`), Section Order (populated sections first with human-readable labels + `Show empty sections` toggle), `Reset Defaults`, and bottom links `Browse Template Gallery →` (`/templates`) & `Edit Raw Code →` (`/templates/studio`).

#### 2. `src/components/social/VisibilitySharePanel.tsx`
- **Exports:**
  1. `export function VisibilitySharePanel(props: VisibilitySharePanelProps)` — full-width `/shares` workspace.
  2. `export function QuickShareModalContent(props: QuickShareModalContentProps)` — focused 1-screen Quick Share form used by Editor `Share` modal, Hub `Quick Share` modal, and `/shares` `+ New Share Link` modal!
- **Exact Props Contracts:**
```ts
export interface VisibilitySharePanelProps {
  branches: ResumeBranch[];
  branch: ResumeBranch;
  onSelectBranch: (branchId: string) => void;
  activeSubRoute: 'links' | 'visibility' | 'circles';
  onChangeSubRoute: (sub: 'links' | 'visibility' | 'circles') => void;
  allTemplates: TemplateDefinition[];
  circles: SharingCircle[];
  shareLinks: ShareLink[];
  isAuthenticated: boolean;
  onUpdateVisibility: (policy: VisibilityPolicy) => void;
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onDeleteCircle: (circleId: string) => Promise<void>;
  onCreateShareLink: (link: ShareLink) => Promise<void>;
  onRevokeShareLink: (shareId: string) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onNavigate: (path: string) => void;
}

export interface QuickShareModalContentProps {
  branch: ResumeBranch;
  /** Optional list of all branches so user can switch target branch when opened from /shares */
  branches?: ResumeBranch[];
  allTemplates: TemplateDefinition[];
  circles: SharingCircle[];
  isAuthenticated: boolean;
  onCreateShareLink: (link: ShareLink) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onClose: () => void;
  onOpenVisibilitySettings?: () => void;
}
```
- **UX Refactoring Requirements:**
  - Full-width centered layout (`max-w-[1040px] mx-auto px-4 sm:px-6 py-8`), **zero PDF split pane**.
  - Header: `Sharing & Privacy` (`Newsreader` 28px), branch context selector (`Policy for: <branch>`), and **Single Primary CTA** `+ New Share Link` (opens Quick Share modal).
  - Clean horizontal underline sub-navigation (`Share Links`, `Visibility Matrix`, `Circles`) synced to `/shares`, `/shares/visibility`, `/shares/circles`.
  - **`QuickShareModalContent` Full Parity Requirements:**
    - Target branch selector (if `branches` provided; else read-only chip showing `branch.name`).
    - Link Label input + optional `Template Override` dropdown (`Use branch template` default or any item from `allTemplates`).
    - Audience selector (`Public signed-in`, `Followers`, `Mutuals`, `Circles`) + conditional **`circleIds` multi-select checkboxes** when `audience === 'circles'` (with helpful prompt if user has no circles yet).
    - Expiry presets (`24h`, `7d`, `30d`, `Custom`) + conditional **`customExpiry` `datetime-local` input** when `Custom` is selected.
    - **Both** anonymization toggles preserved: `Blind Review Mode` (`blindReview`) AND `Mask Employers & Institutions` (`maskOrganizations`).
    - Instant copyable `/s/:shareId` URL confirmation view after creation + link `Configure Visibility Rules →`.
  - **Default View (`links`):** Calm list/table of Active & Revoked share links (Label, Branch slug, Audience & `Blind Review` pill, Expiry/Status, Copy URL, Open `/s/:shareId`, Revoke with confirmation).
  - **Visibility Matrix (`visibility`):** Default Branch Audience selector + **3 Collapsible Category Accordions** (only #1 open by default):
    1. `Contact & Sensitive Fields (9)` — human-readable labels (no raw schema paths), **single styled Audience `<select>` per row** (no duplicate adjacent status badge!), PLUS conditional inline **`circleIds` multi-select pills/checkboxes** whenever that row is set to `Circles`.
    2. `Resume Sections` — populated sections listed first + `Show empty sections` toggle + single `<select>` + conditional inline `circleIds` multi-select when set to `Circles`.
    3. `Individual Entry Overrides` — Work, Education, Publications, Projects with single `<select>` + conditional inline `circleIds` multi-select when set to `Circles`.
  - **Sharing Circles (`circles`):** Existing circles card grid first + `+ New Circle` modal (Circle Name, Member Emails primary; `User IDs & Bluesky DIDs` tucked inside `Advanced identifiers ▸` disclosure).

#### 3. `src/components/social/SocialAtprotoPanel.tsx`
- **Exports:**
  1. `export function SocialAtprotoPanel(props: SocialAtprotoPanelProps)` — clean full-width `/community` People & Network directory.
  2. `export function AtprotoBridgePanel(props: AtprotoBridgePanelProps)` — dedicated Bluesky & ATProto panel mounted inside `SettingsPage` at `/settings/integrations`.
- **Exact Props Contracts:**
```ts
export interface SocialAtprotoPanelProps {
  user: User | null;
  publicProfiles: PublicProfileCard[];
  myFollows: FollowEdge[];
  myFollowers: FollowEdge[];
  /** Default headline fallback for Edit My Public Card when user hasn't saved one yet */
  activeBranchLabel?: string;
  onFollow: (targetUid: string) => Promise<void>;
  onUnfollow: (targetUid: string) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
  onNavigate: (path: string) => void;
}

export interface AtprotoBridgePanelProps {
  user: User | null;
  /** Hydrates saved atprotoHandle, atprotoDid & headline on mount */
  myPublicCard?: PublicProfileCard;
  circles: SharingCircle[];
  activeBranch: ResumeBranch;
  customTemplates: TemplateDefinition[];
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
}
```
- **UX Refactoring Requirements:**
  - **`/community` (`SocialAtprotoPanel`):** Full-width `max-w-[1160px] mx-auto px-4 sm:px-6 py-8`, zero PDF pane. Clean header (`Community`, secondary `Edit My Public Card` modal button using `myPublicCard?.headline || activeBranchLabel`, quiet link `Sync Bluesky Mutuals → /settings/integrations`), filter row (`All`, `Mutuals`, `Following`, `Followers` + Search), 3-column member cards with uncluttered badges (`Mutual` or `Following`), `Follow`/`Unfollow`, and `View Resume` opening the Redacted Profile Viewer modal.
  - **`/settings/integrations` (`AtprotoBridgePanel`):** Hydrates saved `atprotoHandle` and `atprotoDid` from `myPublicCard` on mount. Calm plain-language top cards:
    1. **Bluesky Account & Handle:** Link Bluesky handle / ATProto DID.
    2. **Sync Bluesky Mutuals Circle:** 1-click fetch & sync into `"Bluesky Mutuals"` sharing circle (plain language, no XRPC endpoint names in headings).
    3. **Advanced Protocol Publishing (collapsed `<button aria-expanded>` disclosure by default):** Houses `/.well-known/atproto-client-metadata.json` diagnostics (with graceful localhost notice) and manual PDS `putRecord` publishing (`app.vibefolio.profile` / `app.vibefolio.template`, ephemeral JWT, with JSON payload preview collapsed behind a toggle).

#### 4. `src/components/social/ApiTokensPanel.tsx`
- **Exact Props Contract:** (unchanged signature — clean drop-in inside `SettingsPage`)
```ts
export interface ApiTokensPanelProps {
  isAuthenticated: boolean;
  onRequireSignIn: () => Promise<boolean>;
}
```
- **UX Refactoring Requirements:**
  - Sits cleanly inside `SettingsPage` (`/settings/api`, `max-w-[720px]` reading column).
  - Header: `Developer API & Tokens` + **single** pair of OpenAPI Docs & Spec links (eliminating 3x duplication!) + **Single Primary CTA** `+ Generate Token` (opens focused accessible modal for label, 4 expiry presets, and 5 scopes). Remove decorative `SHA-256 Hashed` badge.
  - One-time plaintext `vf_pat_*` reveal alert banner (`role="alert"`) immediately after creation with copy button.
  - Active & Revoked Tokens list appears **immediately above the fold**.
  - All 4 `curl` examples live inside a **collapsed-by-default `API Quickstart & Examples` accordion** with tabbed snippet switcher (zero page horizontal overflow).

#### 5. `src/components/social/SettingsPage.tsx` *(NEW)*
- **Exact Props Contract:**
```ts
export interface SettingsPageProps {
  activeSection: 'ai' | 'integrations' | 'api';
  onChangeSection: (section: 'ai' | 'integrations' | 'api') => void;
  user: User | null;
  /** Hydrates AtprotoBridgePanel with user's saved Bluesky handle & DID */
  myPublicCard?: PublicProfileCard;
  circles: SharingCircle[];
  activeBranch: ResumeBranch;
  customTemplates: TemplateDefinition[];
  onSaveCircle: (circle: SharingCircle) => Promise<void>;
  onUpdateMyProfile: (extra: Partial<PublicProfileCard>) => Promise<void>;
  onRequireSignIn: () => Promise<boolean>;
}
```
- **Layout & Contents:**
  - Linear/GitHub-style two-column container: `max-w-[1080px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-8`.
  - **Sticky Left Rail (`220px` on desktop, horizontal segmented pills on mobile):** `AI Key Vault (BYOK)` (`/settings/ai`), `Bluesky & ATProto` (`/settings/integrations`), `Developer API & Tokens` (`/settings/api`).
  - **Right Column (`max-w-[720px]`):**
    - **`ai` section:**
      - Card 1: **BYOK AI Provider & Key Vault** (reads/writes shared `src/ai/vault.ts` + `src/ai/providers.ts` so state syncs seamlessly with the Editor `AI` drawer): privacy statement, Provider (`OpenAI`, `Anthropic`, `Google Gemini`, `Custom OpenAI-Compatible`), Model, optional Base URL, API Key (show/hide toggle), Storage mode radios (`Session memory only — clears on reload` default vs `Encrypted local vault — AES-GCM + PBKDF2 passphrase`), Save / Unlock / Lock / Delete Vault controls.
      - Card 2: **Browser Storage & Local Preview Cache** (relocated from `LivePreviewPane`): displays `getCombinedCacheStats()` in plain language + `Clear Local Cache` button (`clearAllCompilerCaches()`).
    - **`integrations` section:** Renders `<AtprotoBridgePanel myPublicCard={myPublicCard} ... />`.
    - **`api` section:** Renders `<ApiTokensPanel ... />`.

#### 6. `src/components/social/ShareViewerPage.tsx`
- **Exact Props Contract:** (unchanged — 100% backward compatible!)
```ts
export interface ShareViewerPageProps {
  shareId: string;
  user: User | null;
  authLoading: boolean;
  onSignIn: () => Promise<void>;
  onBackToStudio: () => void;
}
```
- **UX Refactoring Requirements:**
  - Preserve mandatory **Google Sign-In gate (`[LOCKED — Q10]`)** with calm centered editorial card (`max-w-[440px]`), embedded-iframe fallback link, and clear `expired`/`revoked`/`denied`/`not-found` error states.
  - Minimal `56px` sticky bar: Brand mark, Document title (or `[Candidate]` + muted amber `Blind Review` pill), single clickable `Privacy Applied` popover (replacing the noisy 6-badge raw-field-path redaction banner), `Download PDF` (always available with print-to-PDF fallback), `Comments (N)` rail toggle button (`aria-expanded`), and `⋯` menu (`Structured Outline` | `View Source` | `Open Studio`).
  - **Clear Return Affordance:** Whenever `Structured Outline` or `View Source` is active, display an obvious `← Back to Document` button right at the top of the reader canvas so reviewers never feel stuck in secondary views!
  - Remove `Rendered via ... in Xms` telemetry.
  - Fix `Structured Outline` view to render **all populated visible sections** (all 18 `SectionKey`s, not just 4!).
  - Make the right **`Comments (N)` rail (`340px`) collapsible** on desktop and an overlay sheet on mobile (`390px`), retaining section/item anchoring, `All / Open / Resolved` filters, and owner Resolve/Reopen.

---

## 5. End-to-End User Journey Verification Plan

`@ux-critic` and post-implementation E2E verification MUST validate all 5 journeys:

1. **First-Time Unauthenticated Visitor on `/`:**
   - Lands on `/` → sees calm `Resumes Hub` with 3 sample document cards (`main`, `academic-cv`, `apac-bilingual-zh`, accessible non-nested card DOM) and 1 dismissible Playground callout strip. Zero login wall, zero editor forms, zero 50/50 split pane.
   - Clicks `Master Profile` card → URL transitions to `/editor/main` with live 50/50 PDF preview and instant 20-template switching. Clicking `Save` prompts Google Sign-In cleanly.
2. **Job Seeker Writing a 1-Page Resume, Switching Templates & Downloading PDF:**
   - On `/editor/main`, edits Experience in a single expanded accordion card (`<= 6` primary fields visible; Compensation hidden inside `More & private fields`).
   - Switches templates via Preview toolbar pill (`max-w-[160px] truncate` on mobile) or full-width `/templates` Gallery (3-col visual cards, live Preview modal, quiet 1-click `Apply`) and adjusts margins/fonts via Editor `Style` drawer.
   - Clicks single `Export PDF` button on the calm Preview toolbar → downloads PDF reliably (with print fallback).
3. **Academic Building a Bilingual CJK + BibTeX CV:**
   - Clicks `Open Bilingual CJK Sample →` (`/editor/apac-bilingual-zh`) or opens `/editor/academic-cv`.
   - Core 5 + populated Academic sections show in outline (cleanly reset via `key={activeBranch.branchId}` on branch switch); clicks `+ Add Section` popover to add `Grants` or `Teaching` on demand.
   - Imports BibTeX immediately via Editor Top Bar `⋯ → Import / Export JSON & BibTeX` OR contextually inside `Publications`; clicks the 1-click Locale badge (`EN`/`中文`) beside the Branch Switcher to open `Style` directly at **Document Language**.
4. **Sharing a Blind-Review Link & Configuring Field-Level Visibility:**
   - Clicks `Share` in Editor Top Bar (or `⋯ → Quick Share` on any Hub card — syncing the target `link.branchId` branch properly for Firestore Rules!) → Quick Share modal preserves `blindReview`, `maskOrganizations`, `circleIds`, `customExpiry`, and `templateId`, creating a copyable `/s/:shareId` link.
   - Navigates to `/shares` → sees Active Share Links first (no misleading unredacted PDF!). Switches to `/shares/visibility` → adjusts collapsed category accordions (single styled `<select>` + conditional inline `circleIds` picker) and `/shares/circles` → manages circles.
   - External reviewer opens `/s/:shareId` → hits strict Google Sign-In gate (`[LOCKED — Q10]`), views redacted/anonymized PDF with collapsible anchored `Comments` rail, full 18-section `Outline` with `← Back to Document`, and always-available `Download PDF`.
5. **Power User Configuring BYOK AI Vault, ATProto/Bluesky Mutuals & PATs:**
   - Navigates to `/settings/ai` → configures BYOK provider & AES-GCM encrypted vault (shared via `src/ai/vault.ts`) + checks Local Preview Cache (also reachable via Preview `⋯ → Cache Settings →`); returns to `/editor/main` → opens `AI` drawer and sees a clean 1-line `Connected` or `Unlock` strip, runs JD Tailoring with vertical diff cards, provenance pills, `"Unsupported Claim — Verify"` badges, and `Apply to Branch` / `Fork to New Branch`.
   - Navigates to `/settings/integrations` → sees saved Bluesky handle/DID pre-hydrated from `myPublicCard`, syncs `"Bluesky Mutuals"` circle, and optionally expands `Advanced Protocol Publishing` for `/client-metadata.json` & PDS `putRecord`.
   - Navigates to `/settings/api` → sees tokens above the fold, mints a scoped `vf_pat_*` token via `+ Generate Token` modal with one-time reveal alert, and optionally expands `API Quickstart & Examples`.

---

## 6. Gate Compliance Traceability (`G1`–`G12`)

| Gate | How This Plan Satisfies the Gate |
| :--- | :--- |
| **G1** | 15 URL routes via `src/lib/router.ts`; 50/50 PDF split pane mounted strictly on `/editor*` (and optional preview toggle inside `/templates/studio`). |
| **G2** | Global nav has exactly 5 items (`Resumes`, `Templates`, `Shares`, `Community`, `Settings`) in a single `56px` row at `1024px`, `1280px`, `1440px` (bottom bar on `390px`); Editor Top Bar right cluster strictly `<= 6` controls; Preview Toolbar strictly `<= 5` controls. |
| **G3** | Tier 3 tools live in `/templates/studio`, `/shares/visibility`, `/shares/circles`, `/community`, `/settings/*`; Tier 2 tools live in `Esc`-dismissible Drawers/Modals/Popovers. |
| **G4** | Exactly 1 solid `#3730A3` Primary CTA per screen/modal/drawer (`+ New Branch` on Hub, `Save` in Editor, `Save Template` in Studio, `+ New Share Link` on Shares, `+ Generate Token` on API). |
| **G5** | Editor outline shows Core 5 + populated sections only (`+ Add Section` popover for rest); 1 expanded accordion card at a time (`<= 4` collapsed points, `<= 6` initial fields + `More & private fields`); `key={activeBranch.branchId}` resets state on switch. |
| **G6** | Single Branch Switcher (Editor top bar), single Locale selector (`Style` drawer, 1-click opened via joined locale badge), single `Export PDF` (Preview toolbar), single Template quick-picker (Preview pill / `/templates`), single OpenAPI link pair (`/settings/api`), zero dead props. |
| **G7** | Unified Swiss Editorial tokens in `src/index.css` (`#FAFAF9`, `#F2F1EE`, `#FFFFFF`, `#1C1917`, `#3730A3`), zero `slate-*` classes, `<= 2` card nesting, `>= 4.5:1` contrast (no `stone-400` copy). |
| **G8** | Zero pulsing pills, zero bento grids, zero purple-on-dark gradients, zero Firestore/Cloud Run/WASM OPFS jargon in primary UI copy. |
| **G9** | 100% feature parity across all 18 sections, 20 templates + owned Edit/Delete + `forkedFrom` remixing, sanitizer, diff/pull, BYOK AI provenance/claim checks + fork, redaction/circles/`circleIds`/`maskOrganizations`/`customExpiry`, comments, ATProto (`myPublicCard` hydrated), PATs, and local cache controls. |
| **G10** | Verified layouts across `1440px`, `1280px`, `1024px`, and `390px` (segmented `Edit \| Preview` on mobile Editor, grouped mobile `⋯` menu, `max-w-[160px] truncate` template pill, full-width drawer sheets, zero horizontal overflow). |
| **G11** | `Cmd/Ctrl+S` save, `Esc` dismiss + focus restoration in `Drawer.tsx`, zero nested interactive elements on Hub cards/joined pills, global `:focus-visible` ring, semantic landmarks (`<header>`, `<nav>`, `<main>`, `<aside>`), `aria-current="page"`, `aria-expanded`, `role="dialog"`, `role="alert"`. |
| **G12** | Instant unauthenticated Playground access on `/` & `/editor/*` with EN + Academic + CJK branches and 20 templates; smooth Google Sign-In on save/share; strict Google Sign-In gate on `/s/:shareId` with `← Back to Document` on secondary views. |

---

## Iterative Review Log

- **Round 1 (Draft 1 — `@ux-architect`):** Synthesized `docs/UX-GUIDELINE.md` (#29) and `docs/UX-AUDIT.md` (#30) into a multi-screen URL architecture, unified Swiss Editorial `src/index.css` tokens, 3-worker strictly disjoint file ownership with locked TypeScript prop contracts, 5-journey verification plan, and `G1–G12` compliance matrix. Handed off to `@ux-critic`.
- **Round 1 Critique → Draft 2 (`@ux-critic` #34 → `@ux-architect`):** Resolved all 3 Critical and 2 High findings:
  1. **Tightened Editor Top Bar to `<= 6` right-cluster controls (`G2`/`G6`/`G10`):** Moved single `Export PDF` button cleanly onto `LivePreviewPane`'s 5-control toolbar (eliminating top-bar cramping & cross-worker ref coupling), added grouped mobile `390px` `⋯` menu & `max-w-[160px] truncate` on the Preview template pill, unified `Import / Export JSON & BibTeX` in Editor `⋯` & `ProfileEditor` modal, and removed dead `onChangeLocale` from `ProfileEditorProps`.
  2. **Closed Share/Visibility Parity & Fixed Firestore Rules Sync Bug (`G9`/Journey 4):** Explicitly preserved `blindReview`, `maskOrganizations`, `circleIds`, `customExpiry`, `templateId`, and optional `branches` in `QuickShareModalContent`; specified `App.tsx` `handleCreateShareLink` MUST sync `branches.find(b => b.branchId === link.branchId)` (target branch, not blindly `activeBranch`); preserved conditional inline `circleIds` multi-select across all `/shares/visibility` rows.
  3. **Fixed Settings/Hub Cross-Worker Contracts (`G9`/Journey 5):** Added `myPublicCard?: PublicProfileCard` to `SettingsPageProps` & `AtprotoBridgePanelProps` (and `activeBranchLabel?: string` to `SocialAtprotoPanelProps`); added `allowedModes` + `onForkTailoredProfile` to `AiAssistantPanelProps`; decoupled Hub Import Modal via `renderAiImportPane` render slot with explicit branch target (`Update existing` vs `Create new tailored branch` → `/editor/:branchId`); documented shared `src/ai/vault.ts` sync.
  4. **Closed Template Gallery & Code Studio Parity (`G9`/Journeys 2–3):** Explicitly preserved `Edit`/`Delete` on owned custom templates in `/templates`, in-place update vs `forkedFrom` remixing in `/templates/studio`, and Worker C preview compilation via `src/compilers/index` (`compileAnyTemplate` + `renderPdfToCanvases`).
  5. **Hardened A11y, CJK Discoverability & Navigation Polish (`G10`/`G11`/Journeys 1 & 3):** Replaced nested card link/button DOM with strictly sibling interactive controls on `ResumesHubPage` cards; added 1-click Locale badge sibling button in the Editor Branch/Language joined pill opening `Style` at Document Language; added `key={activeBranch.branchId}` on `<ProfileEditor>`, `onOpenCacheSettings` (`Cache Settings →`) in `LivePreviewPane` `⋯`, and explicit `← Back to Document` on `ShareViewerPage` secondary views. Handed off Draft 2 to `@ux-critic` for Round 2 sign-off.
