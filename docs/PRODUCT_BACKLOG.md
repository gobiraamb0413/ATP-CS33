# DevConcord (ATP CS-33) — Product Vision, MVP Journey & Prioritised Product Backlog

**Document Owner:** Nivethith Arasakumar (Member 2 — Product Owner / Project Lead & Platform Architect)  
**Version:** 1.0 (Phase 1 Implementation Blueprint)  
**Project Title:** Unified SaaS Engineering Intelligence & RootCause Diagnostics Platform

---

## 1. Product Vision & Problem Statement

### 1.1 Problem Statement
SaaS engineering, product, and revenue operations teams routinely export operational data as CSV and XLSX files (billing/MRR tables, product usage logs, support ticket exports, and pipeline metrics). Turning those raw exports into trustworthy root-cause answers suffers from four recurring failures:
1. **Silent Data-Quality Defects:** Missing values, duplicate primary keys, inconsistent category labels, unparsed dates, and extreme outliers distort downstream metrics.
2. **Multi-File Join Friction:** Related signals live across separate files (e.g., account subscriptions vs. product usage or support incidents) with unverified join keys and hidden `1:N` or `M:N` row-multiplication bugs.
3. **Opaque or Hallucinated AI Analysis:** Standard one-shot LLM prompts fabricate numerical aggregates and assert unsupported causal claims that cannot be traced back to source rows or deterministic calculations.
4. **Disconnect Between Analytics and Action:** Technical metrics rarely translate into a clear, audited brief distinguishing measured facts from AI interpretations and concrete recommendations.

### 1.2 Product Vision
**DevConcord** bridges deterministic data engineering and multi-agent AI reasoning in a unified file-based diagnostics workflow:
- **Deterministic Computation First:** Every parse, column profile, quality check, data transformation, dataset join, KPI calculation, period/segment variance decomposition, and statistical driver check is executed by deterministic, reproducible code.
- **Traceable Multi-Agent RootCause Intelligence:** A structured **9-stage RootCause pipeline** coordinated across **6 specialized agents** (powered by LangGraph and replaceable OpenRouter LLM routing) plans the investigation, invokes deterministic analysis tools, critiques claims against an immutable **Evidence Ledger**, and prevents unsupported claims.
- **Decision-Ready Output:** Produces an audited **Business Action Brief** that strictly separates **Measured Facts** from **AI Interpretations & Recommendations**, cites exact evidence IDs/columns/filters, and discloses data limitations.

---

## 2. Confirmed End-to-End MVP User Journey

1. **Discover & Launch (`/` -> `/workspace`):** User lands on the DevConcord home page (`/`), reviews accurate platform capabilities, and opens the **RootCause Analytics Studio** (`/workspace`) or existing team dashboard (`/dashboard`).
2. **Ingest Datasets (CSV / XLSX):** User uploads one or more `.csv` or `.xlsx` datasets (or selects a real bundled CSV/XLSX sample dataset that runs through the exact same file parser). Invalid formats, empty files, oversized uploads, or corrupt sheets return clear, actionable validation errors.
3. **Inspect Preview & Column Profiles:** User reviews dataset metadata (row/column counts, sheet selected, encoding), paginated sample rows, column profiles (type, missing count/%, unique count, duplicate count, numeric quantiles/mean/std/outliers, top categories), and deterministic quality findings.
4. **Preview & Apply Controlled Corrections:** System proposes deterministic fixes for detected issues (e.g., drop exact duplicate rows, trim/standardize text, impute missing numeric values with median/mean, drop rows missing required keys, parse dates/numbers). User previews before/after diffs and row-count impact, applies selected fixes to create a versioned dataset (`v2`), and inspects the immutable cleaning audit log.
5. **Map Fields, Link/Join Datasets & Run Deterministic KPIs:**
   - User assigns semantic field roles (`entity_key`, `timestamp`, `kpi_metric`, `segment_dimension`, `usage_metric`, `outcome_metric`).
   - When analyzing two related datasets, user configures a join (`inner` or `left`), inspects deterministic join validation (key compatibility, missing keys, duplicate keys, detected cardinality `1:1`, `1:N`, `N:1`, `M:N`, match rate, and preview rows), and materializes the linked dataset.
   - System computes deterministic KPI summaries, time-window comparisons, segment contribution breakdowns, and usage/outcome driver correlations, recording every output in the **Evidence Ledger**.
