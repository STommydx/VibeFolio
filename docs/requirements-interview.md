# VibeFolio — Requirements Interview & Decisions Log

> **Status:** Completed (All 4 Rounds — 15 Questions)
> **Last Updated:** 2026-12-28
> **Decision Convention:**
> - **Decided by User**: Explicit choice selected or written by the user.
> - **Open (As Recommended)**: User chose "As recommended" or cut the interview before this item; the engineering team should proceed with the documented professional recommendation while keeping the decision open for future revision.

---

## Rule #1 — Non-Negotiable Safety Guardrail

- **ONLY deploy on the user's Antigravity Apps Starter Tier GCP project — NEVER touch or deploy to any other GCP project on the user's account.**
- **ZERO COST GUARANTEE:** Do not attach billing, do not upgrade out of Starter Tier, do not enable paid APIs, do not provision billable resources (no external Cloud Storage buckets, no Cloud SQL, no always-on workers, no paid services).
- Before any cloud command (`gcloud` / Firebase / Cloud Run), verify the active project's Starter Tier status (`starter-tier-state`). If the active project is NOT a Starter Tier project, stop immediately and do not deploy.

---

## Baseline Project Requirements (User Prompt)

Build and deploy a multi-user resume management web app (**VibeFolio**) on Antigravity Apps (Google Cloud Run, Cloud Firestore, and Firebase Authentication with Google Sign-In):

1. **Data Model & Versioning**
   - Comprehensive career data model covering standard professional and academic sections (referencing LinkedIn and JSON Resume).
   - Multiple resume profiles per user in a lightweight Git-like branching structure (fork tailored variants, inspect diffs between versions, pull updates from master profile).
   - Structured import and export for industry-standard formats (at minimum JSON Resume) and clean multilingual content (including CJK).
2. **AI Assistance (BYOK)**
   - Browser-direct BYOK LLM calls (OpenAI/Anthropic/Gemini-compatible) so user API keys stay client-side and never touch the backend.
   - AI resume import/parsing, guided profile creation, and job-description tailoring—strictly grounded in the user's real profile data (flagging unsupported claims rather than hallucinating).
3. **Client-Side Compilation & Templates**
   - Both Typst and LaTeX compilation directly in the browser via lean WASM toolchains fetched from public CDNs and cached locally (IndexedDB/OPFS) for fast repeat loads.
   - Strict separation of profile content from visual design tokens so users can switch templates without reformatting data.
   - At least 10 predefined Typst templates and 10 predefined LaTeX templates covering genuinely distinct layouts (not just color/font swaps), plus user-authored, previewed, sanitized (blocking unsafe TeX primitives), and shared custom templates.
4. **Auth, Visibility & Social**
   - Firebase Authentication (Google Sign-In) with Cloud Firestore Security Rules enforcing all access boundaries server-side.
   - Field-level visibility controls (`public`, `followers/mutuals`, `custom circles`, `private`) and revocable, expiring share links scoped to a specific profile branch, template, and visibility policy (including an optional anonymized/blind-review toggle).
   - Follow system and live review comments on shared resume variants (Firestore real-time sync).
   - Optional AT Protocol social bridge: link Bluesky/ATProto via standard ATProto OAuth (hosting `client-metadata.json` on the `.cloud.run` origin) to import mutual/follow graph for circle-based sharing and optionally publish public resume/template records to the user's PDS via custom Lexicons—direct XRPC calls only (no always-on Firehose/Jetstream worker).
5. **Deployment & Verification**
   - Strictly compatible with Antigravity Apps Starter Tier (Cloud Run + Cloud Firestore + Firebase Auth only—no external blob storage buckets or always-on background workers).
   - Deploy live to Google Cloud Run and suggest an available custom `.cloud.run` subdomain to map.
   - Fuzz and stress-test all templates and compilers against edge cases (LaTeX-breaking characters, Unicode/CJK strings, long URLs, overflowing sections) and test Firestore rules / share-link endpoints to confirm redacted fields never leak.

---

## Interview Log

### Round 1 — Core Architecture & Security (Completed)

