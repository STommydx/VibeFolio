# VibeFolio UX & Information Architecture Audit

**Audit Scope:** Complete UI/UX and Information Architecture audit of all 11 UI source files (`12,945` total lines of frontend UI code) in `/home/antigravity/STommydx/VibeFolio`:
- App Shell & Design System: `src/App.tsx` (835 LOC), `src/index.css` (38 LOC)
- Studio Workbench: `src/components/studio/ProfileEditor.tsx` (2,962 LOC), `src/components/studio/LivePreviewPane.tsx` (642 LOC), `src/components/studio/VersioningPanel.tsx` (1,054 LOC), `src/components/studio/AiAssistantPanel.tsx` (1,312 LOC)
- Social, Privacy, Templates & API: `src/components/social/TemplateStudioPanel.tsx` (1,546 LOC), `src/components/social/VisibilitySharePanel.tsx` (1,275 LOC), `src/components/social/ShareViewerPage.tsx` (1,132 LOC), `src/components/social/SocialAtprotoPanel.tsx` (1,196 LOC), `src/components/social/ApiTokensPanel.tsx` (953 LOC)

**Core Finding:** VibeFolio already has an impressive feature set—zero capabilities need to be deleted—but its current interface forces **every persona, workflow, and low-level developer diagnostic into a single monolithic URL (`/`) inside a permanent 50/50 split-pane tabbed SPA**. The result is severe visual crowding, 50% viewport waste on non-editing workflows, 3-level nested tab bars, duplicate controls, and premature exposure of cryptographic/protocol internals during routine resume writing.

---

## 1. Executive Diagnosis: Why the Current App Feels Overloaded & SPA-Crammed

### 1.1 Quantitative Structural Inventory

| Metric | Current Count / Measurement | Source Evidence |
| :--- | :--- | :--- |
| **Top-level workspace tabs** | **7 equal-weight tabs** (`Editor`, `Templates`, `Branches & Diff`, `AI Studio (BYOK)`, `Privacy & Share`, `People & Bluesky`, `Developer API`) | `src/App.tsx:69`, `L444–452` |
| **URL-routed screens** | **Only 2** (`/` monolithic SPA + `/s/:shareId` share viewer); 30+ distinct views live in ephemeral `useState` with broken Back/Forward & deep linking | `src/App.tsx:71–74`, `L90`, `L426–442` |
| **Global header chrome items** | **14+ persistent elements** (brand mark, wordmark, workspace mode pill, branch `<select>`, locale badge, 7 nav tabs + 3 count badges, Save CTA, Auth/Avatar + Sign out) | `src/App.tsx:460–580` |
| **Sticky header height at `1280px` / `1440px`** | **~97px across 2 stacked sticky rows** — primary `<nav>` is hidden below `2xl` (`1536px`, `hidden 2xl:flex`), forcing a second horizontal tab bar on every standard laptop screen | `src/App.tsx:498`, `L583–601` |
| **Total tab/mode/segmented switchers on `/`** | **54 competing tab/pill/segmented controls** (7 top-level + 14 second-level mode/group tabs + 18 profile section tabs + 15 third-level filter/category controls + 2 right-pane view toggles) | Across `App.tsx` and 7 studio/social panels |
| **Maximum tab hierarchy depth** | **3 stacked tab levels simultaneously** (e.g., `App` top tab → `ProfileEditor` group tab → section tab; or `App` tab → `VisibilitySharePanel` tab → item-override category tab) | `ProfileEditor.tsx:512–570`, `VisibilitySharePanel.tsx:482–519`, `L728–750` |
| **Maximum nested bordered container depth** | **4 levels** (e.g., `App` section → panel canvas → card → inner comparison box → claim item card) | `AiAssistantPanel.tsx:1178–1279`, `ProfileEditor.tsx:742–833` |
| **Double padding & nested scroll traps** | `App.tsx` applies `p-4 sm:p-6 overflow-y-auto` around panels that each apply their own `h-full flex-col` + `p-4 overflow-y-auto`, wasting **80px of horizontal space** and creating nested scrollbars | `src/App.tsx:648`, `L814`; all 7 left-pane panels |
| **Wasted viewport real estate from permanent 50/50 split pane** | **50% of desktop width permanently lost on 5 of 7 tabs (71% of top-level destinations)**: `640px` wasted at `1280px`, `720px` at `1440px`, `840px` at `1680px` | `src/App.tsx:646–831` |
| **Effective inner workbench width at `1280px`** | **Only `~560px`** (`640px` half-grid − `48px` outer `sm:p-6` − `32px` inner `p-4`) — forcing `md:grid-cols-2` diff/comparison cards into **~245px columns** | `src/App.tsx:648`, `VersioningPanel.tsx:723`, `AiAssistantPanel.tsx:1219` |

### 1.2 Viewport Real Estate Breakdown by Top-Level Tab (`1280px` Desktop)

| Current Top-Level Tab | Needs Live 50/50 PDF Preview? | Right-Pane Behavior Today | Viewport Waste & Usability Impact |
| :--- | :--- | :--- | :--- |
| **1. Editor** (`ProfileEditor`) | **Yes** (core writing loop) | Live compiled PDF | **0% wasted**, though 4 stacked editor header rows + double padding leave little vertical room for form fields |
| **2. Templates** (`TemplateStudioPanel`) | **Gallery: No** / Tokens & Code: Yes | Always 50% PDF | **50% wasted in Gallery** — 20+ visual template cards squeezed into 2 narrow `265px` columns |
| **3. Branches & Diff** (`VersioningPanel`) | **No** (comparative diff task) | Always 50% PDF | **50% wasted** — `md:grid-cols-2` Before/After diffs crushed into `~245px` unreadable JSON columns |
| **4. AI Studio (BYOK)** (`AiAssistantPanel`) | **Contextual only** (after apply) | Always 50% PDF | **50% wasted during setup/review** — `md:grid-cols-2` JD tailoring rewrites crushed into `~240px` columns |
| **5. Privacy & Share** (`VisibilitySharePanel`) | **No — actively misleading!** | Shows **unredacted** owner PDF | **50% wasted + breaks mental model** — redaction rules do NOT visibly redact `LivePreviewPane` |
| **6. People & Bluesky** (`SocialAtprotoPanel`) | **No** (social & integration task) | Shows user's own PDF | **50% wasted** — clicking `Inspect Permitted Profile` even opens a `max-w-2xl` overlay drawer on top of the PDF anyway (`L1049`) |
| **7. Developer API** (`ApiTokensPanel`) | **No** (developer settings task) | Shows user's own PDF | **50% wasted** — `curl` snippets (`L381`) horizontally clip/scroll inside `560px`; scope cards & expiry controls cramp |

