# VibeFolio — Technical & Product Specification

> **Source of Truth:** Synthesized from the user prompt and [requirements-interview.md](./requirements-interview.md).
> **Status:** Ready for Implementation
> **Decision Tags:**
> - `[LOCKED]` — Explicitly decided by the user.
> - `[OPEN — As Recommended]` — Left open by the user; implement using the recommended approach cleanly and modularly.

---

## 1. Rule #1 — Non-Negotiable Safety & Cost Guardrail `[LOCKED]`

1. **Starter Tier Project ONLY:** Deploy **exclusively** on the user's Antigravity Apps Starter Tier GCP project. **NEVER** touch, inspect for deployment, or deploy to any other GCP project on the user's account.
2. **Zero Cost Guarantee:**
   - Never attach a billing account or upgrade out of Starter Tier.
   - Never run `gcloud services enable` on Starter Tier or provision billable services (no external Cloud Storage buckets, no Cloud SQL, no Secret Manager, no always-on workers, no paid APIs).
   - Stack strictly restricted to **Google Cloud Run + Cloud Firestore (named Starter Tier Enterprise DB) + Firebase Authentication (Google Sign-In)**.
3. **Mandatory Pre-Flight Check:** Before any cloud/deploy command, verify the active project's Starter Tier system tag via `starter-tier-state`. If it is NOT a Starter Tier project, abort immediately.

---

## 2. System Architecture `[OPEN — As Recommended]`

- **Single Cloud Run Container:**
  - **Frontend:** React + TypeScript + Vite SPA (Tailwind CSS), serving the Studio Playground, profile/branch editor, visual diff/merge viewer, client-side Typst/LaTeX WASM compilation workers, client-side BYOK LLM client, template designer/gallery, visibility & share-link manager, and social/ATProto UI.
  - **Backend:** Lightweight Node.js (Express or Hono) TypeScript server serving the compiled SPA plus minimal authenticated APIs:
    - Firebase Admin SDK ID token verification (`Authorization: Bearer <idToken>`).
    - Server-filtered cross-user profile views & share-link views (`[LOCKED — Q2, Q10]`).
    - Share-link creation/revocation/expiry enforcement.
    - ATProto OAuth `/.well-known/atproto-client-metadata.json` (and `/client-metadata.json`) hosted on the `.cloud.run` origin.
    - Health check (`/api/health`).
- **No External Blob Storage:** PDFs are compiled on-demand in the browser via WASM; WASM toolchains and CJK fonts are fetched from public CORS-enabled CDNs and cached locally in browser **OPFS / IndexedDB**. User avatars come from Firebase Auth / Gravatar URLs or tiny base64 thumbnails within Firestore limits.

---

## 3. Data Model, Academic Schema & Git-Like Versioning `[LOCKED — Q3, Q12]`

### 3.1 Comprehensive Career Schema (`CareerProfile`)
Superset of **JSON Resume** and **LinkedIn** plus full **Academic CV** sections:
- **Core / Professional:**
  - `basics`: `name`, `label`, `email`, `phone`, `url`, `summary`, `location` (`address`, `postalCode`, `city`, `countryCode`, `region`), `profiles[]` (GitHub, LinkedIn, ORCID, Google Scholar, Bluesky/ATProto DID, etc.), `pronouns`, `photoUrl`.
  - `work[]`: `id`, `company`, `position`, `location`, `url`, `startDate`, `endDate`, `summary`, `highlights[]`, `compensation` (private by default).
  - `education[]`: `id`, `institution`, `area`, `studyType`, `startDate`, `endDate`, `score` (GPA — sensitive field), `thesis`, `advisor`, `courses[]`, `honors[]`.
  - `skills[]`: `id`, `name`, `level`, `keywords[]`.
  - `projects[]`: `id`, `name`, `description`, `highlights[]`, `keywords[]`, `startDate`, `endDate`, `url`, `roles[]`, `entity`, `type`.
  - `certificates[]`, `awards[]`, `volunteer[]`, `languages[]`, `interests[]`, `references[]`.