6. **Execute 9-Stage, 6-Agent RootCause Diagnostics:** User specifies a business/engineering diagnostic question and runs the 9-stage LangGraph pipeline. UI displays real-time stage status, agent hand-offs, structured stage outputs, evidence references, and clear degraded/error states if the model provider is unconfigured or unavailable.
7. **Review & Export Business Action Brief:** User inspects the generated Business Action Brief (Question & Context, Measured Facts with `[EVD-*]` citations, AI Interpretations, Actionable Recommendations, Limitations/Caveats) and exports a consistent Markdown (`.md`), JSON Audit Bundle (`.json`), or Printable HTML/PDF brief.

---

## 3. Definition of Done (DoD) for M2 Scope

A feature or user story in Member 2's scope is **Done** only when all of the following hold:
1. Real execution path works end to end from UI -> HTTP API -> deterministic engine / LangGraph orchestrator -> persisted state -> UI rendering (no `setTimeout` mocks or hardcoded canned strings posing as live results).
2. All numerical outputs come from deterministic functions and are reproducible from identical inputs.
3. Every AI-generated finding or recommendation cites valid `EvidenceRecord` IDs verified against the dataset and deterministic analysis outputs.
4. Input validation and error states (malformed files, bad joins, missing columns, empty datasets, missing API keys, provider timeouts/errors) return structured, user-understandable messages without crashing the server or UI.
5. No secrets, API keys, or credentials appear in code, frontend bundles, logs, or tracked files.
6. TypeScript type-checking (`tsc --noEmit`), automated unit/integration tests (`vitest`), and production build (`npm run build`) pass.
7. Existing team workspaces (`gobiraam`, `ashmiga`, `saeyon`, `sarukan`) remain intact with zero regressions.

---

## 4. Prioritised Product Backlog (MoSCoW)

### Priority Legend
- **MUST HAVE (M):** Non-negotiable for a working, truthful end-to-end MVP fulfilling M2 scope.
- **SHOULD HAVE (S):** High-value workflow enhancements that strengthen usability, observability, and cross-module cohesion.
- **COULD HAVE (C):** Optional polish or extensions once all Must/Should items are verified.

| ID | Epic | Feature / Backlog Item | Priority | Target Phase |
|---|---|---|---|---|
| **BL-01** | E1: Foundation | Backend API runtime (`http://localhost:8000/api/v1`), shared Zod/TS contracts, `.env.example`, health/readiness endpoint, file-backed storage, and Vitest test harness | **Must Have** | Phase 2 |
| **BL-02** | E1: Foundation | Safe, realistic multi-table CSV & XLSX sample datasets (SaaS Subscriptions CSV + Product Usage & Support XLSX with intentional quality issues & KPI shift) | **Must Have** | Phase 2 |
| **BL-03** | E2: Data Ingestion & Quality | Real CSV and XLSX (multi-sheet aware) upload endpoint, size/type/structure validation, and dataset preview API + UI | **Must Have** | Phase 3 |
| **BL-04** | E2: Data Ingestion & Quality | Deterministic column profiler (types, nulls, duplicates, cardinality, numeric distributions/IQR outliers, top categories) | **Must Have** | Phase 3 |
| **BL-05** | E2: Data Ingestion & Quality | Deterministic data-quality detector + controlled correction suggestions, non-destructive diff preview, versioned apply (`v1 -> v2`), and transformation audit log | **Must Have** | Phase 3 |
| **BL-06** | E3: Mapping, Joining & KPIs | Semantic column mapping (`entity_key`, `timestamp`, `kpi_metric`, `segment`, `usage`, `outcome`) with schema compatibility checks | **Must Have** | Phase 4 |
| **BL-07** | E3: Mapping, Joining & KPIs | Multi-dataset join validator (missing/duplicate keys, orphan % check, `1:1`/`1:N`/`N:1`/`M:N` cardinality detection), join preview, and linked dataset materialization | **Must Have** | Phase 4 |
| **BL-08** | E3: Mapping, Joining & KPIs | Deterministic KPI & comparison engine: KPI totals/averages/rates, period-over-period variance, segment contribution, and usage-to-outcome driver correlations | **Must Have** | Phase 4 |
| **BL-09** | E4: RootCause Multi-Agent | Explicit 9-stage LangGraph orchestration across 6 typed agents with traceable state, hand-offs, retries, timeouts, and stage telemetry | **Must Have** | Phase 5 |
| **BL-10** | E4: RootCause Multi-Agent | Replaceable LLM provider adapter (OpenRouter primary via env config, compatible local/OpenAI fallback, plus explicit deterministic-only fallback when unconfigured) | **Must Have** | Phase 5 |
| **BL-11** | E4: RootCause Multi-Agent | Deterministic Claim-to-Evidence Validator (`Stage 8`): verifies `evidenceRefs` and numeric consistency before findings reach final brief | **Must Have** | Phase 5 |
| **BL-12** | E5: Business Action Brief | Business Action Brief generator distinguishing Measured Facts vs. AI Interpretations & Recommendations, with column/calculation citations and disclosed limitations | **Must Have** | Phase 6 |
| **BL-13** | E5: Business Action Brief | Brief preview UI and real exports: Markdown (`.md`), JSON Audit Package (`.json`), and Print-Ready HTML/PDF export | **Must Have** | Phase 6 |
| **BL-14** | E6: Landing & Integration | Fix `src/team/nivethith/*` bugs (`Hero.tsx` task creation, `Footer.tsx` anchor, `Navbar.tsx` links, `Blog.tsx` external fallback) and align all landing claims with working product features | **Must Have** | Phase 7 |
| **BL-15** | E6: Landing & Integration | Seamless navigation integration across `/`, `/workspace` (live M2 studio), `/auth`, and `/dashboard` without modifying protected teammate logic | **Must Have** | Phase 7 |
| **BL-16** | E2: Data Ingestion & Quality | Sheet selector UI when an uploaded `.xlsx` workbook contains multiple worksheets | **Should Have** | Phase 3 |
| **BL-17** | E4: RootCause Multi-Agent | Interactive stage inspector in `/workspace` showing per-stage duration, agent name, tool calls, input summary, output summary, and cited `EVD-*` records | **Should Have** | Phase 5–6 |
| **BL-18** | E1: Foundation | Backwards-compatible `/api/v1/demo/*` endpoints so existing `Hero.tsx` and `ChatWidget.tsx` calls succeed gracefully when backend is running | **Should Have** | Phase 2 / 7 |
| **BL-19** | E5: Business Action Brief | Comparison history of runs within `/workspace` allowing reload of previous dataset/RootCause runs | **Could Have** | Phase 6 |
| **BL-20** | E4: RootCause Multi-Agent | Optional user cancellation endpoint (`POST /api/v1/rootcause/runs/:id/cancel`) for in-flight LLM orchestration runs | **Should Have** | Phase 5 |