| # | Topic | Status | Decision / Recommendation |
|---|-------|--------|---------------------------|
| Q1 | LaTeX WASM Engine & CJK Compilation Strategy | **Open (As Recommended)** | Dual-engine — Typst WASM (`typst.ts`) with native Unicode/CJK via lazy-loaded CDN Noto CJK fonts + OPFS/IndexedDB cache; LaTeX WASM using `pdftex` for fast Latin and lazy-loaded `xetex` WASM only when CJK/non-Latin scripts are detected, with self-contained template macros to minimize CDN package fetches. |
| Q2 | Server-Side Field-Level Visibility & Share-Link Redaction | **Decided by User** | Server-filtered Cloud Run API for all cross-user & share-link views; owner-only raw docs locked down in Firestore Rules; Cloud Run verifies Firebase ID tokens / share tokens, enforces expiry & revocation, applies field-level visibility & blind-review anonymization, and returns only permitted fields. Real-time comments use Firestore listeners scoped to authorized viewers. |
| Q3 | Git-like Branching & Merge Granularity | **Decided by User** | Master (`main`) profile + lightweight named branches with commit snapshots, visual section/item-level diffs, and selective pull/cherry-pick from `main` with conflict preview. |
| Q4 | Application Stack & Cloud Run Runtime | **Open (As Recommended)** | React + TypeScript + Vite SPA served by a lightweight Node/Express (or Hono) backend in a single Cloud Run container (clean split between client-only WASM/BYOK and minimal server APIs for redacted views, share links, and ATProto `client-metadata.json`). |

### Round 2 — AI BYOK, Grounding, Template Sandbox & UX (Completed)

| # | Topic | Status | Decision / Recommendation |
|---|-------|--------|---------------------------|
| Q5 | BYOK Key Persistence & Browser-Direct Providers | **Decided by User** | Session-only in memory by default, plus opt-in passphrase-encrypted `localStorage` (WebCrypto AES-GCM); direct browser calls to OpenAI, Gemini, Anthropic (`anthropic-dangerous-direct-browser-access`), and custom OpenAI-compatible base URLs; zero backend relay. |
| Q6 | AI Grounding & Anti-Hallucination Workflow | **Open (As Recommended)** | Strict provenance citations linking each tailored bullet to master profile item IDs + inline "Unsupported Claim" warning badges + mandatory side-by-side diff approval before applying. |
| Q7 | Custom Template Authoring & Sharing Model | **Open (As Recommended)** | Dual-mode — visual Design Token customizer (no code) + raw Typst/LaTeX template editor with standardized profile data bindings, strict TeX sanitizer (blocking `\write18`, `\input`, `\openin`, `\openout`, `\catcode` abuse, etc.), live WASM preview, and one-click fork/publish to community gallery. |
| Q8 | Pre-Sign-In Experience & Aesthetic Direction | **Open (As Recommended)** | Instant interactive Studio Playground with a rich sample multilingual resume & live template switcher (no login wall; prompt Google Sign-In on first save/share/comment). |

### Round 3 — Visibility, Social, ATProto & Multilingual/Academic Scope (Completed)

| # | Topic | Status | Decision / Recommendation |
|---|-------|--------|---------------------------|
| Q9 | Field-Level Visibility & Blind-Review Anonymization | **Open (As Recommended)** | Section + item + sensitive-field visibility (`email`, `phone`, `location`, `URLs`, `GPA`, `compensation`); blind-review auto-replaces PII & graduation years with deterministic placeholders (`[Candidate]`, `[Org A]`) plus optional institution/employer masking. |
| Q10 | Live Review Comments & Share-Link Permissions | **Decided by User** | **Google Sign-In required for both viewing and commenting on shared links** (no anonymous share-link access; share-link route gates behind Google Sign-In before Cloud Run returns the redacted view, and live section-anchored comments enforce auth in Firestore Rules). |
| Q11 | ATProto / Bluesky Social Bridge | **Open (As Recommended)** | Optional account link via ATProto OAuth + DPoP (`client-metadata.json` on `.cloud.run`), one-click sync of Bluesky follows/mutuals into a sharing circle, and opt-in publish of public resume/template records to user's PDS (`app.vibefolio.*` Lexicons, direct XRPC only). |
| Q12 | Academic & Multilingual / CJK Modeling | **Decided by User** | Full academic schema (publications w/ BibTeX import, grants, teaching, talks, patents, service, advising) + per-branch locale setting with localized section headings and auto CJK font switching (`zh-Hans`, `zh-Hant`, `ja`, `ko`). |