- **Full Academic Sections `[LOCKED — Q12]`:**
  - `publications[]`: `id`, `title`, `authors[]`, `venue`, `date`, `doi`, `url`, `bibtex`, `type` (`journal` | `conference` | `preprint` | `book` | `workshop`), `summary`, `equalContribution`. (Supports **BibTeX import & export**.)
  - `grants[]`: `id`, `title`, `funder`, `role` (PI / Co-PI), `amount`, `startDate`, `endDate`, `grantNumber`, `summary`.
  - `teaching[]`: `id`, `course`, `institution`, `role`, `term`, `summary`, `url`.
  - `talks[]`: `id`, `title`, `event`, `location`, `date`, `type` (`keynote` | `invited` | `seminar` | `panel`), `url`.
  - `patents[]`: `id`, `title`, `patentNumber`, `inventors[]`, `filingDate`, `issueDate`, `status`, `url`.
  - `service[]`: `id`, `role`, `organization`, `venue`, `startDate`, `endDate`, `type` (`pc` | `reviewer` | `editor` | `organizer` | `committee`).
  - `advising[]`: `id`, `studentName`, `level` (`PhD` | `MS` | `BS` | `Postdoc`), `institution`, `startDate`, `endDate`, `thesisTitle`, `currentPlacement`.
- **Multilingual & CJK Support `[LOCKED — Q12]`:**
  - Per-branch `locale` (`en`, `zh-Hans`, `zh-Hant`, `ja`, `ko`, etc.) with localized section heading dictionaries and automatic CJK script detection & font switching in both Typst and LaTeX engines.
- **Structured Import / Export:**
  - Full **JSON Resume** bidirectional import/export (lossless mapping for standard fields, clean extension namespace `x-vibefolio` for academic/visibility metadata).
  - **BibTeX** import for `publications[]`.
  - Native VibeFolio JSON export/import and raw `.typ` / `.tex` source export.

### 3.2 Git-Like Branching & Commit Model `[LOCKED — Q3]`
- Every user has a canonical `main` branch representing their master career profile.
- Users can **fork** any number of named tailored branches (e.g., `swe-infra-2026`, `academic-cv-zh`, `blind-review`).
- Every saved change creates an immutable **Commit Snapshot** (`commitId`, `parentCommitId`, `branchId`, `message`, `timestamp`, `data`, `designTokens`, `templateId`, `locale`, `sourceRefs`).
- **Visual Diff:** Field- and item-level side-by-side / inline diff between any two commits or between a branch and `main`.
- **Selective Pull / Cherry-Pick from `main`:** Compare branch against `main`'s latest commit, preview added/modified/conflicting items per section, and selectively pull chosen updates into the branch without clobbering tailored rewrites.

---

## 4. Auth, Field-Level Visibility, Share Links & Social

### 4.1 Security & Redaction Architecture `[LOCKED — Q2, Q10]`
- **Firestore Security Rules (Owner-Only Raw Data):**
  - Raw career data (`users/{uid}/branches/{branchId}`, `commits`, `visibilityPolicies`, `circles`) is **strictly owner-only** (`request.auth.uid == uid`). No other user can ever read raw profile documents from Firestore.
  - Public directory metadata (`publicProfiles/{uid}` — displayName, handle, photoURL, bio, atprotoDid) contains zero private career fields.
  - Community templates (`templates/{templateId}`) allow public read for published templates, owner-only write with schema/size validation.
  - Social graph (`follows/{followerUid}_{targetUid}`), review comments (`shareThreads/{shareId}/comments/{commentId}`), and share-link ACLs (`shareAccess/{shareId}/viewers/{viewerUid}`) enforce strict Firebase Auth identity and ownership checks in Firestore Rules (must score **>= 4** via `firebase-rules-auditor`).
