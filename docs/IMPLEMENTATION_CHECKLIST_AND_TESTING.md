# DevConcord (ATP CS-33) — Test Strategy & Phase-by-Phase Implementation Checklist

**Document Owner:** Nivethith Arasakumar (Member 2 — Product Owner / Project Lead & Platform Architect)  
**Version:** 1.0 (Phase 1 Implementation Blueprint)

---

## 1. Comprehensive Test & Verification Strategy

All features in Member 2's scope are verified across four testing layers using **Vitest** (unit + API integration), **TypeScript (`tsc --noEmit`)**, **Vite production build (`npm run build`)**, and **Live Browser Walkthrough**:

### 1.1 Epic-by-Epic Test Matrix & Acceptance Verification

| Epic | Automated Unit Tests | Automated API Integration Tests | Edge & Failure Cases Required |
|---|---|---|---|
| **E1: Foundation** | Env config parser (`env.ts`), secret redaction checks, file repository CRUD & UUID path-traversal guard | `GET /api/v1/health` returns `200`, valid schema, zero exposed keys | Missing `.env`, invalid port/timeout values, non-UUID IDs (`../` traversal rejected with `400`) |
| **E2: Ingestion, Profiling & Quality** | CSV parser (UTF-8, BOM, quoted commas/newlines), XLSX parser (single & multi-sheet via `exceljs`), column profiler math (`mean`, `median`, `std`, `IQR`), quality issue rules, cleaner dry-run vs. versioned apply | `POST /datasets/upload` (`.csv` & `.xlsx`), `POST /clean/preview` (asserts `v1` unchanged), `POST /clean/apply` (asserts `v2` created + audit log stored) | Empty file (`0` bytes), header-only file (`0` data rows), unsupported `.pdf`/`.exe`, corrupt binary `.xlsx`, oversized payload (`> MAX_UPLOAD_MB`), all-null column, mixed numeric/text column |
| **E3: Mapping, Joining & KPIs** | Mapping validator, join cardinality classifier (`1:1`, `1:N`, `N:1`, `M:N`), orphan rate calculator, KPI aggregator, period variance ($\Delta$, $\Delta\%$), segment contribution sum $= 100\%$, Pearson/Spearman driver math | `POST /mappings`, `POST /joins/preview`, `POST /joins/apply`, `POST /analysis/run` (asserts identical deterministic outputs across repeated calls) | Non-numeric column mapped as numeric KPI, missing join key column, `0%` matching join keys, duplicate join keys (`M:N` warning), dataset without timestamp, `< 5` rows for correlation (`insufficient_data` returned, never `NaN`) |
| **E4: 9-Stage RootCause & 6 Agents** | Individual stage runners (Stages 1–9), LangGraph state transitions, Stage 8 `claimVerifier.ts` (validates `EVD-*` existence, rejects hallucinated numbers, triggers bounded retry up to `maxRetries`), provider timeout & HTTP 429 retry logic | `POST /rootcause/runs` end-to-end with mock LLM response (including an injected hallucinated claim to prove Stage 8 catches & strips/corrects it) + deterministic fallback mode test when `OPENROUTER_API_KEY` is unset | Missing `OPENROUTER_API_KEY`, simulated OpenRouter `429` / `500` / timeout, LLM returning malformed JSON, LLM citing non-existent `EVD-999` or wrong KPI number, empty dataset abort at Stage 1 |
| **E5: Business Action Brief** | Brief structural validator (Measured Facts vs. AI Interpretations separation, causal-claim guardrail, limitation disclosures), Markdown & HTML exporter consistency | `GET /briefs/:id` and `GET /briefs/:id/export?format=md|json|html` | Failed or insufficient analysis run refuses to generate misleading brief; verifies exported `.md` and `.html` contain exact `EVD-*` citations and limitations |
| **E6: Landing & Cross-Team Integration** | Component render / contract smoke checks | Backwards-compatible `/api/v1/demo/*` health check | Verify `/`, `/workspace`, `/auth`, `/dashboard`, `/panel`, and `/404` render cleanly without console errors or broken links |

---

## 2. Prioritised Phase-by-Phase Implementation Checklist (Phases 2–10)

### Phase 2 — Development Foundation & Safe Integration
- [ ] Verify baseline `npm run build` (`tsc && vite build`) works cleanly.
- [ ] Install only justified, minimal dependencies:
  - Runtime: `express`, `cors`, `multer`, `papaparse`, `exceljs`, `zod`, `dotenv`, `@langchain/langgraph`, `@langchain/core`
  - Dev / Test: `vitest`, `supertest`, `@types/express`, `@types/cors`, `@types/multer`, `@types/papaparse`, `@types/supertest`, `tsx`, `concurrently`
- [ ] Add `.data/` to `.gitignore` and create `.env.example` with safe placeholders only.
- [ ] Implement `shared/contracts.ts` (Zod schemas & shared TS interfaces).
- [ ] Implement `server/config/env.ts`, `server/storage/repository.ts`, `server/routes/health.ts`, `server/app.ts`, and `server/index.ts` (`PORT=8000`).
- [ ] Configure Vite dev proxy (`/api` -> `http://localhost:8000`) and npm scripts (`dev`, `dev:server`, `dev:full`, `test`, `typecheck`, `build`).
- [ ] Generate realistic, privacy-safe synthetic sample datasets under `fixtures/` (`saas_accounts_billing.csv` + `product_usage_support.xlsx` with built-in quality defects, join keys, and a verifiable Q4 churn/MRR root cause).
- [ ] Run foundation unit/integration tests and verify existing routes have zero regressions.