### 1.3 Systemic Anti-Patterns Driving Overload

1. **Flat Navigation Without Persona Separation:** Daily writing (`Editor`), infrequent setup (`Developer API`, `ATProto / Bluesky`), and deep admin tasks (`Visibility Matrix`, `Custom Template Code Editor`) all sit at the exact same Tier 1 navigation level.
2. **Duplicate Controls Across Panes:**
   - **Template picker** exists in both `LivePreviewPane.tsx:295–324` AND `TemplateStudioPanel.tsx:772–893`.
   - **Branch switcher** exists in `App.tsx:479–490` (header), `VersioningPanel.tsx:423–519` (branch cards), AND `App.tsx:657–666` (`Try CJK Branch` banner button).
   - **Locale indicator/control** appears in `App.tsx:487` (branch option text), `App.tsx:491–493` (header pill), AND `ProfileEditor.tsx:479–508` (full bar).
   - **Save / Commit Snapshot** exists in both `App.tsx:531–542` AND `VersioningPanel.tsx:523–541`.
   - **OpenAPI Docs / Spec links** appear **3 separate times** in `ApiTokensPanel.tsx` (`L407–427`, `L508–528`, `L868–888`).
3. **Design-Token Split Between `studio/` and `social/`:**
   - `studio/*` components use cool **`bg-slate-900` + `indigo-600/700`** (`ProfileEditor.tsx:552`, `LivePreviewPane.tsx:368`, `VersioningPanel.tsx:317`, `AiAssistantPanel.tsx:819`), while `App.tsx` and `social/*` components use warm **`bg-stone-900`** with minimal indigo (`TemplateStudioPanel.tsx:855`, `VisibilitySharePanel.tsx:1130`, `ApiTokensPanel.tsx:735`).
   - Multiple solid dark primary CTAs (`bg-stone-900`/`bg-slate-900`) compete simultaneously in every viewport (up to **20+ dark buttons** on `Templates` Gallery alone).
4. **Protocol & Infrastructure Jargon in Primary Copy:** Users encounter `PBKDF2 120,000 iterations + AES-GCM 256-bit`, `dpop_bound_access_tokens`, `com.atproto.repo.putRecord`, `app.bsky.graph.getFollows`, `SHA-256 Hashed`, `Server-Enforced Privacy`, `Local Compiler Cache`, `svg-fallback`, and raw schema keys (`basics.location.address`, `work[].compensation`, `src:work-1`) in top-level headings and cards.

---

## 2. Component-by-Component Audit Summary Table (All 11 UI Files)

