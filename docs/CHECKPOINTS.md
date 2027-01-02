# VibeFolio — Swarm Collaboration Model & Resumable Checkpoints

> **Purpose:** Single source of truth for multi-agent parallel execution, Git workflow, and checkpoint resumability. If a session is interrupted at any time, a resumed session reads `docs/SPEC.md`, `docs/requirements-interview.md`, and this file, then resumes cleanly from the first unchecked (`[ ]`) checkpoint.

---

## 1. Rule #1 — Non-Negotiable Starter Tier Guardrail

- **Target GCP Project:** `modular-beaker-btpdm` (verified `google/system:managedBy/GCP-SaaS` Starter Tier)
- **Canonical Region:** `asia-southeast1` (`google/system:ai-builder-preferred-region/asia-southeast1`)
- **Firestore Database:** `vibefolio-db` (Enterprise, `--free-tier-limited`)
- **Zero Cost Guarantee:** NEVER switch to or deploy on any other GCP project. NEVER attach billing, upgrade out of Starter Tier, run `gcloud services enable`, or provision paid infrastructure.

---

## 2. Parallel Swarm + Git Collaboration Model

To maximize parallel throughput without merge conflicts or lost work:

1. **Contract-First Waves (Coordinator-Led):**
   - The **Coordinator** owns `main`, shared TypeScript contracts (`src/types/*`), `firebase-blueprint.json`, checkpoint merges, cloud deployments, and pushing to `origin/main`.
   - Before each parallel wave, the Coordinator freezes and commits the shared interfaces/contracts so every worker compiles against the exact same types.
2. **Disjoint Ownership + Isolated Worker Workspaces:**
   - Each Swarm worker is assigned a **disjoint directory slice** (e.g., `src/compilers/typst/` vs `src/compilers/latex/`, `server/` vs `src/ai/`, `src/components/studio/` vs `src/components/social/`) and works in its own `share` workspace (or dedicated feature branch `swarm/<worker>-<cp>`).
   - Workers commit frequently inside their own workspace/branch as they make progress (`feat(<scope>): ...`) and **never** push directly to `main`.
3. **Native Swarm Board Protocol:**
   - Workers receive clear briefs on the Swarm board with: exact files owned, frozen contracts to import, forbidden files (outside their slice), and verification commands (`bun run typecheck` / `bun test`).
   - When a worker finishes (or hits a contract blocker), it posts a concise handoff message to `@coordinator` with its branch/workspace commit SHA, files added/modified, and verification output.
4. **Checkpoint Merge & Push Gates:**
   - After each wave finishes, the Coordinator merges worker branches into `main`, resolves any integration glue (`src/App.tsx`, exports, routes), runs full typecheck + unit tests + build, updates this checklist with the checkpoint commit SHA, commits (`checkpoint(CPx): ...`), and pushes to `origin/main`.
5. **Resumability Protocol:**
   - Check `git log -n 5 --oneline` and the Checkpoint Table below.
   - Any completed (`[x]`) checkpoint is already merged, verified, and pushed to `origin/main`.
   - Resume immediately at the first `[ ]` checkpoint (killing any stale workers from a prior run if needed).

---

## 3. Checkpoint Plan & Live Progress