---

## 5. Epics, User Stories, Acceptance Criteria & Technical Tasks

### Epic E1 — Platform Foundation & Safe Workspace Integration
- **Story E1-S1:** *As an operator or developer, I want a reliable API server, health check, and documented environment configuration so that the frontend and backend communicate through validated contracts without hardcoded secrets.*
  - **Acceptance Criteria:**
    - `GET /api/v1/health` returns service status, storage health, and configured LLM provider readiness (boolean + provider name + model name, never exposing the key).
    - `.env.example` documents all environment variables (`PORT`, `VITE_API_URL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL`, `MAX_UPLOAD_MB`, `LLM_TIMEOUT_MS`).
    - Existing routes (`/`, `/auth`, `/dashboard`, `/panel`, `*`) compile and render with zero regression.
  - **Technical Tasks:** Configure Express + TypeScript backend entry (`server/index.ts`), shared Zod contracts (`src/team/nivethith/contracts/`), Vite dev proxy / CORS config, file-backed store (`server/storage/`), Vitest config, and synthetic CSV/XLSX test fixtures.

### Epic E2 — Data Ingestion, Profiling & Controlled Quality Workflow
- **Story E2-S1 (CSV & XLSX Ingestion):** *As a data analyst or SaaS product owner, I want to upload CSV and XLSX datasets and immediately see structural metadata and row previews, or receive a clear explanation if a file is malformed.*
  - **Acceptance Criteria:**
    - Valid `.csv` (UTF-8 / BOM / quoted fields) and `.xlsx` (single or multi-sheet) files upload and parse accurately.
    - Empty files, unsupported extensions (e.g., `.exe`, `.pdf`), corrupt binary payloads, headerless tables, and files exceeding `MAX_UPLOAD_MB` are rejected with HTTP 400/413 and specific error codes.
    - Preview returns exact row count, column count, available sheet names, and first $N$ rows faithfully reflecting the file.
- **Story E2-S2 (Column Profiling & Quality Detection):** *As a user, I want every column profiled deterministically and data-quality issues flagged automatically so I know whether my data is trustworthy before running KPI analysis.*
  - **Acceptance Criteria:**
    - Each column reports inferred type (`number`, `string`, `boolean`, `date`, `mixed`, `empty`), non-null count, missing count & %, unique count, sample values, and type-specific stats (numeric: `min`, `max`, `mean`, `median`, `std`, `q25`, `q75`, `iqrOutlierCount`; categorical: top 5 frequencies).
    - Quality detector deterministically flags: missing values (`>0%`), duplicate rows, duplicate candidate IDs, mixed data types in a column, leading/trailing whitespace or inconsistent casing, and extreme IQR outliers ($> Q_3 + 1.5 \times \text{IQR}$ or $< Q_1 - 1.5 \times \text{IQR}$).