| # | File | LOC | Overload Severity | Primary Layout Mismatch | Top Premature Exposure | Target Screen & Disclosure Tier |
| :-: | :--- | --: | :---: | :--- | :--- | :--- |
| 1 | `src/App.tsx` | 835 | **Critical** | Permanent 50/50 split on all 7 tabs; double-row header below `1536px`; double padding + nested scrollbars | All 7 power/admin domains flattened into top nav; unauth banner leaks implementation details | Multi-screen URL router: `/` (Tier 1 Hub), `/editor/:branchId` (Tier 1 Split Studio), `/templates`, `/shares`, `/community`, `/settings/*`, `/s/:shareId` |
| 2 | `src/index.css` | 38 | **Medium** | No shared semantic color/surface/focus tokens causing `slate` vs `stone` visual drift | N/A (underspecified design system foundation) | Global Swiss Editorial Studio tokens (`@theme` / `:root`), `:focus-visible`, reduced-motion |
| 3 | `src/components/studio/ProfileEditor.tsx` | 2,962 | **Critical** | 4 stacked header/tab rows consume ~230px; all entry cards permanently expanded with no accordion | All 18 sections + 7 Academic tabs + Compensation Notes + Thesis/Advisor + Raw BibTeX + JSON Resume buttons | `/editor/:branchId` (Tier 1 clean outline for Core + populated sections; Tier 2 `+ Add Section`, collapsible cards, `More details`, Import/Export menu) |
| 4 | `src/components/studio/LivePreviewPane.tsx` | 642 | **High** | Permanently mounted on non-editor screens; 2-row toolbar wraps at `1280px`; fixed `580px` canvas width | Engine telemetry (`Typst WASM`/`Fast Preview`, `ms`, `Cache Hit`), `Local Compiler Cache` bytes popover, duplicate template `<select>` | `/editor/:branchId` ONLY (Tier 1 single calm toolbar; Tier 2 Source view in `⋯` menu; Tier 3 Cache diagnostics in `/settings`) |
| 5 | `src/components/studio/VersioningPanel.tsx` | 1,054 | **High** | `md:grid-cols-2` Before/After diffs crushed into `~245px` columns inside `560px` half-pane | Raw `shortSha`, `HEAD`, `id:`, expanded-by-default JSON diff dumps, `Set Base`/`Set Target` on every row | Branch management → `/` Resumes Hub (Tier 1); History, Visual Diff & Selective Pull → `/editor/:branchId` **History Drawer** (Tier 2) |
| 6 | `src/components/studio/AiAssistantPanel.tsx` | 1,312 | **Critical** | `md:grid-cols-2` JD tailoring rewrites crushed into `~240px` columns with 4 nested borders | **BYOK Key Vault expanded by default** (~380px) with AES-GCM/PBKDF2 crypto form before any AI workflow; raw JSON patches in chat | BYOK Key Vault → `/settings/ai` (Tier 3); JD Tailoring & Guided Coach → `/editor/:branchId` **AI Drawer** (Tier 2); Resume Import → `/` Hub Import modal (Tier 2) |
| 7 | `src/components/social/TemplateStudioPanel.tsx` | 1,546 | **Critical** | 20+ visual template cards cramped into 2 `265px` columns; 4 filter controls + 20 dark `Apply` buttons | Raw Typst/LaTeX Code Editor + Sanitizer + Binding Reference at same tier as browsing; all 18 sections dumped in order list | Gallery → `/templates` (Tier 1/2 full-width); Design Tokens → `/editor/:branchId` **Style Popover/Drawer** (Tier 2); Code Editor → `/templates/studio` (Tier 3) |
| 8 | `src/components/social/VisibilitySharePanel.tsx` | 1,275 | **Critical** | Crushed into `560px` next to an **unredacted** live PDF that ignores visibility rules | Opens by default to 32+ row Visibility Matrix (9 sensitive fields + 18 sections + item overrides) with raw schema hints; UID/DID textareas upfront in Circles | Quick Share → `/editor/:branchId` **Share Modal** (Tier 2); Full management → `/shares` (Tier 1/3 full-width: Active Links default, collapsible Matrix, Circles) |
| 9 | `src/components/social/ShareViewerPage.tsx` | 1,132 | **Low–Medium** | Non-collapsible 4-col comments rail; `outline` view omits 14 of 18 sections | Busy full-width redaction telemetry banner with raw field paths; `Source` code tab & engine `ms` shown to external recruiters | `/s/:shareId` (Tier 1 distraction-free reader + collapsible Tier 2 Comments rail; redaction details in subtle popover; Source in `⋯` menu) |
| 10 | `src/components/social/SocialAtprotoPanel.tsx` | 1,196 | **High** | Crushed into `560px` next to user's own PDF; Profile Inspector drawer covers the PDF anyway | Raw `/client-metadata.json` (`dpop_bound_access_tokens`), XRPC method names, manual PDS JWT & live 48-line Lexicon JSON payload | People & Following → `/community` (Tier 3 full-width); Bluesky Handle/Mutuals & Advanced PDS tools → `/settings/integrations` (Tier 3) |
| 11 | `src/components/social/ApiTokensPanel.tsx` | 953 | **High** | Promoted to top-level nav; `curl` blocks clip inside `560px`; scope cards & 4-col expiry cramp | Permanently expanded Mint form + 4 full `curl` snippets + 3x duplicated OpenAPI doc links | `/settings/api` (Tier 3 full-width left-rail settings; Active Tokens first, `+ Generate Token` modal, collapsible Quickstart) |

---

## 3. Component-by-Component Deep-Dive Audit

### 3.1 `src/App.tsx` (835 lines) — Severity: `Critical`

- **Exact Structural Evidence:**
  - `L69`, `L90`, `L444–452`: Defines a flat 7-tab `WorkspaceTab` union stored only in React state (`activeTab`), with no URL synchronization for any workspace screen other than `/s/:shareId` (`L71–74`, `L426–442`).
  - `L459–602`: Top `<header>` packs brand mark + `VibeFolio` + mode badge (`L463–475`), branch `<select>` + locale badge (`L477–494`), 7 inline tab buttons (`L498–527`, only visible at `2xl:` `>=1536px`), Save button (`L531–542`), and Auth controls (`L544–578`). Below `1536px`, a second sticky bar (`2xl:hidden`, `L583–601`) doubles header chrome to ~97px.
  - `L646–831`: `<main className="... grid grid-cols-1 lg:grid-cols-12 ...">` permanently assigns `lg:col-span-6` to the active tab and `lg:col-span-6` to `<LivePreviewPane />`, regardless of whether the user is editing a resume or minting API tokens.
  - `L648` & `L814`: Both panes apply outer padding (`p-4 sm:p-6` and `p-4 sm:p-5`) AND `overflow-y-auto`, while every child panel ALSO renders an internal `h-full flex-col` + `p-4 overflow-y-auto` container—creating double padding and nested scroll areas.
  - `L649–668`: Unauthenticated Playground banner embeds a third branch switcher (`Try CJK Branch` / `Switch to EN Master`) and mentions implementation specifics (`all 20 Typst & LaTeX layouts`).
  - `L825–829`: `Workspace synced to {user.email}` floats at the bottom of the right `<aside>` with no visual anchoring.
- **Visual Hierarchy & Control Noise:** Competing dark `bg-stone-900` pills/buttons (`activeTab` + `Sign in with Google`) sit next to bright `bg-indigo-600` (`Save Snapshot`). Branch switching is duplicated across header (`L479`), playground banner (`L657`), and `VersioningPanel`. No keyboard shortcuts (`Cmd/Ctrl+S`, `Esc`).
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - Replace monolithic `WorkspaceTab` SPA state with clean History-API URL routes and distinct layout topologies:
    - `/` (**Resumes Hub**, Tier 1, full-width): Calm card gallery of `main` + tailored branches, with `+ New / Fork`, `Import (PDF / JSON Resume)`, and CJK Playground toggle.
    - `/editor/:branchId` (**Focused Document Studio**, Tier 1, **the ONLY 50/50 split-pane screen**): Minimal single-row top bar (`← Resumes`, Branch switcher pill, Save status/button, `Share`, `Export PDF`, plus Tier 2 drawer triggers for `Style`, `History`, `AI`).
    - `/templates` (**Template Gallery**, Tier 1/2, full-width) and `/templates/studio` (**Template Code Studio**, Tier 3, split code+preview).
    - `/shares` (**Sharing & Privacy Center**, Tier 1/3, full-width).
    - `/community` (**People & Network**, Tier 3, full-width).
    - `/settings` (`/settings/ai`, `/settings/integrations`, `/settings/api`, Tier 3, left-rail settings column).
    - `/s/:shareId` (**Protected Share Review**, Tier 1 reader).
  - Top global nav stays `<= 4–5` calm items (`Resumes`, `Templates`, `Shares`, `Community`, `Settings` / user menu), fitting cleanly in one `56px` row at `1024px`, `1280px`, and `1440px`. Remove outer double-padding wrappers so panels own their own layout cleanly.

