# VibeFolio — UI/UX Architecture & Design Guideline

> **Status:** Authoritative Design Specification for the VibeFolio UI/UX Redesign  
> **Audience:** Frontend Engineers, `ux-auditor`, `ux-critic`, and Product Reviewers  
> **Design Philosophy:** Calm Swiss Editorial Document Studio — *zero feature deletion, ruthless visual restraint, URL-routed multi-screen clarity.*

---

## 1. Executive Summary & Design Thesis

VibeFolio is a deeply capable, versioned resume and academic CV studio (20 Typst & LaTeX templates, Git-like branching/diffing, field-level redaction, blind-review share links, BYOK AI workflows, ATProto/Bluesky bridge, and a Developer API). Previously, all of those capabilities were exposed simultaneously as **7 equal top-level tabs crushed beside a permanent 50/50 PDF preview pane**, causing severe cognitive overload and layout mismatch.

This guideline restructures VibeFolio around three non-negotiable architectural shifts:

1. **Multi-Screen URL Routing over Monolithic Tabs:** Distinct jobs get distinct full-width screens with layout topologies matched to the task. Only the Document Editor (`/editor`, `/editor/:branchId`) uses a 50/50 live PDF split pane.
2. **Strict 3-Tier Progressive Disclosure:** Everyday resume writing stays calm and immediate (Tier 1). Contextual tools open on demand via drawers, popovers, and modals (Tier 2). Power-user configuration, code authoring, and integrations live in dedicated secondary routes and Settings (Tier 3).
3. **Swiss Editorial Studio Craft:** Warm stone canvas (`#FAFAF9`), crisp white paper surfaces, deep ink (`#1C1917`), a single restrained slate-indigo accent (`#3730A3`), `Newsreader` + `Inter` + `JetBrains Mono` typography, and hard quantitative density budgets.

**Non-Negotiable Parity Rule:** Every single feature defined in `docs/SPEC.md` and existing in the codebase MUST remain fully functional and reachable in 1–2 intentional interactions. Nothing is deleted; everything is placed where users expect it.

---

## 2. Core UX Principles & Anti-Overload Budgets

Grounded in **Nielsen Norman Group (NN/g) Progressive Disclosure**, **Hick's Law** (decision time grows logarithmically with simultaneous choices), and calm studio ergonomics (**Linear**, **Notion**, **Figma**, **Read.cv**, and **Overleaf / Typst Web**).

### 2.1 The 3-Tier Progressive Disclosure Model

Every capability in VibeFolio is assigned to exactly one disclosure tier. Features MUST NOT leak upward into a louder tier.

| Tier | User Mental Model | Interaction Surface | Assigned VibeFolio Capabilities |
| :--- | :--- | :--- | :--- |
| **Tier 1: Always Visible** | *"I am writing, reading, or exporting my resume right now."* | Primary screen canvas & minimal top bar | • Resumes Hub branch cards & quick open (`/`)<br>• Editing the 5 Core sections (`Basics`, `Experience`, `Education`, `Projects`, `Skills`)<br>• Switching active branch & locale in Editor<br>• Live PDF preview, zoom, page navigation & `Export PDF`<br>• Single `Save` CTA (with smooth sign-in on first save) |
| **Tier 2: Contextual / On-Demand** | *"I need a specific tool for this document right now."* | Slide-over drawers (`400–480px`), popovers, and focused modals | • `+ Add Section` popover for Academic CV (`Publications`, `Grants`, `Teaching`, `Talks`, `Patents`, `Service`, `Advising`) & Additional (`Awards`, `Certificates`, `Volunteer`, `Languages`, `Interests`, `References`)<br>• Inline item accordion + `More fields` disclosure for optional/private fields (`compensation`, `score`/GPA, `address`, `pronouns`, raw `bibtex`)<br>• **Style Popover/Drawer:** Quick Design Tokens (`fontFamily`, `headingFont`, `accentColor`, `textColor`, `pageSize`, `marginPreset`, `fontSize`, `lineHeight`, `sectionSpacing`, `sectionOrder`, `showIcons`)<br>• **History & Diff Drawer:** Commit snapshots, commit history, visual side-by-side/inline diff, Selective Pull / Cherry-Pick from `main`<br>• **AI Assistant Drawer:** Tailoring to JD (with `sourceItemIds[]` provenance, `"Unsupported Claim — Verify"` badges & mandatory diff approval), AI Resume Parse/Import, Guided Coach<br>• **Quick Share Modal:** Create expiring / audience-scoped / blind-review link + instant copy<br>• **Import / Export Modal:** JSON Resume import/export, BibTeX import/export, VibeFolio JSON, `.typ`/`.tex` source download<br>• **Preview Overflow (`⋯`):** Read-only `.typ`/`.tex` source viewer, local compiler cache stats & clear cache |
| **Tier 3: Dedicated Secondary Screens & Settings** | *"I am configuring templates, privacy matrices, social bridges, keys, or API tokens."* | Full-width dedicated URL routes & left-rail Settings | • **Template Gallery** (`/templates`) — visual browsing across 20 built-in + community templates<br>• **Template Code Studio** (`/templates/studio`) — raw Typst/LaTeX editor, variable bindings, Client + Server TeX Security Sanitizer, publish/delete custom templates<br>• **Sharing & Privacy Center** (`/shares`, `/shares/visibility`, `/shares/circles`) — link management table, collapsed Field-Level Visibility Matrix, Sharing Circles<br>• **People & Network** (`/community`) — public directory, follows/mutuals, redacted profile viewer modal<br>• **BYOK AI Key Vault** (`/settings/ai`) — provider/model/endpoint, session memory vs WebCrypto AES-GCM + PBKDF2 encrypted localStorage vault<br>• **ATProto / Bluesky Bridge** (`/settings/integrations`) — OAuth + DPoP connection, Bluesky Mutuals circle sync, opt-in PDS publishing (`app.vibefolio.profile`, `app.vibefolio.template`), collapsible `client-metadata.json` diagnostics<br>• **Developer API & PATs** (`/settings/api`) — `vf_pat_*` token lifecycle, scopes, expiry, collapsible cURL quickstart |

### 2.2 Quantitative Anti-Overload Density Budgets

Every screen and component MUST obey these hard limits:

| Dimension | Hard Budget | Enforcement Rule |
| :--- | :--- | :--- |
| **Top-level Global Nav Items** | **`<= 5` items** | Exactly 4 workspace links (`Resumes`, `Templates`, `Shares`, `Community`) + 1 utility route (`Settings`). Never render 7 flat tabs. |
| **Header Row Count (`>= 1024px`)** | **`1` single row (`56px`)** | Never wrap navigation into a secondary tab bar on desktop/laptop (`1024px+`). |
| **Primary CTAs per Viewport** | **Exactly `1`** | One solid accent (`#3730A3`) or primary ink (`#1C1917`) button per screen, modal, or drawer. All peer actions use secondary (outlined) or tertiary (ghost) styles. |
| **Split-Pane Restriction** | **Editor ONLY** | Forced 50/50 live PDF split-pane is strictly banned on `/`, `/templates`, `/shares`, `/community`, and `/settings`. |
| **Visible Outline Sections (Default)** | **`5` Core sections** | Only `Basics`, `Experience`, `Education`, `Projects`, `Skills` + any non-empty user sections appear in the Editor outline. Empty Academic/Additional sections are added via `+ Add Section`. |
| **Collapsed Item Card Fields** | **`<= 4` data points** | Each Work/Education/Publication/Project card collapses to a crisp 1–2 line summary (Title, Org/Venue, Date Range, Highlight/Tag count). Only **1 item card expanded at a time** per section (accordion mode). |
| **Expanded Item Primary Fields** | **`<= 6` visible initially** | Secondary, academic-specialized, and sensitive fields (`compensation`, `score`/GPA, `url`, `advisor`, `thesis`, raw `bibtex`, `location.address`, `pronouns`) sit inside a collapsed `More & private fields` disclosure group. |
| **Card Nesting Depth** | **`<= 2` levels** | Level 1: Page Canvas (`#FAFAF9`). Level 2: White Surface Card (`#FFFFFF`, `1px solid #E7E5E4`). Inside a card, use hairline dividers (`divide-y divide-stone-200`) or subtle tinted rows (`bg-stone-50`) — NEVER a bordered card inside a bordered card inside a card. |
| **Duplicate Controls per Screen** | **`0`** | Never show two branch selectors or two template pickers simultaneously in the same viewport. |
| **Toolbar Controls per Bar** | **`<= 6` visible items** | Any additional utility action (source inspector, cache clear, raw JSON export) moves into a `⋯` overflow menu. |

---

## 3. Multi-Screen Information Architecture & Route Map

VibeFolio uses clean **History API URL routing** (`window.history.pushState` / `popstate`, with server-side SPA fallback for all routes). Every screen has a distinct URL, semantic `<title>`, and tailored layout topology.

### 3.1 Route & Layout Topology Overview

| Route | Screen Name | Layout Topology | Global Top Nav Visible? | Live PDF Split Pane? |
| :--- | :--- | :--- | :--- | :--- |
| `/` and `/resumes` | **Resumes Hub** | Centered workspace (`max-w-[1160px]`) | Yes (4 + Settings) | **No** |
| `/editor` & `/editor/:branchId` | **Focused Document Studio** | Viewport-locked 50/50 split (`100vh`) | No — replaced by minimal Studio Top Bar (`← Resumes`) | **Yes (`>= 1024px`)** |
| `/templates` | **Template Gallery** | Full-width visual catalog (`max-w-[1280px]`) | Yes | **No** (modal preview on click) |
| `/templates/studio` & `/templates/studio/:id` | **Template Code Studio** | Focused author workbench (Code + toggleable Preview) | Minimal Studio Bar (`← Templates`) | Optional toggle |
| `/shares` (`/shares/links`, `/shares/visibility`, `/shares/circles`) | **Sharing & Privacy Center** | Centered single-column workspace (`max-w-[1040px]`) | Yes | **No** |
| `/community` | **People & Network** | Centered directory (`max-w-[1160px]`) | Yes | **No** (modal viewer on click) |
| `/settings` (`/settings/ai`, `/settings/integrations`, `/settings/api`) | **Settings & Power Tools** | Left-rail (`220px`) + reading column (`max-w-[720px]`) | Yes | **No** |
| `/s/:shareId` | **Protected Share Review** | Standalone distraction-free reader + collapsible comments rail (`340px`) | No (standalone minimal bar) | Reader + collapsible rail |

---

### 3.2 Global Navigation Shell (Non-Editor Routes)

Used on `/`, `/templates`, `/shares/*`, `/community`, and `/settings/*`:

- **Height:** `56px` (`h-14`), sticky top, `bg-white/95 backdrop-blur border-b border-stone-200`.
- **Left:** `V` editorial monogram (`28x28`, `#1C1917`) + `VibeFolio` (`Newsreader`, `18px`, semibold). Clicking navigates to `/`. No noisy status pill beside the logo.
- **Center-Left (`>= 768px`):** 4 concise links with `aria-current="page"` underline or subtle `#F5F5F4` active pill:
  1. `Resumes` (`/`)
  2. `Templates` (`/templates`)
  3. `Shares` (`/shares`)
  4. `Community` (`/community`)