- **Story E2-S3 (Previewable & Controlled Data Corrections):** *As a user, I want to preview suggested data corrections before applying them and keep an audit trail of what changed.*
  - **Acceptance Criteria:**
    - Every suggested correction (`drop_exact_duplicates`, `trim_whitespace`, `normalize_case`, `impute_numeric_median`, `impute_numeric_mean`, `impute_categorical_mode`, `drop_rows_with_null`, `coerce_numeric`, `clip_iqr_outliers`) can be previewed first, returning affected row count and sample before/after cell diffs without mutating the dataset.
    - Applying selected corrections produces a new dataset version (`versionNumber + 1`), preserves the original version immutable, and stores an audit log entry recording operation, parameters, rows before/after, and cells modified.

### Epic E3 — Schema Mapping, Multi-Dataset Linking & Deterministic KPI Analysis
- **Story E3-S1 (Field Mapping):** *As a user, I want to map columns to business roles (Entity ID, Timestamp, Primary KPI, Segment Dimension, Product Usage Metric, Customer Outcome Metric) with type validation.*
  - **Acceptance Criteria:**
    - Non-numeric columns mapped as numeric KPIs or unparseable date columns mapped as `timestamp` trigger clear compatibility warnings/errors.
- **Story E3-S2 (Dataset Linking / Joining):** *As a user investigating cross-functional SaaS outcomes, I want to join two related datasets (e.g., accounts/billing CSV + usage/support XLSX) safely after previewing join cardinality and unmatched keys.*
  - **Acceptance Criteria:**
    - Join validator computes left/right key distinct counts, null key counts, matched key count, left/right orphan percentages, and exact cardinality (`1:1`, `1:N`, `N:1`, `M:N`).
    - Rejects incompatible or non-existent join columns and warns explicitly on `M:N` cartesian explosion or low match rates (`< 20%`).
    - Preview shows resulting joined schema, estimated row count, and sample joined rows before materializing the joined dataset.
- **Story E3-S3 (Deterministic KPI & Driver Analysis):** *As a user, I want deterministic KPI summaries, period-over-period comparisons, segment breakdowns, and product-usage/customer-outcome correlations calculated reproducibly.*
  - **Acceptance Criteria:**
    - Running the same dataset + mapping + filter inputs always produces identical KPI values, period deltas (absolute & %), segment contributions, and correlation/group-comparison metrics.
    - Missing or insufficient data (e.g., no timestamp column for time-trend, or `< 5` valid numeric pairs for correlation) cleanly reports `"insufficient_data"` with reason rather than `NaN` or fabricated numbers.
    - Every calculation emits a structured `EvidenceRecord` (`EVD-*`) recording metric name, formula/method, input columns, filters, row count $n$, computed value, and representative sample rows.

### Epic E4 — 9-Stage RootCause Diagnostics & 6-Agent LangGraph Orchestration
- **Story E4-S1 (Traceable 9-Stage Multi-Agent Execution):** *As a user, I want my diagnostic investigation executed through an explicit 9-stage, 6-agent LangGraph pipeline where each stage's inputs, outputs, evidence references, and timing are inspectable.*
  - **Acceptance Criteria:**
    - Pipeline executes Stages 1 through 9 sequentially/conditionally via `@langchain/langgraph` `StateGraph` with Zod-validated stage contracts.
    - Each stage records `stageId`, `stageNumber` (1–9), `stageName`, `agentId`, `status`, `startedAt`, `completedAt`, `durationMs`, `inputSummary`, `output`, `toolCalls`, `evidenceRefs`, and `error` (if any).
- **Story E4-S2 (Evidence Verification & Anti-Hallucination Guardrails):** *As a product owner, I want AI explanations and recommendations validated against deterministic calculations so no agent can invent metrics or override deterministic math.*
  - **Acceptance Criteria:**
    - Agents receive read-only `EvidenceRecord`s from Stages 2–6 and cannot mutate computed KPI or profiling numbers.
    - Stage 8 (`Evidence Critique & Validation Agent`) deterministically checks that every finding references valid `EVD-*` IDs and that cited numbers match the Evidence Ledger; unverified claims are rejected/retried (up to `maxRetries`) or marked as unverified caveats excluded from factual assertions.