### Round 4 — Templates, Deployment & Verification (Completed)

| # | Topic | Status | Decision / Recommendation |
|---|-------|--------|---------------------------|
| Q13 | 20+ Predefined Template Portfolio Coverage | **Decided by User** | Balanced 10-archetype matrix mirrored across both Typst & LaTeX (Classic Single-Column, Modern Two-Column Sidebar, Academic CV, Swiss Editorial Grid, Executive Serif, Tech/ATS Minimalist, Compact Dense One-Pager, Asymmetric Split Header, Timeline Career Narrative, and CJK-First / Bilingual). |
| Q14 | Starter Tier `.cloud.run` Subdomain Preference | **Decided by User** | Check `vibefolio.cloud.run` first and suggest clean alternatives if unavailable — wait for user confirmation before mapping. Strictly verify Starter Tier project tag before any cloud action (Rule #1). |
| Q15 | Verification, Fuzzing & Security Audit Bar | **Open (As Recommended)** | Automated test suite compiling all 20+ templates against hostile fuzz inputs (LaTeX specials, CJK/RTL/emoji, 200-char URLs, 50-item overflow) + Firestore Rules security audit (score >= 4) + share-link/visibility redaction leak tests + live browser E2E smoke test on the deployed Cloud Run URL. |

---

## Summary of Outcomes

### Explicit User Decisions (Rule #1 + 7 Locked)
1. **Rule #1 (Safety Guardrail):** Starter Tier Antigravity Apps GCP project ONLY; zero cost; never touch any other GCP project.
2. **Q2 (Redaction Architecture):** Server-filtered Cloud Run API for all cross-user & share-link views; owner-only raw documents locked in Firestore Rules.
3. **Q3 (Git-Like Versioning):** Master (`main`) + named branches with commit snapshots, visual section/item diffs, and selective pull from `main`.
4. **Q5 (BYOK Key Storage):** Session-only in memory by default + opt-in passphrase-encrypted `localStorage` (WebCrypto AES-GCM).
5. **Q10 (Share-Link Auth):** **Google Sign-In required for both viewing and commenting on shared links.**
6. **Q12 (Academic & Multilingual):** Full academic schema (publications + BibTeX import, grants, teaching, talks, patents, service, advising) + per-branch locale & auto CJK fonts.
7. **Q13 (Template Portfolio):** 10 distinct layout archetypes mirrored across both Typst & LaTeX (20 predefined templates total).
8. **Q14 (`.cloud.run` Subdomain):** Check `vibefolio.cloud.run` and suggest alternatives if taken; wait for user confirmation before mapping.

### Open Items — Proceeding As Recommended (8 Open)
- **Q1:** Dual WASM engine (Typst native CJK; LaTeX `pdftex` for Latin + lazy `xetex` for CJK/Unicode).
- **Q4:** React + TypeScript + Vite SPA + lightweight Node (Express/Hono) server in one Cloud Run container.
- **Q6:** Provenance links to master profile IDs + inline "Unsupported Claim" warnings + mandatory diff approval.
- **Q7:** Dual-mode custom templates (visual Design Token customizer + raw Typst/LaTeX editor with TeX sanitizer & community gallery).
- **Q8:** Instant interactive Studio Playground with sample multilingual resume (sign in on first save/share).
- **Q9:** Section + item + sensitive-field visibility; blind-review deterministic placeholders (`[Candidate]`, `[Org A]`) + optional org masking.
- **Q11:** Full optional ATProto bridge (ATProto OAuth + DPoP, `client-metadata.json`, Bluesky mutuals circle sync, opt-in PDS publishing via `app.vibefolio.*` Lexicons).
- **Q15:** Full verification suite (hostile fuzzing across all 20+ templates + Firestore Rules audit >= 4 + redaction leak tests + live browser E2E smoke test).