---

### 3.2 `src/index.css` (38 lines) — Severity: `Medium`

- **Exact Structural Evidence:**
  - `L1–22`: Only defines `--font-sans`, `--font-serif`, `--font-mono`, `.font-editorial`, and `.font-code`.
  - `L24–37`: WebKit-only scrollbar styles; no Firefox `scrollbar-width` fallback.
- **Visual Hierarchy & System Impact:** Because there are zero semantic design tokens for canvas (`#FAFAF9`), elevated surface (`#FFFFFF`), ink (`#1C1917`), hairline borders, single interactive accent (`#3730A3` / `#1E3A5F`), or `:focus-visible` outlines, developers improvised colors per folder—creating the jarring `bg-slate-900` (`studio/`) vs `bg-stone-900` (`social/`) mismatch and inconsistent focus rings (`focus:ring-indigo-500/15` in `ProfileEditor.tsx:103` vs `focus:border-stone-400` with no ring in `TemplateStudioPanel.tsx:681` and `ApiTokensPanel.tsx:636`). No `@media (prefers-reduced-motion: reduce)` safeguard exists.
- **Concrete Fix Recommendation:**
  - Define Swiss Editorial Studio design tokens in `src/index.css` (`:root` / Tailwind `@theme` variables for canvas, paper, border, ink, accent, and semantic status tones), unified keyboard `:focus-visible` rings, `scrollbar-width: thin`, and `prefers-reduced-motion` resets so every screen feels like one cohesive studio.

---

### 3.3 `src/components/studio/ProfileEditor.tsx` (2,962 lines) — Severity: `Critical`

- **Exact Structural Evidence:**
  - `L79–98`: Declares all **18 sections** split across 3 groups (`core`: 5, `academic`: 7, `more`: 6).
  - `L445–571`: Stacks **4 full-width control rows** (~210–250px vertical chrome) above the first input field:
    1. Title + `Import JSON Resume` + `Export JSON` buttons (`L446–476`)
    2. `Document Locale` dropdown + `Auto CJK Typography Active` / `Latin Typography` badge (`L479–508`)
    3. 3-group segmented switcher (`Core Resume (5)` | `Academic CV (7)` | `Additional (6)`) + internal `Heading: ...` monospace readout (`L511–537`)
    4. Section tab chips with item counts (`L540–570`)
  - `L231–280`: `ItemCardHeader` provides up/down/delete controls but **no collapse/expand toggle**—meaning every entry in Work, Education, Projects, Publications, Grants, etc., renders fully expanded at all times.
  - **Premature Advanced Field Exposure:**
    - `Basics` (`L576–835`): Shows 14+ inputs upfront across 3 cards, including `Native / CJK Name` (`L594`), `Pronouns` (`L649`), `Photo URL` (`L659`), full `Street Address` + `Postal Code` + `Country Code` (`L690–737`), and expanded 3-column social link rows (`L769–831`).
    - `Work` (`L838–981`): Exposes `Company URL` (`L912`) and `Compensation Notes (Optional)` (`L944–960` with amber lock pill) directly inside every role card alongside role summary and multi-row bullet textareas (`L194–204`).
    - `Education` (`L984–1151`): Exposes `Thesis / Dissertation Title` (`L1112`), `Advisor` (`L1123`), `Honors & Fellowships` (`L1134`), and `Relevant Courses` (`L1141`) expanded on every degree card.
    - `Publications` (`L1359–1543`): Exposes `DOI`, `URL`, `equalContribution`, `Summary / Award Note`, AND a 3-row `Raw BibTeX (Optional)` code textarea (`L1525–1538`) inside every paper card.
  - `L2725–2956`: Modals for JSON Resume Import and BibTeX Import/Export are cleanly modalized, which is good, though JSON Import/Export buttons clutter the editor header permanently.
- **Visual Hierarchy & Control Noise:** Uses `bg-slate-900` (`L552`, `L758`, `L856`, etc.) clashing with `App.tsx`'s `bg-stone-900`; 3 levels of tabs (`App` → Group → Section) create constant navigation disorientation; `Heading: ...` (`L535`) is debug noise.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 1 (`/editor/:branchId` left pane):** Replace the 4-row stacked header + 3-group tabs with a calm **Section Outline** (compact vertical rail or single horizontal pill strip) displaying **only the 5 Core sections + any populated optional sections**.
  - **Tier 2 (`+ Add Section` popover):** Houses all 7 Academic CV (`Publications`, `Grants`, `Teaching`, `Talks`, `Patents`, `Service`, `Advising`) and 6 Additional (`Awards`, `Certificates`, `Volunteer`, `Languages`, `Interests`, `References`) sections so users opt in only to what they need.
  - **Collapsible Entry Cards + Progressive Field Disclosure:** Render list entries as clean collapsed summary rows (title, org/venue, dates, reorder/delete) with 1 active expanded card at a time; inside each expanded card, show only the 4–6 primary fields by default and place secondary/private/academic fields (`Native/CJK Name`, `Photo URL`, `Street Address`, `Compensation Notes`, `Company URL`, `Thesis`, `Advisor`, `Courses`, `DOI`, `Raw BibTeX`) inside an inline `Additional details ▸` disclosure toggle.
  - Move `Document Locale` into the **Style / Document Settings popover (Tier 2)** and consolidate `Import / Export JSON Resume` into the Editor `⋯` menu & Resumes Hub Import modal (keeping `BibTeX Import / Export` contextual inside the `Publications` section header).