- **Story E4-S3 (Replaceable OpenRouter Configuration & Failure Resilience):** *As an operator, I want model routing configured via environment variables (OpenRouter preferred) with timeouts, retries, and safe fallback behaviour when external APIs fail or are unconfigured.*
  - **Acceptance Criteria:**
    - Model settings load from `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_BASE_URL` (or replaceable OpenAI-compatible endpoint).
    - Timeouts, HTTP 429 rate limits, and 5xx provider errors use bounded retries and never crash the server; if no API key is configured or provider fails permanently, the pipeline clearly reports provider status and either returns a structured error or explicitly labeled deterministic-evidence report (never disguising fallback text as live LLM output).

### Epic E5 — Business Action Brief & User-Facing Reports
- **Story E5-S1:** *As a stakeholder, I want a Business Action Brief that clearly separates Measured Facts from AI Interpretations and Recommendations, cites source calculations/columns, discloses limitations, and exports cleanly.*
  - **Acceptance Criteria:**
    - Brief includes: Business Question, Dataset & Lineage Context, Executive Summary, Measured Facts (deterministic metrics + `[EVD-*]` links), RootCause Interpretations (labeled AI inference + confidence/support level), Prioritised Recommendations (tied to findings, avoiding unsupported causal claims), and Explicit Limitations & Missing Data Disclosures.
    - Empty, failed, or insufficient analyses block misleading brief generation and explain what data is missing.
    - Preview matches exported `.md`, `.json`, and printable HTML/PDF view.

### Epic E6 — Landing Page Truthfulness & Cross-Team Integration
- **Story E6-S1:** *As a visitor and evaluator, I want the DevConcord landing page and navigation to work smoothly without dead links and represent only real or honestly labeled platform capabilities.*
  - **Acceptance Criteria:**
    - All bugs in `src/team/nivethith/*` (`Hero.tsx` task column IDs, `Footer.tsx` `#hero` target, `Navbar.tsx` SPA routing, `Blog.tsx` third-party fallback URL) are fixed.
    - Landing page CTAs navigate cleanly to the working RootCause Studio (`/workspace`), `/auth`, and `/dashboard`.
    - Overstated unbuilt claims (e.g., SOC 2 Type II certified, air-gapped VPC, CatBoost/PyTorch/MLflow production cluster) are replaced or clearly labeled as roadmap/architecture concepts while accurately showcasing the real CSV/XLSX -> Quality -> Mapping/Join -> KPI -> 9-Stage LangGraph RootCause -> Business Action Brief platform.

---

## 6. Product Decisions, Assumptions, Dependencies & Risk Register

| ID | Type | Description | Mitigation / Resolution |
|---|---|---|---|
| **PD-01** | Product Decision | Keep existing `/dashboard` (`src/team/gobiraam/*`) intact and mount the live end-to-end M2 application at `/workspace` in `src/App.tsx` (with clear cross-links from Navbar, Hero, and Dashboard). | Zero risk of overwriting Gobiraam, Ashmiga, or Sarukan's components while delivering 100% real end-to-end functionality. |
| **PD-02** | Technical Decision | Use a unified TypeScript/Node.js backend (`server/`, Express 5 + `@langchain/langgraph` + `zod`) serving `http://localhost:8000/api/v1` (and Vercel-compatible API handler). | Matches existing TS/npm repo conventions (Principle 3.11), shares exact TypeScript types across client/server, and avoids Python 3.14.7 Windows C-extension build failures. |
| **PD-03** | Scope Clarification | ML model training (XGBoost/LightGBM/PyTorch) is **out of MVP critical path** unless needed; deterministic statistical & variance decomposition + 9-stage LangGraph RootCause diagnostics + Business Action Brief is the core MVP per Scope 2.C & 2.D. | Keeps calculations fast, deterministic, explainable, and 100% reproducible without black-box fabrication. |
| **DEP-01** | External Dependency | `OPENROUTER_API_KEY` for live cloud LLM calls in Stages 7–9. | Load strictly from server `.env`; support any OpenAI-compatible local endpoint (e.g., Ollama) AND provide a transparent deterministic-evidence fallback mode when no key is set so local evaluation and automated tests always run cleanly. |
| **RSK-01** | Risk | Large CSV/XLSX uploads exhausting Node memory in file-based MVP. | Enforce configurable `MAX_UPLOAD_MB` (default `25 MB`) and row safety guardrails (`100,000` rows max in memory) with clear HTTP 413 error messages. |
| **RSK-02** | Risk | Root duplicate folders (`pages/`, `components/`, `services/`) confusing contributors. | Document active `src/team/*` vs. inactive root folders clearly; do not delete teammate commits unless instructed. |