| Checkpoint | Status | Commit SHA | Scope & Acceptance Criteria | Parallel Workers |
|---|---|---|---|---|
| **CP0** | `[x]` Done | `ad3f1cd` | Verify Starter Tier project (`modular-beaker-btpdm`, `asia-southeast1`), provision Firebase Web App + `vibefolio-db` (`--free-tier-limited`) + Google Sign-In, write `docs/CHECKPOINTS.md` & `firebase-blueprint.json`. | Coordinator |
| **CP1** | `[x]` Done | `c983817` | App scaffold (`package.json`, Vite, Tailwind, TS), frozen contracts (`src/types/*`), Career+Academic schema, JSON Resume & BibTeX importers/exporters, multilingual sample profiles (EN + CJK), TeX/Typst sanitizer, Git-like branching/diff/selective-pull engine + unit tests. | Coordinator |
| **CP2** | `[x]` Done | `1ae3b66` | Client-side WASM compilers + OPFS/IndexedDB CDN cache + **10 Typst templates** + **10 LaTeX templates** (10 distinct archetypes mirrored) + PDF.js preview + 24 unit tests passing. | `typst-engine`, `latex-engine` |
| **CP3** | `[x]` Done | `1ae3b66` | Cloud Run Express server (`server/`), Firebase Admin ID token verification, Field-Level Visibility & Blind-Review Redaction Engine, Google-auth Share-Link APIs, ATProto `client-metadata.json` & XRPC helpers, BYOK browser-direct LLM client + WebCrypto encrypted vault + grounded JD tailoring/parser + 38 unit/API tests passing. | `backend-api`, `ai-byok` |
| **CP4** | `[x]` Done | `e250a23` | Full Studio Playground UI (no login wall), Career+Academic editor, visual diff/merge UI, BYOK AI assistant drawer, Template Designer & Community Gallery, Visibility Matrix & Circles, `/s/:token` Google-auth Share Viewer + live Firestore anchored comments, Follow Directory & ATProto bridge UI. | `studio-ui`, `social-share-ui` |
| **CP5** | `[x]` Done | `e250a23` | Hardened `firestore.rules` scored **5/5 (0 findings)** by independent `firebase-rules-auditor`, passed `eslint`, released to `vibefolio-db`; 158/158 hostile template fuzzing & redaction leak tests passing (224/224 total). | Coordinator + `qa-fuzzer` + `firebase-rules-auditor` |
| **CP6** | `[x]` Done | `4d43883` | Deployed to Cloud Run (`vibefolio` rev `vibefolio-00002-r2v` on Starter Tier `modular-beaker-btpdm`, `asia-southeast1`), mapped `vibefolio.cloud.run`, authorized all Cloud Run URLs + `vibefolio.cloud.run` + `localhost` in Firebase Auth, passed live API & browser E2E smoke test. | Coordinator + `browser` |
| **CP7** | `[x]` Done | `9b085e8` | Hardened typing with canonical Zod schemas (`src/schemas/`), inferred domain types, runtime boundary validation, zero-drift OpenAPI 3.1 (`docs/openapi.json`, `/api/openapi.json`, `/api/docs`), strict `tsconfig` (`noUncheckedIndexedAccess`), repo-wide TypeScript ESLint (`0 errors, 0 warnings`), and 11 OpenAPI contract tests (`bun run check`: 235/235 passing). | Coordinator + `type-fix-core`, `type-fix-ui`, `type-fix-tests` |
| **CP8** | `[x]` Done | `5a433ca` | Scoped SHA-256 Personal Access Tokens (`vf_pat_*`), full programmatic `/api/v1/*` REST API (tokens, branch CRUD/fork/commits/diff/selective-pull, JSON Resume & BibTeX import/export, share links), Developer API UI panel, updated OpenAPI 3.1 (`v1.1.0`), 5/5 audited `firestore.rules` with server-only `apiTokens`, and 243/243 tests passing. | Coordinator + `api-v1-server`, `api-v1-ui`, `firebase-rules-auditor` |
| **CP9** | `[x]` Done | `(this commit)` | Full Swiss Editorial multi-screen UI/UX redesign (`docs/UX-GUIDELINE.md`, `docs/UX-AUDIT.md`, `docs/UX-REDESIGN-PLAN.md` iteratively approved by `ux-critic`): URL-routed screens (`/`, `/editor/:branchId`, `/templates`, `/templates/studio`, `/shares/*`, `/community`, `/settings/*`, `/s/:shareId`), 3-tier progressive disclosure, `G1–G12` verified, `bun run check` green (243/243 tests). | Coordinator + `ux-architect`, `ux-auditor`, `ux-critic`, `ui-shell-hub`, `ui-editor-studio`, `ui-screens-settings` |

---

## 4. Resuming After an Interruption

If this conversation stops mid-checkpoint:
1. Run `git status && git log -n 5 --oneline` in `/home/antigravity/STommydx/VibeFolio`.
2. Read `docs/CHECKPOINTS.md` and `docs/SPEC.md`.
3. Re-verify `modular-beaker-btpdm` Starter Tier tag before any cloud action (Rule #1).
4. Continue from the first `[ ]` checkpoint above.