### Phase 3 — Data Ingestion, Profiling & Quality Workflow
- [ ] Implement `server/engine/parser.ts` for CSV and XLSX (sheet discovery + selection + malformed file handling).
- [ ] Implement `server/engine/profiler.ts` for column stats, distributions, and deterministic quality issue detection.
- [ ] Implement `server/engine/cleaner.ts` for suggested fixes, dry-run diff preview, and versioned apply (`v1 -> v2`) with audit trail.
- [ ] Expose `/api/v1/datasets/*` routes (`upload`, `samples/:key`, `:id`, `:id/clean/preview`, `:id/clean/apply`).
- [ ] Build modular `/workspace` Step 1 & Step 2 UI panels in `src/team/nivethith/` connected to real backend endpoints.
- [ ] Write and pass Vitest unit & integration tests covering normal, edge, and malformed CSV/XLSX cases.

### Phase 4 — Data Mapping, Linking & Deterministic Analysis
- [ ] Implement `server/engine/joiner.ts` (semantic field mapping checks, join key & cardinality validator, preview, and materialized join).
- [ ] Implement `server/engine/kpiAnalyzer.ts` & `evidenceBuilder.ts` (reproducible KPI aggregates, period comparison, segment contribution, usage/outcome driver correlations, and `EVD-*` generation).
- [ ] Expose `/api/v1/mappings`, `/api/v1/joins/preview`, `/api/v1/joins/apply`, and `/api/v1/analysis/run`.
- [ ] Build `/workspace` Step 3 (Mapping & Join Preview) & Step 4 (Deterministic KPI & Driver Explorer) UI panels.
- [ ] Write and pass Vitest tests verifying join edge cases and mathematical reproducibility.

### Phase 5 — RootCause Diagnostics & Multi-Agent Orchestration
- [ ] Implement `server/orchestration/modelProvider.ts` (OpenRouter integration via env vars, timeout/retry/rate-limit handling, zero secret leakage, replaceable base URL, and explicit deterministic fallback mode).
- [ ] Implement `server/orchestration/mcpTools.ts` (sandboxed read-only tools for dataset profile, lineage, join audit, KPI variance, and evidence lookup).
- [ ] Implement the 6 typed agents (`AG-01`..`AG-06`), `claimVerifier.ts` (Stage 8 anti-hallucination evidence check), and `rootCauseGraph.ts` (9-stage `@langchain/langgraph` `StateGraph`).
- [ ] Expose `/api/v1/rootcause/runs`, `GET /runs/:id`, and `POST /runs/:id/cancel`.
- [ ] Build `/workspace` Step 5 UI (9-stage pipeline live progress tracker, 6-agent trace inspector, and evidence verification badges).
- [ ] Write and pass unit & full-pipeline integration tests (including hallucination-rejection and API-failure tests).

### Phase 6 — Business Action Brief & User-Facing Results
- [ ] Implement `server/orchestration/briefGenerator.ts` (Business Action Brief assembly separating Measured Facts vs. AI Interpretations & Recommendations + Markdown, JSON, and Printable HTML/PDF exports).
- [ ] Expose `/api/v1/briefs/:id` and `/api/v1/briefs/:id/export`.
- [ ] Build `/workspace` Step 6 UI (Business Action Brief viewer with clickable `[EVD-*]` citations, limitations banner, and export buttons).
- [ ] Write and pass tests for brief truthfulness, evidence links, export parity, and insufficient-data blocking.

### Phase 7 — Landing Page, Product Experience & Integration Review
- [ ] Fix identified bugs in `src/team/nivethith/components/*` (`Hero.tsx` task column ID `"col-1"` & `"evaluation"`, `Footer.tsx` `#hero` target, `Navbar.tsx` links, `Blog.tsx` external Firebase URL).
- [ ] Align all landing page feature claims with actual implemented capabilities and clearly label architectural/roadmap items.
- [ ] Wire landing CTAs and backwards-compatible `/api/v1/demo/*` routes; verify smooth navigation across `/`, `/workspace`, `/auth`, and `/dashboard` without altering teammates' protected files.
- [ ] Execute live browser end-to-end walkthrough.

### Phase 8 — Full Testing, Security & Regression
- [ ] Execute full test suite, strict TypeScript checks, production build, and `npm audit`.
- [ ] Audit upload security, path traversal protection, secret redaction, error boundaries, and teammate module regression.
- [ ] Document any remaining known limitations honestly.

### Phase 9 — Documentation, Demo Readiness & Final Review
- [ ] Update `README.md`, `src/team/nivethith/README.md`, and `docs/*` with exact setup, env vars, architecture, RootCause stages/agents, API reference, and repeatable demo script.
- [ ] Verify every backlog acceptance criterion in an Acceptance-Criteria Verification Matrix.

### Phase 10 — Git Review & Push Preparation
- [ ] Inspect full `git status` and `git diff`, verify zero secrets/build artifacts/unintended edits, and present grouped commit proposals & exact Git commands (waiting for explicit user approval before committing or pushing).