---

### 3.4 `src/components/studio/LivePreviewPane.tsx` (642 lines) — Severity: `High`

- **Exact Structural Evidence:**
  - `L290–531`: Two stacked toolbar rows cram **11+ controls and telemetry widgets** into a half-screen pane:
    - Row 1 (`L292–378`): Template `<select>` (`L295–324`, duplicating `TemplateStudioPanel`), `Preview | Source .typ/.tex` toggle (`L326–349`), `.typ/.tex` download (`L354–363`), and `Download PDF` (`L364–376`, `bg-slate-900`). Wraps onto multiple lines at `1280px`.
    - Row 2 (`L381–518`): Engine status pill (`Typst WASM` / `LaTeX pdfTeX` / `XeTeX CJK` / `Fast Preview`, `L388–395`), build time in `ms` (`L397–401`), `Cache Hit` amber pill (`L403–407`), warnings button (`L409–419`), zoom `- / 100% / +` (`L424–449`), page count (`L452–456`), Recompile button (`L458–465`), and `Local Compiler Cache` byte-size popover (`L468–516` showing backend type, entry count, bytes, and `Clear Local Cache`).
  - `L88` & `L616`: Hardcodes `580 * zoom` display width rather than responsive fit-to-pane width.
- **Layout Mismatch:** Permanently rendered on all 7 tabs via `App.tsx:814–830`, wasting 50% of screen area on 5 tabs and showing unredacted data on `Privacy & Share`.
- **Premature Advanced Feature Exposure:** Compiler sub-engine badges (`Fast Preview` / `Typst WASM`), millisecond timings, `Cache Hit`, `.typ`/`.tex` raw source download, and the `Local Compiler Cache` byte inspector are developer diagnostics—not everyday writing controls.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - Mount `LivePreviewPane` **only** in `/editor/:branchId` (Tier 1) and `/templates/studio` (Tier 3).
  - Simplify the preview chrome to **one calm single-row bar**: active template pill (click to open `/templates` or quick template switcher), page counter (`Page 1 of 2`), Zoom `- / Fit / +`, and a subtle status indicator (only surfacing a clean banner if compilation fails or has warnings).
  - Move `Download PDF` to the single Editor top bar primary export action (Tier 1); move `Inspect / Download .typ/.tex Source` and `Recompile` into an overflow `⋯` menu (Tier 2); move `Local Compiler Cache` stats and `Clear Local Cache` into `/settings` (Tier 3).

---

### 3.5 `src/components/studio/VersioningPanel.tsx` (1,054 lines) — Severity: `High`

- **Exact Structural Evidence:**
  - `L299–577`: Panel header stacks **5 distinct control blocks** before the main diff/history area: Title + `Fork Branch` CTA (`L300–321`), inline expandable Fork form (`L324–416`), 2-column Branches grid (`L419–520`, duplicating header `<select>`), `Commit Snapshot` form (`L523–541`, duplicating header `Save Snapshot`), and 2 sub-tabs (`History & Visual Diff` | `Selective Pull from main`, `L544–576`).
  - `L619–649`: `Compare Any 2 Commits` uses `sm:grid-cols-11` for two long SHA+branch+message `<select>` dropdowns inside a `560px` column, severely truncating commit messages.
  - `L674`: `const expanded = expandedDiffKeys[key] ?? true;` opens **every single diff entry expanded by default**.
  - `L723–744` & `L1001–1020`: Side-by-side `Before` / `After` diffs use `grid-cols-1 md:grid-cols-2`, which triggers on `>=768px` viewports even inside the `560px` half-pane—squeezing each `<pre>` JSON block (`formatDiffValue` at `L72–86`) into **~245px width**.
  - `L778–843`: Every commit timeline row appends two monospace buttons (`Set Base` / `Set Target`), plus `shortSha`, `HEAD`, `templateId`, and `locale`.
  - `L929–984`: Selective Pull displays developer-facing `id: {cand.itemId}` and internal enum tooltips (`new_in_main`, `updated_in_main`).
- **Layout Mismatch & Control Noise:** Competes with header branch selector and header Save button; forces diff inspection into half a screen next to a live PDF that cannot show diffs.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 1 (Resumes Hub `/`):** Manage, fork, switch, and delete branches as clean full-width resume cards (human-friendly titles, target role descriptions, last-updated dates—branch slug optional/auto-derived).
  - **Tier 2 (`/editor/:branchId` → `History & Sync` Drawer):** Houses commit timeline, named snapshot save, `Visual Diff` (collapsed by default with clean field-level human-readable summaries instead of raw JSON dumps, plus optional wide modal for 2-commit comparison), and `Pull from Master` (human-friendly labels: `New in Master`, `Updated in Master`, `Conflict — Edited in Both`, hiding raw `itemId`s).

---

### 3.6 `src/components/studio/AiAssistantPanel.tsx` (1,312 lines) — Severity: `Critical`