- **Right:**
  - `Settings` icon+label button (`/settings`)
  - Auth control: If signed out, compact `Sign in` button (secondary outline, never competing with the page's primary CTA). If signed in, clean `28px` avatar menu popover showing user name/email, sync status (`Synced`), `Settings`, and `Sign out`.
- **Mobile (`< 768px`):** Brand left, avatar/sign-in right, and a clean bottom navigation bar or compact drawer with the 5 destinations (`Resumes`, `Templates`, `Shares`, `Community`, `Settings`).

---

### 3.3 Screen-by-Screen Specifications

#### Screen 1: Resumes Hub (`/` and `/resumes`)
- **Purpose:** Calm landing workspace to see your master profile and tailored resume variants at a glance, start a new tailored branch, or import an existing resume — with **zero editor forms, zero design sliders, and zero split-pane preview**.
- **Pre-Sign-In Playground Experience (`SPEC.md §7`):**
  - Unauthenticated visitors immediately see the pre-loaded realistic sample branches (`main` — English Master Resume & Academic CV; `apac-bilingual-zh` — Bilingual CJK Academic CV) as ready-to-open document cards.
  - A single restrained, dismissible editorial callout strip at the top explains: *"Explore with a sample multilingual profile — edit live, switch across 20 Typst & LaTeX layouts, and sign in when ready to save or share."* with a quiet text link `Try Bilingual CJK Sample →` (navigates directly to `/editor/apac-bilingual-zh`).
- **Page Header:**
  - Left: `Resumes` (`Newsreader` 28px) + subtle subtitle (`1 master profile · N tailored variants`).
  - Right: Secondary button `Import` (opens Import Modal: JSON Resume, BibTeX, or AI PDF/Text Parse) + **Single Primary CTA** `+ New Branch` (opens concise Fork/Create Branch modal).
- **Content Grid:**
  - Clean 3-column card grid at `>= 1280px` (2-col at `768–1279px`, 1-col mobile), `gap-5`.
  - **Document Card Anatomy (max 2 levels deep):**
    - Subtle typographic header thumbnail preview strip (showing archetype layout miniature + template badge, e.g., `Swiss Editorial Grid · Typst`).
    - Card title (`Newsreader` 18px, e.g., `Master Career Profile`) + monospace branch slug (`main`) + locale tag (`EN`, `中文`, `JA`, `KO`).
    - Single metadata line: `Updated 2h ago · 3 active shares` (or `Master profile` badge for `main`).
    - Clean footer action row: `Open Editor` (subtle link/button — clicking anywhere on the card also opens `/editor/:branchId`) + compact `⋯` card menu (`Fork branch`, `Quick Share`, `Duplicate`, `Delete` for non-main branches).

#### Screen 2: Focused Document Studio (`/editor` and `/editor/:branchId`)
- **Purpose:** Distraction-free writing, structuring, and live typesetting. The **ONLY** screen with a 50/50 split live PDF preview.
- **Minimal Studio Top Bar (`56px`, single row, replaces Global Nav):**
  - **Left cluster:**
    - `← Resumes` back link (ghost button, returns to `/`).
    - Hairline vertical divider.
    - **Branch Switcher Pill** (single source of truth for switching branches — dropdown lists all branches with locale tags + `+ Fork new branch…` at bottom).
    - **Locale Selector Pill** (`EN`, `简体中文`, `繁體中文`, `日本語`, `한국어`).
  - **Right cluster:**
    - Contextual Tier 2 Drawer Triggers (ghost/subtle pill buttons with active state highlight when open):
      - `Style` (opens Design Tokens popover/drawer)
      - `History` (opens Commits, Visual Diff & Selective Pull drawer)
      - `AI` (opens AI Assistant drawer)
    - `Share` (secondary outlined button — opens Quick Share modal for active branch).
    - **`Save`** (**Single Primary CTA** — shows unsaved dot when dirty; says `Saved` with muted checkmark when clean; prompts Google Sign-In smoothly on first save if in Playground mode).
    - `⋯` Overflow Menu (`Import JSON Resume / BibTeX`, `Export JSON Resume`, `Export BibTeX`, `Export VibeFolio JSON`, `Download .typ / .tex Source`).
- **Left Pane — Editorial Content Workbench (50% width at `>= 1024px`, `bg-white border-r border-stone-200`):**
  - **Two-part internal structure at `>= 1280px`:**
    - **Section Outline Rail (`176px`, sticky, subtle `#FAFAF9` tint, `border-r border-stone-200`):**
      - Lists the 5 Core sections (`Basics`, `Experience`, `Education`, `Projects`, `Skills`) with subtle item counts (`tabular-nums`).
      - Automatically lists any **populated** Academic or Additional sections under a quiet divider (`Academic` / `Additional`).
      - Bottom button: `+ Add Section` opens a crisp popover listing unadded Academic CV sections (`Publications`, `Grants`, `Teaching`, `Talks`, `Patents`, `Service`, `Advising`) and Additional sections (`Awards`, `Certificates`, `Volunteer`, `Languages`, `Interests`, `References`). Adding a section immediately selects it in the outline.
    - *(At `1024px–1279px` and mobile, the Section Outline collapses into a clean single-row scrollable pill bar + `+ Add` button above the active section editor so the editor column never feels squeezed.)*
  - **Active Section Canvas (`max-w-[640px] mx-auto px-6 py-6`):**
    - Section heading in `Newsreader` (`22px`) + single subtle `+ Add <Item>` button (and for Publications, a secondary `Import BibTeX` link right where it belongs!).
    - **Accordion Item Cards:**
      - Collapsed state shows at most 4 data points: Title/Role, Org/Institution/Venue, Date Range, and Up/Down reorder + Expand/Delete icons.
      - Clicking expands **only that item** inline (`bg-white border-stone-300`).
      - Expanded item shows `<= 6` essential fields first (e.g., for Work: `Position`, `Company`, `Location`, `Start / End Date`, `Summary`, `Highlights`).
      - Optional & sensitive fields (`compensation`, `url`, `score`/GPA, `advisor`, `thesis`, `bibtex`, `address`, `postalCode`, `pronouns`) sit inside a collapsible `More & private fields` toggle with a quiet lock icon (`Private by default — manage in Shares`).
- **Right Pane — Live PDF Paper Stage (50% width at `>= 1024px`, `bg-[#F2F1EE]`):**
  - **Slim Preview Toolbar (`44px`, `border-b border-stone-200/80 bg-[#F2F1EE]/95 backdrop-blur`):**
    - Left: **Template Quick-Picker Pill** (shows active template name + engine dot `Typst` / `LaTeX`; clicking opens a lightweight quick-switch popover grouped by archetype + link `Browse All Templates → /templates`).
    - Center: Zoom controls (`-`, `100%`, `+`) + Page indicator (`1 / 2`).
    - Right: Quiet compile engine status pill (`Typst WASM` / `LaTeX pdfTeX` / `XeTeX CJK` — subtle neutral pill, spinner only while compiling), `Export PDF` secondary button, and `⋯` overflow popover (`View Generated Source`, `Recompile`, `Local Cache Stats & Clear`).
  - **Paper Canvas:** Crisp centered PDF page(s) rendered via PDF.js on pure white sheets with realistic subtle elevation (`shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5`).
- **Tier 2 Contextual Drawers & Modals (overlaying the right edge or centered, closed via `Esc` or backdrop click):**
  1. **Style Drawer (`400px`):** Font family, heading font, accent & text color swatches, page size (`Letter` / `A4`), margin preset (`Compact` / `Balanced` / `Airy`), font size, line height, section spacing, show icons toggle, drag/arrow section reorder, Reset defaults, and deep links to `/templates` and `/templates/studio`.
  2. **History & Diff Drawer (`480px`):** Segmented control (`Snapshots`, `Diff`, `Pull from Main`).
     - *Snapshots:* Commit message input + `Record Snapshot` button, chronological commit feed with monospace 7-char SHA, relative timestamp, and message.
     - *Diff:* Pick any two commits or compare branch vs `main`; renders clean inline/field-level additions (`#F0FDF4`) and removals (`#FEF2F2`).
     - *Pull from Main:* Lists added/modified/conflicting items from `main` with checkboxes and `Pull Selected Items` CTA (never clobbers tailored rewrites).
  3. **AI Assistant Drawer (`480px`):**
     - Top status bar: Compact BYOK status pill (`Connected · OpenAI gpt-4o` or `Key Locked · Unlock` or `No AI Key · Configure in Settings → /settings/ai`). If an encrypted local vault exists, allow a single-line passphrase unlock inline without showing full provider/vault creation forms!
     - Segmented mode switcher: `Tailor to JD` | `Import Resume` | `Guided Coach`.
     - *Tailor to JD:* Paste JD → generates proposal showing every bullet's `sourceItemIds[]` provenance pills, inline amber `"Unsupported Claim — Verify"` alert banners for ungrounded claims, and mandatory side-by-side diff approval (`Apply Approved Changes` / `Fork to New Branch`).
     - *Import Resume:* Upload PDF (client-side PDF.js extraction) or paste raw text → field-by-field preview & merge.
     - *Guided Coach:* Topic selector + calm conversational Q&A producing reviewable structured profile patches (`Apply Patch`).
  4. **Quick Share Modal (`520px`):** Label, target branch (defaults to active), template override (optional), audience (`Public signed-in`, `Followers`, `Mutuals`, `Specific Circles`), expiry preset (`24h`, `7d`, `30d`, `Custom`), `Blind Review Mode` toggle (anonymizes name/contact/institutions), and single Primary CTA `Create Share Link`. Immediately transitions to a clean copyable URL confirmation state + link `Manage Visibility Rules → /shares/visibility`.

#### Screen 3: Template Gallery (`/templates`) & Template Code Studio (`/templates/studio`)
- **Template Gallery (`/templates`):**
  - Full-width visual catalog (`max-w-[1280px] mx-auto px-6 py-8`), **zero live split pane**.
  - Header: `Templates` (`Newsreader` 28px), subtitle (`20 built-in Typst & LaTeX layouts plus community designs`), active target branch chip (`Applying to: main`), and secondary button `Template Code Studio →` (`/templates/studio`).
  - Filter Bar (single clean row): Search input, Source segmented filter (`All`, `Built-in`, `My Templates`, `Community`), Engine filter (`All`, `Typst`, `LaTeX`), and Archetype dropdown (all 10 archetypes from `SPEC.md §5.2`).
  - 3-column responsive card grid (`gap-5`). Each card shows:
    - Crisp visual layout schematic/thumbnail representing its archetype (e.g., Classic Single-Column, Modern Sidebar, Swiss Grid, Academic CV, CJK Bilingual).
    - Template name, 1-line description, quiet engine pill (`Typst` or `LaTeX`), and `Active` badge if currently applied.
    - Hover/footer actions: `Preview` (opens modal rendering the user's real active profile in that template), `Apply` (1-click applies to active branch + toast with `Open Editor →`), and `Remix` (opens `/templates/studio` seeded with this template).
- **Template Code Studio (`/templates/studio` & `/templates/studio/:templateId` — Tier 3):**
  - Dedicated workspace with minimal top bar (`← Back to Templates`, template name input, engine selector `Typst`/`LaTeX`, `Publish to Community` toggle, `Validate`, and single Primary CTA `Save Template`).
  - Two-column author layout: Raw `JetBrains Mono` code editor + collapsible binding variables cheat sheet on the left; real-time **TeX Security Sanitizer** status banner (explicitly surfacing blocked primitives like `\write18`, `\input`, `\catcode` in `role="alert"` if present) + toggleable live compiled PDF preview on the right.

#### Screen 4: Sharing & Privacy Center (`/shares`, `/shares/visibility`, `/shares/circles`)
- **Purpose:** Full-width, calm management of share links, field-level redaction policies, and sharing circles — freed from the cramped 50% column.
- **Layout (`max-w-[1040px] mx-auto px-6 py-8`):**
  - Header: `Sharing & Privacy` (`Newsreader` 28px), branch context switcher (`Policy for: main`), and **Single Primary CTA** `+ New Share Link` (opens Quick Share modal).
  - Clean horizontal underline sub-navigation (3 items):
    1. `Share Links` (`/shares` default)
    2. `Visibility Matrix` (`/shares/visibility`)
    3. `Circles` (`/shares/circles`)
  - **Sub-view 1 — Share Links (`/shares`):**
    - Clean table/list of issued links: Label, Branch slug, Audience & Blind Review badge, Expiry / Status (`Active`, `Expired`, `Revoked`), Copy Link button, Open Preview (`/s/:shareId`), and Revoke button (with inline confirmation).
    - Empty state: Calm 2-line prompt explaining signed-in link protection + `Create your first share link` button.
  - **Sub-view 2 — Visibility Matrix (`/shares/visibility`):**
    - Quiet explanatory header (`Private fields are stripped on the server before any shared resume is sent.`).
    - **Collapsible Category Accordions** (only the first group open by default, preventing a wall of 40+ selects):
      1. `Sensitive Contact & Private Fields` (9 fields: Email, Phone, Street Address, Postal Code, Website, Photo, Pronouns, GPA/Score, Compensation — each with clean Audience selector pill).
      2. `Core & Academic Sections` (section-level default visibility for all 18 sections, grouped cleanly by Core / Academic / Additional).
      3. `Item-Level Overrides` (Work, Education, Publications, Projects — pick specific entries to hide or restrict to a circle).
  - **Sub-view 3 — Sharing Circles (`/shares/circles`):**
    - Clean card grid for circles (`Mentors`, `Recruiters`, `Lab Mates`, `Bluesky Mutuals`) showing member count, source badge (`Manual` or `Bluesky Sync`), `Edit`, and `Delete`. `+ New Circle` opens a clean modal.

#### Screen 5: People & Network (`/community`)
- **Purpose:** Browse public member cards, manage follows/mutuals, and inspect server-redacted public resumes without a PDF pane stealing half the screen.
- **Layout (`max-w-[1160px] mx-auto px-6 py-8`):**
  - Header: `Community` (`Newsreader` 28px) + subtle secondary button `Edit My Public Card` (opens compact modal for display headline, handle, and opt-in public branch) + quiet link `Sync Bluesky Mutuals → /settings/integrations`.
  - Filter row: Search by name/handle + filter pills (`All Members`, `Mutuals`, `Following`, `Followers`).
  - Clean 3-column directory grid (`gap-4`). Each member card displays avatar, display name, handle/headline, relationship pill (`Mutual`, `Following`), and actions (`Follow`/`Unfollow`, `View Resume`).
  - Clicking `View Resume` opens a clean **Redacted Profile Preview Modal** that fetches the server-filtered profile and renders the formatted document.

#### Screen 6: Settings & Power Tools (`/settings/ai`, `/settings/integrations`, `/settings/api`)
- **Purpose:** Linear/GitHub-style left-rail settings housing all Tier 3 power-user configuration, security vaults, integrations, and developer credentials.
- **Layout (`max-w-[1080px] mx-auto px-6 py-8 grid grid-cols-1 md:grid-cols-[220px_1fr] gap-8`):**
  - **Left Rail (`220px` sticky):**
    - `AI Key Vault (BYOK)` (`/settings/ai`)
    - `Bluesky & ATProto` (`/settings/integrations`)
    - `Developer API & Tokens` (`/settings/api`)
  - **Right Reading Column (`max-w-[720px]`):**
    - **`/settings/ai` (BYOK AI Key Vault):**
      - Clear trust banner: *"Your API keys stay in your browser and are never sent to VibeFolio servers."*
      - Provider selector (`OpenAI`, `Anthropic`, `Google Gemini`, `Custom OpenAI-Compatible`), Model input, optional Base URL, API Key field (masked toggle).
      - Storage mode radio cards: `Session memory only (default — clears on reload)` vs `Encrypted local vault (AES-GCM + PBKDF2 passphrase)`.
      - Vault unlock/lock/delete controls cleanly isolated here (never cluttering the Document Editor).
    - **`/settings/integrations` (ATProto / Bluesky Bridge):**
      - Bluesky handle input + OAuth/DPoP connect status (with graceful informational notice on `localhost`).
      - **Sync Bluesky Mutuals:** One-click fetch (`app.bsky.graph.getFollows`/`getFollowers`) to populate/update the `"Bluesky Mutuals"` sharing circle.
      - **Publish to Personal Data Server (PDS):** Opt-in form to publish active public resume (`app.vibefolio.profile`) or custom template (`app.vibefolio.template`).
      - **Technical Metadata Disclosure (collapsed by default):** Expandable viewer for `/.well-known/atproto-client-metadata.json`.
    - **`/settings/api` (Developer API & Personal Access Tokens):**
      - Header + Single Primary CTA `+ Generate Token` (opens creation modal: token label, granular scopes `profiles:read/write`, `shares:read/write`, `templates:write`, expiry `7d/30d/90d/365d`).
      - One-time plaintext `vf_pat_*` reveal alert banner with copy button immediately after creation.
      - Clean token table (Name, Prefix, Scopes pills, Status `Active`/`Expired`/`Revoked`, Expiry, Revoke action).
      - **API Quickstart & cURL Examples (collapsed accordion by default)** with OpenAPI reference link.

#### Screen 7: Protected Share Review (`/s/:shareId`)
- **Purpose:** Distraction-free document reading and anchored peer review for shared resume links.
- **Unauthenticated Gate (`[LOCKED — Q10]`):**
  - Centered editorial card (`max-w-[440px]`) on `#FAFAF9` canvas: VibeFolio mark, `Protected Resume Share`, 2-line explanation that Google Sign-In is required to verify access permissions, single Primary CTA `Sign in with Google`, and embedded-iframe fallback link (`Open in Browser to Sign In`) if needed. Zero private profile data rendered.
- **Authenticated Reading Room:**
  - Minimal sticky top bar (`56px`): Brand mark, Document title (or `[Candidate]` + amber `Blind Review` pill when anonymized), quiet expiry badge, segmented view toggle (`Document` | `Outline` | `Source`), `Download PDF` button, and `Comments (N)` rail toggle button.
  - Main canvas: Centered PDF paper sheet on `#F2F1EE` stage (expands gracefully when comments rail is closed).
  - **Collapsible Review Comments Rail (`340px`, right side, open by default on `>= 1280px` if comments exist or toggled on demand):**
    - Filter pills (`All`, `Open`, `Resolved`).
    - Anchored comment list showing section/item pill, author, timestamp, body, and Owner `Resolve`/`Reopen` toggle.
    - Clean bottom composer: Section anchor dropdown, optional Item anchor dropdown, comment textarea, and `Post` button.

---

## 4. Visual Design System — Swiss Editorial Studio

### 4.1 Color Palette Tokens

Define these semantic tokens in `src/index.css` (`:root`) and map via Tailwind utilities. Use **one restrained interactive accent** across the entire application.

| Role | Token Name | Hex Value | Tailwind Equivalent | Usage |
| :--- | :--- | :--- | :--- | :--- |
| **App Canvas** | `--vf-canvas` | `#FAFAF9` | `bg-stone-50` | Page background on Hubs, Gallery, Shares, Community, Settings |
| **Drafting Desk** | `--vf-desk` | `#F2F1EE` | `bg-[#F2F1EE]` | Live PDF Preview stage & Share Viewer backdrop (makes white PDF paper pop naturally) |
| **Paper Surface** | `--vf-surface` | `#FFFFFF` | `bg-white` | Cards, editor canvas, modals, drawers, top bar, PDF pages |
| **Subtle Inset** | `--vf-surface-subtle` | `#F5F5F4` | `bg-stone-100` | Secondary pills, inactive toggles, outline rail tint, table headers |
| **Hairline Border** | `--vf-border` | `#E7E5E4` | `border-stone-200` | Standard 1px dividers, card borders, input borders |
| **Strong Border** | `--vf-border-strong` | `#D6D3D1` | `border-stone-300` | Hover states, active card edges, focus fallback |
| **Primary Ink** | `--vf-ink` | `#1C1917` | `text-stone-900` | Headings, body copy, primary icons (`16.8:1` contrast on white) |
| **Secondary Ink** | `--vf-ink-secondary` | `#57534E` | `text-stone-600` | Subtitles, metadata, labels (`7.3:1` contrast on white) |
| **Muted Ink** | `--vf-ink-muted` | `#78716C` | `text-stone-500` | Helper text, timestamps, secondary icons (`4.7:1` — passes WCAG AA) |
| **Interactive Accent** | `--vf-accent` | `#3730A3` | `bg-indigo-800` / `text-indigo-800` | Primary CTAs, active indicators, focus rings (`9.3:1` white-on-accent contrast) |
| **Accent Hover** | `--vf-accent-hover` | `#312E81` | `hover:bg-indigo-900` | Primary button hover |
| **Accent Soft Tint** | `--vf-accent-soft` | `#EEF2FF` | `bg-indigo-50` | Active nav/pill fill, selected item tint (pair with `border-indigo-200`) |
| **Semantic Success** | `--vf-success` | `#15803D` | `text-emerald-700` on `bg-emerald-50` | Synced state, valid sanitizer, verified provenance |
| **Semantic Warning** | `--vf-warning` | `#B45309` | `text-amber-700` on `bg-amber-50` | Blind review badge, `"Unsupported Claim — Verify"`, auth fallback |
| **Semantic Danger** | `--vf-danger` | `#B91C1C` | `text-red-700` on `bg-red-50` | Revoke link/token, delete branch, blocked TeX sanitizer finding |

> **Contrast Rule:** Never use `text-stone-400` (`#A8A29E`) for readable labels, timestamps, or helper text on white/stone-50 backgrounds (fails WCAG AA). Reserve `stone-400` strictly for input placeholders and disabled chrome.

### 4.2 Typography Scale

Three purposeful fonts (already loaded in `index.html`), each with a strict role:

- **Editorial Display (`--font-serif`):** `Newsreader`, Georgia, `Noto Serif SC/TC` — page headings, brand wordmark, resume document card titles, section headings in the editor. Never use for dense form labels or buttons.
- **UI & Prose (`--font-sans`):** `Inter`, system sans, `Noto Sans SC/TC/JP` — navigation, buttons, form inputs, descriptions, metadata. Use `tabular-nums` for counts, dates, zoom percentages, and page numbers.
- **Code & Technical Identifiers (`--font-mono`):** `JetBrains Mono` — branch slugs (`main`, `swe-infra-2026`), commit SHAs (`a1b2c3d`), PAT prefixes (`vf_pat_`), API scopes, BibTeX/Typst/LaTeX code.

| Style Role | Font Family | Size / Line-Height | Weight | Tracking |
| :--- | :--- | :--- | :--- | :--- |
| **Page Title (H1)** | `Newsreader` | `28px` / `34px` (`text-[1.75rem]`) | `600` | `-0.02em` |
| **Section Heading (H2)** | `Newsreader` | `22px` / `28px` (`text-[1.375rem]`) | `600` | `-0.015em` |
| **Card / Drawer Title (H3)** | `Newsreader` or `Inter` | `17px` / `24px` (`Newsreader` for docs; `Inter 15px/22px` for UI drawers) | `600` | `-0.01em` |
| **Body / Input Text** | `Inter` | `14px` / `21px` (`text-sm`) | `400` | `0` |
| **UI Control / Nav Link** | `Inter` | `13px` / `18px` (`text-[13px]`) | `500` | `0` |
| **Form Label / Micro Heading** | `Inter` | `11px` / `16px` (`text-[11px] uppercase`) | `600` | `+0.05em` |
| **Code / Slug / SHA** | `JetBrains Mono` | `12px` / `18px` (`text-xs`) | `400–500` | `0` |

### 4.3 Spacing, Radius & Elevation Discipline

- **Base Grid:** `4px` increments (`p-4` = 16px compact card, `p-5`/`p-6` = 20–24px standard card/modal, `gap-5` = 20px grid gutter, `py-8` = 32px page vertical breathing room).
- **Border Radius:**
  - `6px` (`rounded-md`): Inputs, buttons, selects, inline badges.
  - `8px` (`rounded-lg`): Document cards, accordion items, alert banners.
  - `12px` (`rounded-xl`): Modals, popovers, toasts.
  - `9999px` (`rounded-full`): Status/count pills and user avatars only.
- **Elevation Hierarchy (Prefer 1px Hairlines over Shadows):**
  - Resting cards: `border border-stone-200 bg-white` (no drop shadow; subtle `hover:border-stone-300 transition-colors`).
  - Active PDF Sheet: `bg-white shadow-[0_2px_12px_rgba(28,25,23,0.08)] ring-1 ring-stone-900/5`.
  - Popovers & Slide-Over Drawers: `border border-stone-200 bg-white shadow-xl`.
  - Modals: Backdrop `bg-stone-900/35 backdrop-blur-[2px]` + `rounded-xl border border-stone-200 bg-white shadow-2xl`.

### 4.4 Strictly Banned Visual Clichés & Copy Discipline

Implementers MUST NOT introduce any of the following anti-patterns:

1. **No Icon-Stuffed Bento Grids:** Never wrap simple stats or features in colorful multi-icon dashboard tiles.
2. **No Pulsing Status Pills or Marketing Eyebrows:** No animated `animate-pulse` dots, no "AI-Powered • v2.0" pill badges floating above page headlines.
3. **No Purple-on-Dark Gradients or Neon SaaS Chrome:** Stay strictly within the light Swiss Editorial parchment/paper/ink palette.
4. **No Over-Nested Cards (`> 2` Levels):** Never stack bordered cards inside bordered cards inside bordered panels.
5. **No Infrastructure/Database Jargon in Primary User Copy:**
   - **Avoid:** *"Synced to Firestore"*, *"Cloud Run redaction API"*, *"Firebase Auth UID"*, *"OPFS IndexedDB WASM worker"*, *"JSON Resume x-vibefolio extension"*.
   - **Use:** *"Saved to your account"*, *"Server-protected share"*, *"Sign in with Google"*, *"Local preview cache"*, *"Import JSON Resume"*.
   - *(Technical terminology like `vf_pat_*`, `/.well-known/atproto-client-metadata.json`, `AES-GCM + PBKDF2`, and `\write18` is appropriate ONLY inside Tier 3 Settings and Template Code Studio.)*

---

## 5. Responsive & Accessibility Standards

### 5.1 Responsive Breakpoint Matrix

Every route MUST render cleanly with **zero horizontal overflow** (`document.documentElement.scrollWidth <= window.innerWidth`) across all four target viewports:

| Viewport | Class | Global Nav & Editor Bar | Resumes / Templates / Community Grids | Document Editor (`/editor/:branchId`) | Drawers & Modals |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`1440px`** | Wide Desktop | Single `56px` row, comfortable breathing room | 3-column grid (`max-w-[1160–1280px]`) | 50/50 split (`176px` section rail + editor \| PDF stage) | Side drawers `400–480px` overlay right pane |
| **`1280px`** | Standard Laptop | Single `56px` row, zero wrapping | 3-column grid | 50/50 split (`164px` section rail + editor \| PDF stage) | Side drawers `420–460px` overlay right pane |
| **`1024px`** | Compact Laptop | Single `56px` row (compact padding, concise labels) | 2-column grid | 50/50 split (section rail collapses to top horizontal pill strip to preserve editor width) | Side drawers `420px` |
| **`390px`** | Mobile | Compact `56px` top bar + bottom nav bar (or slide menu) | 1-column stack, `px-4` | Segmented top toggle `Edit \| Preview` (100% width active pane, never cramped side-by-side) | Full-width sheet (`w-full max-w-full`) |

### 5.2 Keyboard Shortcuts & Focus Management

- **`Cmd/Ctrl + S`** (in `/editor` & `/templates/studio`): Triggers Save Snapshot / Save Template (calls `event.preventDefault()`).
- **`Esc`**: Closes the topmost open Drawer, Modal, or Popover and **restores focus** to the trigger button that opened it.
- **Modal & Drawer Focus Discipline:** Every open dialog (`role="dialog" aria-modal="true"`) traps Tab focus within the dialog and moves initial focus to its title or first interactive control.
- **Visible Focus Rings:** Every interactive control MUST implement `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3730A3]/40 focus-visible:ring-offset-1`. Never suppress focus outlines globally.
- **Skip Link:** Provide a visually-hidden-until-focused `Skip to main content` link at the top of the app shell.

### 5.3 Semantic HTML, ARIA Landmarks & Touch Targets

- **Landmarks:** Every screen renders exactly one `<header>`, one `<main id="main-content">`, and labeled `<nav aria-label="...">` / `<aside aria-label="...">` regions.
- **Active Route & Tab Semantics:** Route links use `<a>` (intercepted for SPA pushState so middle-click/open-in-new-tab works!) with `aria-current="page"`. Segmented controls use `role="tablist"` / `role="tab"` / `aria-selected`.
- **Disclosures & Accordions:** Every collapsible section, item card, or `More & private fields` toggle uses a `<button type="button" aria-expanded="..." aria-controls="...">`.
- **Live Regions:**
  - Save / copy toasts: `role="status" aria-live="polite"`.
  - Auth errors, TeX Sanitizer violations, and AI `"Unsupported Claim — Verify"` warnings: `role="alert"`.
- **Target Sizing:** Minimum `32px` height for compact desktop controls, minimum `40px` (`min-h-10`) hit targets on mobile viewports (`< 768px`).

---

## 6. Feature-to-Screen Parity Map (Zero Loss Guarantee)

This table guarantees every single existing capability in `docs/SPEC.md` and the current `src/components/` tree has an explicit, calm home:

| Existing Feature / Component | Old Location (Overloaded SPA) | New Route / Surface | Tier |
| :--- | :--- | :--- | :--- |
| Branch listing, switching, forking, deleting | Header select + `VersioningPanel` tab | `/` Resumes Hub (cards + `+ New Branch`) & Editor Top Bar pill | Tier 1 |
| Core 5 sections (`basics`, `work`, `education`, `projects`, `skills`) | `ProfileEditor` (mixed with 13 other tabs) | `/editor/:branchId` Left Outline + Accordion Editor | Tier 1 |
| 7 Academic + 6 Additional sections (`publications`…`references`) | Always visible in `ProfileEditor` | `/editor/:branchId` via `+ Add Section` popover (auto-shown if populated) | Tier 2 |
| Sensitive fields (`compensation`, `score`, `address`, `pronouns`) | Exposed inline on every form | Collapsed `More & private fields` inside expanded item card | Tier 2 |
| JSON Resume / BibTeX / VibeFolio JSON Import & Export | Cluttered top strip in `ProfileEditor` | Editor `⋯` menu & Hub `Import` modal (+ inline BibTeX import in Publications) | Tier 2 |
| Live WASM PDF preview, zoom, export PDF | Permanent right 50% on ALL 7 tabs | `/editor/:branchId` right pane ONLY (+ modal previews on `/templates` & `/community`) | Tier 1 |
| Generated `.typ`/`.tex` viewer & OPFS/IndexedDB cache controls | Always visible buttons in `LivePreviewPane` | Preview Toolbar `⋯` overflow popover | Tier 2 |
| Design Tokens (`fontFamily`, `accentColor`, margins, spacing, order) | Sub-tab inside `TemplateStudioPanel` | Editor Top Bar `Style` popover/drawer | Tier 2 |
| 20 Predefined Templates + Community Gallery | Crushed 50%-width `TemplateStudioPanel` | `/templates` full-width Template Gallery + Editor quick-picker | Tier 1 / 3 |
| Raw Typst/LaTeX Code Editor + TeX Security Sanitizer | Sub-tab inside `TemplateStudioPanel` | `/templates/studio` dedicated Code Studio | Tier 3 |
| Commits, Visual Diff, Selective Pull from `main` | Top-level `Branches & Diff` tab | Editor Top Bar `History` slide-over drawer | Tier 2 |
| AI Tailor to JD (provenance + claim warnings + diff), Parse, Coach | Top-level `AI Studio (BYOK)` tab | Editor Top Bar `AI` slide-over drawer | Tier 2 |
| BYOK AI Provider Config & AES-GCM/PBKDF2 Encrypted Vault | Dumped atop `AiAssistantPanel` | `/settings/ai` (+ 1-line inline unlock prompt in AI drawer) | Tier 3 |
| Share Links creation, copy, revocation, blind-review | Nested sub-tab in `VisibilitySharePanel` | Quick Share Modal (Editor/Hub) + `/shares` default view | Tier 2 / 3 |
| Field-Level Visibility Matrix & Item Overrides | Always expanded in `VisibilitySharePanel` | `/shares/visibility` (collapsed category accordions) | Tier 3 |
| Sharing Circles CRUD | Sub-tab in `VisibilitySharePanel` | `/shares/circles` full-width cards | Tier 3 |
| Public Directory, Follows/Mutuals, Redacted Profile Viewer | Crushed 50%-width `SocialAtprotoPanel` | `/community` full-width directory + Redacted Viewer modal | Tier 3 |
| ATProto/Bluesky OAuth, Mutuals Sync, PDS Publish, `client-metadata` | Sub-tab in `SocialAtprotoPanel` | `/settings/integrations` (metadata collapsed by default) | Tier 3 |
| Personal Access Tokens (`vf_pat_*`), Scopes, cURL Quickstart | Top-level `Developer API` tab | `/settings/api` (cURL quickstart collapsed by default) | Tier 3 |
| Protected Share Review (`/s/:shareId`) + Anchored Comments | `ShareViewerPage` | `/s/:shareId` distraction-free reader + collapsible comments rail | Tier 1 |

---

## 7. Objective UX Audit Checklist Rubric (`G1`–`G12`)

Use this binary **Pass / Fail** rubric to evaluate every screen in `docs/UX-AUDIT.md` and during post-implementation `ux-critic` review. A release candidate passes only when **all 12 gates pass** (or documented minor polish items are zero-blocker).

| Gate ID | Criterion | Pass Condition (Objective & Verifiable) |
| :--- | :--- | :--- |
| **G1** | **Multi-Screen URL Routing & Topology** | Distinct URL routes (`/`, `/editor/:branchId`, `/templates`, `/templates/studio`, `/shares/*`, `/community`, `/settings/*`, `/s/:shareId`) render their assigned layout topology; NO forced 50/50 split-pane appears outside `/editor*`. |
| **G2** | **Global Navigation & Single-Row Header** | Top-level navigation contains `<= 5` destinations (`Resumes`, `Templates`, `Shares`, `Community`, `Settings`); header remains a single `56px` row at `1024px`, `1280px`, and `1440px` with zero wrapping secondary tab bars. |
| **G3** | **3-Tier Progressive Disclosure** | Tier 3 tools (Raw TeX/Typst code editor, Visibility Matrix, BYOK AES-GCM vault setup, ATProto metadata JSON, PATs/cURL) NEVER appear on the default Editor or Hub canvas; Tier 2 tools (`Style`, `History`, `AI`, `Quick Share`, `+ Add Section`) open cleanly on demand and dismiss via `Esc`. |
| **G4** | **Single Primary CTA Discipline** | Every screen, drawer, and modal contains at most **1** solid primary CTA; competing buttons use clear secondary (outlined) or tertiary (ghost) hierarchy. |
| **G5** | **Editor Calmness & Card Density** | Default Editor outline shows only the 5 Core sections + populated sections; empty Academic/Additional sections are added via `+ Add Section`. Item cards collapse to `<= 4` summary data points, expand 1 at a time, and tuck optional/private fields behind `More & private fields`. |
| **G6** | **Single Source of Truth (No Duplicates)** | Zero duplicate controls in the same viewport (no double branch pickers, no double template pickers, no redundant save buttons). |
| **G7** | **Swiss Editorial Visual System** | Uses `#FAFAF9` canvas, `#FFFFFF` paper cards, `#F2F1EE` preview stage, `#1C1917` primary ink, single `#3730A3` interactive accent, `Newsreader`/`Inter`/`JetBrains Mono` typography, `<= 2` card nesting levels, and `>= 4.5:1` text contrast (no `stone-400` readable copy). |
| **G8** | **Anti-Cliché & Calm Copy Discipline** | Zero pulsing pills, zero icon-stuffed bento grids, zero purple-on-dark gradients, and zero cloud/database implementation jargon (`Firestore`, `Cloud Run`, `WASM OPFS`) in primary user-facing copy. |
| **G9** | **100% Feature Parity Preserved** | Every feature in Section 6 (all 18 sections, 20 templates, sanitizer, diff/pull, BYOK AI provenance/claim checks, redaction matrix, blind review, circles, follows, ATProto bridge, PAT API, `/s/:shareId` gate & comments) is reachable and functional without regression. |
| **G10** | **Responsive Fidelity & Zero Overflow** | Verified clean layouts at `1440px`, `1280px`, `1024px`, and `390px` mobile (segmented `Edit \| Preview` on mobile Editor) with `scrollWidth <= innerWidth` (zero horizontal page overflow). |
| **G11** | **Keyboard & Accessibility Standards** | `Cmd/Ctrl+S` saves in Editor, `Esc` closes drawers/modals and restores focus, visible `focus-visible` rings on all controls, semantic `<header>`/`<nav>`/`<main>`/`<aside>` landmarks, `aria-current="page"`, `aria-expanded`, `role="dialog"`, `role="alert"`. |
| **G12** | **Playground Entry & Auth Gate Integrity** | Unauthenticated visitors can seamlessly explore/edit the pre-loaded EN & CJK sample workspace and switch all 20 templates, prompted cleanly to sign in on first save/share; `/s/:shareId` strictly enforces Google Sign-In before exposing any resume data. |