- **Server-Filtered Cloud Run Read API `[LOCKED — Q2, Q10]`:**
  - **Every cross-user profile view and every share-link view MUST pass through the Cloud Run backend**, authenticated with a verified **Firebase ID Token (Google Sign-In required for both viewing and commenting on shared links `[LOCKED — Q10]`)**.
  - Cloud Run checks:
    1. Viewer's verified Firebase `uid`.
    2. Share link exists, `revoked === false`, and `expiresAt > now` (or viewer's audience tier: `public` / `follower` / `mutual` / specific `circleId`).
    3. Applies the deterministic **Field-Level Redaction Engine** (`[OPEN — As Recommended — Q9]`): strips disallowed sections, items, and sensitive fields (`email`, `phone`, `location.address`, `url`, `score`/GPA, `compensation`) *before* serializing the HTTP response.
    4. If `blindReview === true`, applies deterministic anonymization (`[Candidate]`, hides contact/handles/photo/graduation years, and optionally replaces institutions/employers with `[Organization A]`, `[Institution 1]`).
    5. Registers authorized viewer in `shareAccess/{shareId}/viewers/{viewerUid}` so Firestore real-time listeners can stream anchored review comments directly to that authenticated viewer without exposing raw profile data.

### 4.2 Social & Live Review Comments
- Users can follow/unfollow other users (`follows` collection) and detect mutual follows.
- Custom sharing circles (e.g., "Mentors", "Recruiters", "Lab Mates", "Bluesky Mutuals").
- Real-time section- and item-anchored review comments on shared variants using Firestore `onSnapshot`, supporting resolve/unresolve by the resume owner.

### 4.3 Optional AT Protocol / Bluesky Bridge `[OPEN — As Recommended — Q11]`
- Standard **ATProto OAuth + DPoP** client flow with dynamic `client-metadata.json` served from the deployed `.cloud.run` origin (graceful degraded/informational state on `localhost`).
- **Direct XRPC calls only** (no Firehose/Jetstream workers):
  - Import Bluesky follows & mutuals (`app.bsky.graph.getFollows` / `getFollowers`) to populate/sync a `"Bluesky Mutuals"` sharing circle.
  - Optional opt-in publishing of public resume snapshots or custom templates directly to the user's PDS via custom Lexicons (`app.vibefolio.profile`, `app.vibefolio.template` using `com.atproto.repo.putRecord`).

---

## 5. Client-Side WASM Compilation & 20+ Template Portfolio

### 5.1 Dual WASM Engine + Local Cache `[OPEN — As Recommended — Q1]`
- **Typst WASM (`@myriaddreamin/typst.ts`):**
  - Runs in a dedicated Web Worker; fetches WASM binaries + Google Fonts / Noto Sans & Serif CJK fonts on demand from public CORS CDNs; caches binaries & font buffers in **OPFS / IndexedDB** for instant repeat compiles.
- **LaTeX WASM (`SwiftLaTeX` / `BusyTeX`):**
  - Runs in a dedicated Web Worker; uses lean `pdftex` WASM for fast Latin resumes and lazy-loads `xetex` WASM + CJK fonts when CJK/non-Latin scripts are detected.
  - All built-in LaTeX templates use self-contained LaTeX macros/class definitions to minimize external package fetches and prevent missing-`.sty` failures.
  - Strict execution timeout & worker restart guardrails so malformed custom templates can never freeze the UI.
- **PDF Preview & Export:** Crisp multi-page canvas preview (PDF.js) + 1-click PDF download + `.typ`/`.tex` source download.

### 5.2 Content / Design-Token Separation & 20 Predefined Templates `[LOCKED — Q13]`
- **Design Tokens (`DesignTokens`):** `fontFamily`, `headingFont`, `accentColor`, `textColor`, `pageSize` (`letter` | `a4`), `marginPreset` (`compact` | `balanced` | `airy`), `fontSize`, `lineHeight`, `sectionSpacing`, `sectionOrder`, `showIcons`. Switching any of the 20 templates preserves 100% of profile content without reformatting.
- **10 Distinct Layout Archetypes Mirrored Across Typst (10) & LaTeX (10) = 20 Predefined Templates `[LOCKED — Q13]`:**
  1. **Classic Single-Column** — Traditional centered header, horizontal rules, timeless hierarchy.
  2. **Modern Two-Column Sidebar** — 30/70 left accent sidebar (contact, skills, languages) + right main experience column.
  3. **Academic CV (Multi-Page)** — Structured research profile with numbered/categorized BibTeX publications, grants, teaching, advising, service, and running page headers.
  4. **Swiss Editorial Grid** — Bold asymmetric typographic grid with left margin year/section labels and crisp hairline dividers.
  5. **Executive Serif** — High-authority board/leadership layout with summary callout box, key metrics strip, and generous whitespace.
  6. **Tech / ATS Minimalist** — Ultra-clean parser-friendly single-column engineering resume with inline skill matrices and project links.
  7. **Compact Dense One-Pager** — High-information-density two-zone layout tuned for fitting dense early-career/quant profiles onto 1 page.
  8. **Asymmetric Split Header** — Full-bleed dark/tinted top banner split between identity and contact metadata above a crisp structured body.
  9. **Timeline Career Narrative** — Vertical chronological spine with milestone markers connecting roles, education, and talks.
  10. **CJK-First / Bilingual** — Balanced bilingual/CJK typography (`zh-Hans`/`zh-Hant`/`ja`/`ko`) with CJK-optimized line height, dual-language header block, and localized headings.

### 5.3 Custom Template Authoring & TeX Sanitizer `[OPEN — As Recommended — Q7]`
- Dual-mode studio: visual Design Token panel + raw Typst/LaTeX template code editor using standardized profile template bindings.
- **Mandatory TeX Security Sanitizer (runs client-side before compilation AND server-side before saving/sharing):**
  - Blocks unsafe primitives and escape hatches: `\write18`, `\immediate`, `\openin`, `\openout`, `\read`, `\write`, `\input`, `\include`, `\catcode`, `\csname` / `\endcsname` macro smuggling, `\directlua`, `\ShellEscape`, `\newwrite`, `\newread`, `\special`, `\pdfobj`, `\pdfliteral`, active character redefinitions, and unbounded recursion/size limits.
- **Community Gallery:** Publish sanitized custom templates, browse/filter by engine & archetype, live-preview with your own profile data, and fork/remix.

---

## 6. BYOK AI Assistance & Grounding `[LOCKED — Q5, OPEN — Q6]`

- **Strictly Browser-Direct:** Zero API keys ever touch the Cloud Run backend or Firestore.
- **Key Storage `[LOCKED — Q5]`:**
  - Held in **session memory by default** (cleared on reload).
  - Optional opt-in persistence in `localStorage` encrypted at rest with **WebCrypto AES-GCM + PBKDF2** using a user-supplied passphrase.
- **Providers:** OpenAI, Anthropic (with `anthropic-dangerous-direct-browser-access: true`), Google Gemini, and Custom OpenAI-compatible endpoints (OpenRouter, Ollama, vLLM, etc.).
- **Core AI Workflows:**
  1. **AI Resume Import / Parser:** Paste resume text or upload PDF (text extracted client-side via PDF.js) → structured `CareerProfile` JSON with field-by-field preview & merge.
  2. **Guided Profile Creation:** Conversational interview wizard building structured work/academic entries with quantified impact prompts.
  3. **Grounded Job-Description Tailoring `[OPEN — As Recommended — Q6]`:**
     - Paste target JD → generates tailored summary, bullet rewrites, and section prioritization into a new branch.
     - Every generated bullet must carry `sourceItemIds[]` provenance citations pointing back to real items in the user's `main` profile.
     - Automated client-side claim verifier flags any ungrounded skill, metric, or tool not supported by the master profile with inline **"Unsupported Claim — Verify"** warning badges.
     - Mandatory side-by-side diff approval before applying any AI edit.

---

## 7. Pre-Sign-In UX & Verification Bar `[OPEN — Q8, Q15; LOCKED — Q14]`

- **Pre-Sign-In Studio Playground `[OPEN — Q8]`:** Landing directly opens a rich, functional interactive studio pre-loaded with a realistic multilingual (English + CJK) sample profile, live WASM template switching across all 20 templates, and visual diff demo. Google Sign-In is prompted smoothly on first save, share, comment, or cloud sync—except `/s/:token` share links, which gate behind Google Sign-In immediately (`[LOCKED — Q10]`).
- **Deployment & `.cloud.run` Subdomain `[LOCKED — Rule #1, Q14]`:**
  - Verify active GCP project is the Antigravity Apps Starter Tier project (`starter-tier-state`).
  - Deploy Cloud Run service + Firestore Enterprise DB + Firebase Auth authorized domains + audited Firestore Rules (score >= 4).
  - Check availability of `vibefolio.cloud.run` and suggest clean alternatives if taken; **wait for user confirmation before mapping**.
- **Pre-Finish Verification Suite `[OPEN — Q15]`:**
  1. **Template & Compiler Fuzzing:** Stress-test all 20 predefined templates (10 Typst + 10 LaTeX) plus sanitizer against hostile inputs: LaTeX-breaking specials (`% $ # _ & { } ~ ^ \`), Unicode/CJK/RTL/emoji, 200+ char unbreakable URLs, empty sections, and 50+ overflowing items.
  2. **Security & Redaction Leak Tests:** Automated tests against Firestore Rules (plus `firebase-rules-auditor` score >= 4) and Cloud Run share-link/visibility APIs proving unauthenticated requests are rejected (`401`), revoked/expired share links fail (`403`/`410`), and private/redacted/blind-review fields never appear anywhere in the serialized payload.
  3. **Live Browser E2E Verification:** Smoke-test the deployed live Cloud Run URL to verify rendering, template switching, WASM PDF generation, and share-link auth gate.