- **Exact Structural Evidence:**
  - `L120`, `L498–721`: `const [vaultExpanded, setVaultExpanded] = useState(true);` forces the **entire BYOK Key Vault form open on first visit** (~340–420px tall), exposing Provider dropdown, raw Model text input, API Key field, Custom Base URL, Session vs. `Save Encrypted to Browser (AES-GCM)` radios, and `Encryption Passphrase (PBKDF2 120,000 iterations + AES-GCM 256-bit)` (`L696`) before the user sees any AI functionality.
  - `L492–495`: Prominent green badge (`Keys stay in your browser — never sent to our server`) adds header clutter.
  - `L723–761`: Packs 3 distinct workflows (`Resume Import / Parser`, `Guided Builder`, `JD Tailoring (Grounded)`) into a second tab tier below the 400px vault.
  - `L949–974`: Guided Builder renders raw `JSON.stringify(turn.patch, null, 2)` directly in chat bubbles (`L970–972`).
  - `L1153–1170` & `L1219–1278`: JD Tailoring renders `md:grid-cols-2` side-by-side Original vs. Proposed comparisons inside the `560px` half-pane—crushing each column to **`~240px`** and nesting **4 bordered boxes** (`Work Rewrite Card` → `Proposed Box` → `Claim <li>` → `src:work-1` + `Grounded`/`Unsupported Claim` chips at `L1241–1274`).
- **Layout Mismatch & Cognitive Overload:** Combines one-time onboarding import, interactive coaching, JD tailoring diff review, and cryptographic key management into one cramped half-screen tab.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 3 (`/settings/ai` — AI Provider & Key Vault):** Relocate the entire BYOK provider config, model selector, session vs. AES-GCM encrypted vault, lock/unlock, and delete vault controls into Settings.
  - **Tier 2 (`/editor/:branchId` → `AI Assistant` Drawer):** Opens cleanly to `Tailor to Job Description` and `Guided Coach` with a compact single-line provider status pill (`OpenAI · gpt-4o-mini` or `Configure AI Key →` linking/opening a lightweight setup modal). Render tailoring diffs in a clean vertical before/after stack (or expandable wide review modal) and summarize Guided Builder patches in plain English with an optional `View JSON` toggle. Preserve every provenance badge and missing-qualifications honesty check!
  - **Tier 2 (`/` Resumes Hub → `Import Resume` Modal):** Place `Upload PDF / Text (AI Parse)` alongside `Import JSON Resume` where users naturally start a resume.

---

### 3.7 `src/components/social/TemplateStudioPanel.tsx` (1,546 lines) — Severity: `Critical`

- **Exact Structural Evidence:**
  - `L54`, `L625–662`: Combines 3 completely different workflows (`Gallery`, `Design Tokens`, `Code Editor`) in one panel inside the `560px` half-pane.
  - `L672–752`: Gallery filter bar crowds **5 controls** into 2 rows: search input, `All Engines | Typst | LaTeX` segmented toggle, `New Template` dark CTA, 4 source pills (`All`, `Predefined`, `My Custom`, `Community`), and `All Archetypes (10)` `<select>`.
  - `L772–893`: Template cards (`sm:grid-cols-2`) are squeezed to `~265px` width while displaying up to **6 badges** (`engine`, `Active`, `CJK Ready`, `Community`/`My Public`, 2 tags at `L801–845`) and **2–4 buttons** (`Apply Template` rendered in heavy solid `bg-stone-900` on **every non-active card**—creating up to 20 competing black CTAs at once!).
  - `L899–1229`: `Design Tokens` renders 4 stacked cards ending with an **18-row `Section Order` list** (`L1193–1226`) showing raw internal keys (`basics`, `work`, `advising` at `L1202`) even for empty sections.
  - `L1232–1539`: `Code Editor` dumps raw Typst/LaTeX source code, client+server sanitizer findings, Mustache/Typst binding docs (`L1365–1395`), and `Publish to Community Gallery` at the exact same top-level tab tier as picking a template.
- **Duplicate Control:** Directly duplicates `LivePreviewPane.tsx:295–324` (`Select template` dropdown).
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 1/2 (`/templates` — Full-Width Template Gallery):** Full-width 3–4 column visual catalog with uncluttered cards (clean thumbnail, title, archetype, single engine tag, quiet `Apply` button—only the active template gets a subtle accent ring), streamlined filter bar (Search + Engine + Archetype), and a single secondary `Custom Code Studio →` button.
  - **Tier 2 (`/editor/:branchId` → `Style` Popover / Drawer):** Move `Design Tokens` (Fonts, Font Size, Line Height, Section Spacing, Accent/Ink swatches, US Letter/A4, Margins, Icons toggle, and Populated Section Order) directly into the Editor so users see typography/color changes update the live PDF immediately without switching routes!
  - **Tier 3 (`/templates/studio` — Custom Template Code Studio):** Dedicated split-pane power-user route for authoring/forking raw `.typ`/`.tex` templates with live sanitizer, binding reference, and live preview.

---

### 3.8 `src/components/social/VisibilitySharePanel.tsx` (1,275 lines) — Severity: `Critical`

- **Exact Structural Evidence:**
  - `L190`: `useState<PanelTab>('visibility')` defaults to the intimidating 32+ row **Visibility Matrix** instead of **Share Links**.
  - `L472–478`: Header includes a decorative `Server-Enforced Privacy` pill and server-implementation copy (`stripped server-side before delivery`).
  - `L560–815`: Visibility Matrix dumps **4 stacked configuration blocks** continuously:
    1. Default Branch Audience (`L563–586`)
    2. **9 Sensitive-Field Redaction rows** (`L589–646`) displaying raw schema paths (`basics.location.address`, `work[].compensation`, `education[].score`)
    3. **18 Section-Level Visibility rows** (`L649–715`) for ALL 18 sections regardless of whether they have content
    4. **Item-Level Overrides** (`L718–813`) with a 3rd-level 4-tab bar (`Work`, `Education`, `Publications`, `Projects`)
    - Across all 3 blocks (`L611–631`, `L676–700`, `L771–798`), every single row renders a **colored uppercase status badge immediately adjacent to a `<select>` showing the exact same value** (doubling visual noise per row!).
  - `L818–963`: `Circles` tab keeps a 3-column form with `Member Emails`, `Member User IDs` (raw Firebase UIDs), and `ATProto DIDs` permanently expanded above the circles list.
  - `L966–1268`: `Share Links` tab buries the active links list beneath a permanently expanded 8-control creation form (Label, Template, Audience, 4 Expiry buttons, Custom Datetime, Circles picker, 2 dark-invert Blind Review toggle cards).
- **Layout Mismatch:** Half the screen (`LivePreviewPane`) displays the **unredacted** resume while editing redaction rules, actively misleading users!
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 2 (`/editor/:branchId` → `Share` Modal):** Fast 1-screen modal to issue a link (Label, Audience, Expiry, Blind Review / Mask Orgs toggles) and immediately copy `/s/:shareId`, with a link to `Manage all shares & visibility →`.
  - **Tier 1/3 (`/shares` — Full-Width Sharing & Privacy Center, NO split PDF pane):**
    - Default tab: **Share Links** (clean active links list/table first, `+ Create Share Link` modal/drawer).
    - Second tab: **Visibility Matrix** grouped into collapsible accordions (`Contact & Sensitive Fields`, `Resume Sections` showing populated sections first + `Show empty sections`, `Individual Entry Overrides`), removing the duplicate status pill next to every `<select>` (style the `<select>` itself cleanly!).
    - Third tab: **Sharing Circles** (saved circles list first, `+ New Circle` modal with Emails primary and `User IDs / ATProto DIDs` under `Advanced identifiers`).

---

### 3.9 `src/components/social/ShareViewerPage.tsx` (1,132 lines) — Severity: `Low–Medium`

- **Exact Structural Evidence:**
  - **What already works well:** Dedicated URL route (`/s/:shareId`), clean mandatory Google Sign-In gate (`L423–507`), thoughtful error states (`expired`, `revoked`, `denied`, `not-found` at `L107–146`), and clean 8/4 desktop split (`L707–917`).
  - `L617–647`: Top bar exposes `Preview | Structured | Source` tabs directly to external hiring managers/reviewers; `Source` (`L904–913`) dumps raw compiled `.typ`/`.tex` code, and `L720–723` prints `Rendered via svg-fallback in 18ms`.
  - `L663–704`: Full-width redaction banner stacks 6+ badges and raw field paths (`redactionSummary.redactedFields.join(', ')` at `L693`) directly above the resume document.
  - `L649–658`: `PDF` download button disappears entirely if `compileResult?.pdfBytes` is absent (missing the print-to-PDF fallback present in `LivePreviewPane.tsx:241–254`).
  - `L798–902`: `Structured` outline view only renders 4 sections (`work`, `education`, `publications`, `projects`), silently dropping `skills`, `grants`, `awards`, `talks`, etc.
  - `L917–1125`: Comments rail is permanently open (33% width) with no collapse toggle, and the composer always reserves space for 2 anchor `<select>` dropdowns.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - Keep `/s/:shareId` as a dedicated distraction-free **Protected Share Review** screen (Tier 1 document canvas + collapsible Tier 2 `Comments (N)` right rail).
  - Replace the noisy redaction banner with a single calm pill (`Blind Review` when active + subtle `Privacy applied` popover showing hidden section/entry counts on click).
  - Remove `Rendered via ... in Xms` telemetry; tuck `Structured View` (expanded to render all visible sections) and `View Source` inside a subtle `⋯` view menu; add print-to-PDF fallback so `Download PDF` is always available.

---

### 3.10 `src/components/social/SocialAtprotoPanel.tsx` (1,196 lines) — Severity: `High`

- **Exact Structural Evidence:**
  - `L454–487`: Welds two unrelated domains (`People & Follows` social directory vs. `ATProto / Bluesky` protocol tooling) into one top-level tab (`People & Bluesky` in `App.tsx:450`), squeezed into `560px` next to the user's own `LivePreviewPane`.
  - `L580–680`: People directory cards pack up to 5 badges (`@handle`, `You`, `Mutual`, `Follows You`, `@atprotoHandle`, truncated `did:plc:...`) + verbose `Inspect Permitted Profile` CTA (`L651`) + `Follow/Unfollow`.
  - `L1042–1190`: Clicking `Inspect Permitted Profile` opens a `fixed inset-0 max-w-2xl` right drawer directly over `LivePreviewPane`, underscoring how useless the underlying split pane is here.
  - `L688–1038` (`ATProto / Bluesky` tab — extreme premature developer exposure):
    - `L691–762`: Live `/client-metadata.json` diagnostics card displaying `dpop_bound_access_tokens: true`, raw `client_id`, and raw JSON toggle.
    - `L765–820`: Mixes `Public Directory Headline` (general profile setting) with `Bluesky Handle` and raw `ATProto DID`.
    - `L823–898`: Copy exposes raw XRPC endpoint names (`app.bsky.graph.getFollows`, `getFollowers`, `Direct XRPC`, `no background stream`).
    - `L901–1036`: Exposes a full manual PDS publisher requiring users to paste an `Ephemeral PDS Access JWT` (`L996`), configure `PDS Endpoint URL`, `Repository DID`, `Record Key (rkey)`, switch raw Lexicon NSIDs (`app.vibefolio.profile` | `app.vibefolio.template`), and stare at a **permanently expanded JSON payload preview (`L1009–1016`)**.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 3 Dedicated Route (`/community` — People & Network):** Full-width directory (2–3 column responsive grid), clean `All / Mutuals / Following / Followers` tabs, streamlined member cards (`View Profile` + `Follow`), and the slide-over permitted profile inspector. Move `Public Directory Headline` to Account/Profile settings.
  - **Tier 3 Settings Route (`/settings/integrations` — Bluesky & AT Protocol):** Present user-friendly Bluesky handle linking and 1-click `Sync Bluesky Mutuals Circle` cleanly at top (plain language, no XRPC names), and fold `/client-metadata.json` diagnostics + manual PDS `putRecord` / JWT publishing (with collapsible payload preview) inside an `Advanced Protocol Publishing ▸` disclosure panel.

---

### 3.11 `src/components/social/ApiTokensPanel.tsx` (953 lines) — Severity: `High`

- **Exact Structural Evidence:**
  - `App.tsx:451`: Elevated to a permanent Tier 1 top-level tab (`Developer API`) despite being a rare power-user/CI settings workflow.
  - `L389–429`: Header mixes title, decorative `SHA-256 Hashed` badge (`L396–399`), and two external links (`OpenAPI 3.1 Docs`, `OpenAPI 3.1 Spec`). Those exact two links are **duplicated twice more** at `L508–528` and `L868–888`.
  - `L612–741`: Full `Mint New Token` form (label, 4-button expiry grid, 5 detailed scope checkbox cards in `sm:grid-cols-2`) is **permanently expanded** above the user's tokens list, pushing existing tokens below the fold.
  - `L853–944`: All **4 full-length `curl` snippets** (including 260-char single-line JSON payloads at `L373`, `L381`) are permanently expanded in dark `<pre>` blocks that horizontally overflow inside the `560px` half-screen column.
- **Concrete Fix Recommendation (Zero Feature Loss):**
  - **Tier 3 Settings Route (`/settings/api` — Developer API & Tokens):** Remove from top-level nav; render in a clean full-width Settings column (`max-w-4xl`, NO live PDF preview).
  - Lead with the **Active & Revoked Tokens** list + a single `+ Generate New Token` button opening a focused modal/drawer (retaining the one-time plaintext reveal banner after minting).
  - Deduplicate OpenAPI Docs/Spec links to a single clean header pair, and move the 4 `curl` examples into a collapsible `API Quickstart & Examples` accordion (or single tabbed snippet switcher).

---

## 4. Top 10 Highest-Impact Simplifications (Ranked by User Delight & Visual Calm)

1. **Break the Monolithic Tabbed SPA into Dedicated URL-Routed Screens (`/` Hub, `/editor/:branchId`, `/templates`, `/shares`, `/community`, `/settings/*`)**
   - *Impact:* Eliminates the 7-tab top bar, fixes the 2-row stacked header below `1536px`, restores browser Back/Forward & deep linking, and gives every workflow its natural full-width topology.
2. **Restrict the 50/50 Live PDF Split-Pane Exclusively to `/editor/:branchId` (and `/templates/studio`)**
   - *Impact:* Immediately reclaims **50% of desktop viewport real estate** (`640px–840px`) across Template Gallery, Sharing & Privacy, People & Network, and Settings—eliminating crushed `245px` diff columns, overflowing `curl` blocks, and the misleading unredacted PDF on Privacy screens.
3. **Move the BYOK AI Key Vault Out of the AI Assistant into `/settings/ai`**
   - *Impact:* Removes ~380px of intimidating cryptographic infrastructure (`PBKDF2 120,000 iterations`, `AES-GCM 256-bit`, API key inputs) from the top of the AI experience, replacing it with a 1-line status chip inside a contextual **AI Assistant Drawer** (`Tier 2`).
4. **Replace the 18-Section / 3-Group Editor Header with a Calm Core Outline + `+ Add Section` Popover & Collapsible Entry Cards**
   - *Impact:* Cuts ~230px of stacked header chrome in `ProfileEditor.tsx`, hides empty Academic CV / Additional tabs until opted in, collapses multi-role forms into scannable summary rows, and tucks rare fields (`Compensation Notes`, `Raw BibTeX`, `Thesis/Advisor`, `Street Address`) behind `More details ▸`.
5. **Turn `/templates` into an Airy Full-Width Visual Gallery, Move Design Tokens to an Editor `Style` Popover, and Relocate Raw Code Editing to `/templates/studio`**
   - *Impact:* Separates casual template selection from visual tweaking and Typst/LaTeX coding; eliminates 20+ competing solid-black `Apply Template` buttons and the duplicate template `<select>` in `LivePreviewPane`.
6. **Flip `/shares` to Lead with Active Share Links + Add a 1-Click `Share` Modal in the Editor**
   - *Impact:* Replaces the 32+ row Visibility Matrix default wall with the user's primary task (creating/copying a protected link); folds Sensitive Fields, Sections, and Item Overrides into clean collapsible accordions and eliminates redundant badge+dropdown pairs on every row.
7. **Distill `LivePreviewPane` to a Single Quiet Toolbar and Move Compiler Diagnostics to `/settings`**
   - *Impact:* Removes `Typst WASM` / `Fast Preview` / `142ms` / `Cache Hit` / `Local Compiler Cache (KB)` telemetry and duplicate template/export controls from the everyday writing canvas, eliminating toolbar wrapping at `1280px`.
8. **Consolidate Branch Management on the Resumes Hub (`/`) and Turn Diff / Selective Pull into a Contextual Editor `History` Drawer**
   - *Impact:* Removes duplicate branch selectors and duplicate `Save Snapshot` / `Commit Snapshot` controls; collapses diffs by default with human-readable field summaries instead of raw expanded JSON dumps.
9. **Separate People Directory (`/community`) from ATProto Protocol Plumbing (`/settings/integrations`) and Move Developer API (`/settings/api`) Out of Top Nav**
   - *Impact:* Keeps top-level navigation focused on career publishing (`<= 4–5` items) while giving Bluesky mutuals, `/client-metadata.json`, manual PDS `putRecord`, and `vf_pat_*` tokens proper breathing room in Settings.
10. **Unify the Swiss Editorial Design System (`src/index.css`) and Eliminate Double Padding / Nested Scrollbars**
    - *Impact:* Resolves the `bg-slate-900` vs `bg-stone-900` visual split, limits each viewport to 1 primary accent CTA, removes nested `p-6` + `p-4` scroll traps, and makes `/s/:shareId` calmer by collapsing redaction telemetry and comments on demand.
