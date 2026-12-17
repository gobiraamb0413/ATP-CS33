# DevConcord (ATP CS-33) — Demo Walkthrough, Architecture Decisions & Final M2 Review

**Product Owner / Platform Architect (M2):** Nivethith Arasakumar  
**Scope:** End-to-End Deterministic Data Pipeline, 9-Stage / 6-Agent LangGraph RootCause Diagnostics, Business Action Briefs, Landing Page Truthfulness, and Cross-Team Integration (`/workspace`)

---

## 1. Local Setup & Verification Commands

### Prerequisites
- Node.js 20+ and npm

### Exact Commands
```bash
# 1. Install packages (preserve pinned versions in package-lock.json)
npm install

# 2. Optional: configure environment variables (no real keys committed)
cp .env.example .env
# By default, OPENROUTER_API_KEY is unset and LLM_FALLBACK_MODE=deterministic,
# enabling full 9-stage offline/reproducible evaluation without external API spend.
# To enable live OpenRouter reasoning in Stage 7, set OPENROUTER_API_KEY in .env.

# 3. Start full-stack dev server (Express API :8000 + Vite UI :3001)
npm run dev:full
```

### Verification Commands
```bash
npm run typecheck    # Runs frontend (tsc --noEmit) + server (tsc -p tsconfig.server.json --noEmit)
npm test             # Executes Vitest suite across all 6 test files (40 tests)
npm run build        # Compiles TypeScript + builds Vite production bundle to dist/
```

---

## 2. Repeatable End-to-End Demo Walkthrough (With Expected Outputs)

Once `npm run dev:full` is running, open `http://localhost:3001/workspace` (or click **Open RootCause Studio** from `/` Hero or Navbar).

### Step 1 — Ingest CSV & Multi-Sheet XLSX Fixtures
1. Click **Load SaaS Accounts & Billing (CSV)** to ingest `fixtures/saas_accounts_billing.csv`.
   - **Expected Output:** Dataset loads with **123 rows × 10 columns** (`account_id`, `billing_month`, `plan_tier`, `region`, `mrr_usd`, `net_mrr_change_usd`, `seats_purchased`, `renewal_status`, `csm_owner`, `record_key`).
2. Click **Load Product Usage & Support (XLSX)** to ingest `fixtures/product_usage_support.xlsx` (sheet `Usage_And_Support`; workbook also contains `Data_Dictionary`).
   - **Expected Output:** Dataset loads with **120 rows × 9 columns**. Available sheets include `Usage_And_Support` and `Data_Dictionary`.
3. Select a dataset card to inspect its preview table and metadata.

### Step 2 — Profile Data Quality & Apply Controlled Corrections
1. Switch active dataset to `SaaS Accounts & Billing (Q3–Q4 Sample CSV)`.
   - **Expected Findings (Deterministic):**
     - **3 exact duplicate rows** (`123` rows -> `120` unique records after deduplication)
     - Whitespace/casing defects (e.g., `"enterprise "`, `" north_america "` / uppercase `"NA"` preserved cleanly)
     - Missing values in billing/plan fields & numeric IQR outliers (`net_mrr_change_usd` extreme values)
2. Click **Preview Corrections** to inspect affected row counts and before/after cell diffs without mutating `v1`.
3. Click **Apply Selected Corrections**.
   - **Expected Output:** Creates immutable version **`v2`** (**120 rows × 10 columns**) with an audit trail recording every transformation step and cells modified.

### Step 3 — Semantic Field Mapping & Multi-Dataset Join
1. Select cleaned `SaaS Accounts & Billing (v2)` and review suggested semantic mappings (`entity_key`, `timestamp`, `kpi_metric`, `segment`, `usage`, `outcome`), then click **Save Semantic Mapping**.
2. In the **Join Datasets** section:
   - Left dataset: `SaaS Accounts & Billing (v2)`, key: `record_key`
   - Right dataset: `Product Usage & Support Telemetry` (`v1`), key: `record_key`
   - Join type: `inner`
3. Click **Preview Join**.
   - **Expected Output:** Detects **`1:1` cardinality**, **120 matched keys**, **0% left/right orphans**, and shows preview joined rows.
4. Click **Materialize Linked Dataset**.
   - **Expected Output:** Creates a new linked dataset (`120 rows`, `18 columns`), then save its suggested semantic mapping (with `net_mrr_change_usd` mapped as Primary KPI and `billing_month` as Timestamp).

### Step 4 — Deterministic KPI & Driver Analysis
1. Select the linked dataset + saved mapping and click **Run Deterministic Analysis**.
   - **Expected Measured Outputs (Reproducible):**
     - Primary KPI (`net_mrr_change_usd`, `sum`): **`-13,050`** across **`n = 120`** records
     - Period-over-period comparison (`2026-09` vs `2026-10`): Period delta **`-23,312`** (**`-454.34%`**)
     - Top numeric driver vs `net_mrr_change_usd`: `max_ticket_open_days` (Pearson **`r = -0.8967`**)
     - Structured `EvidenceRecord` entries (`EVD-001`, `EVD-002`, ...) generated for every metric.

### Step 5 — Execute 9-Stage, 6-Agent LangGraph RootCause Pipeline
1. Enter business question: `"Why did Net MRR Change decline from September 2026 to October 2026 across our SaaS cohorts?"`
2. Click **Run 9-Stage RootCause Pipeline**.
   - **Expected Output:**
     - With `OPENROUTER_API_KEY` unset (`deterministic` fallback mode): completes all **9 stages** across **6 agents (`AG-01`..`AG-06`)** with run status **`degraded_deterministic`** and Stage 8 `critiqueSummary.passed === true` (zero fabricated claims).
     - Clicking any stage row inspects its agent, duration, status, inputs, outputs, and cited `EVD-*` IDs.

### Step 6 — Business Action Brief & Exports
1. View the generated **Business Action Brief** separating:
   - **Measured Facts (Deterministic & Verified)** with clickable `[EVD-*]` citations
   - **RootCause Interpretations** with confidence levels & explicit causal caveats
   - **Prioritised Recommendations (`P1`/`P2`/`P3`)**
   - **Limitations, Data Gaps & Disclosures**
2. Click `[EVD-001]` (or any citation badge) to scroll directly to and highlight the corresponding entry in the **Evidence Ledger**.
3. Export via **Download Markdown (.md)**, **Download JSON Audit Bundle (.json)**, or **Print / Save PDF** (`?format=html&inline=1`).

---

## 3. Architecture & Key Design Decisions

| Decision | Summary & Rationale |
|---|---|
| **Unified TypeScript Full-Stack (`PD-02`)** | Built backend in Express 5 + Zod + `@langchain/langgraph` (`server/`) sharing exact schemas in `shared/contracts.ts` with the Vite/React frontend. Eliminates client/server type drift and avoids native Python C-extension issues on Windows. |
| **Non-Destructive Studio Isolation (`PD-01`)** | Mounted M2's live workspace at `/workspace` and updated landing page (`src/team/nivethith/*`) while preserving teammate modules (`/dashboard` Gobiraam, `/auth` Saeyon, Ashmiga, Sarukan) untouched. |
| **Strict Math vs. AI Separation** | All CSV/XLSX parsing (`PapaParse`/`ExcelJS`), profiling, diffs, joins, KPI sums, period deltas, and Pearson correlations run deterministically (`server/engine/*`) into `EVD-*` records. Agents cannot mutate calculated numbers, and Stage 8 (`claimVerifier.ts`) rejects ungrounded claims. |
| **Safe Secret & Provider Handling** | `OPENROUTER_API_KEY` loads strictly server-side via `server/config/env.ts` with token redaction (`redactSecrets`). Supports OpenRouter, any OpenAI-compatible endpoint (e.g., Ollama), and transparent `deterministic_fallback` or `strict` error modes. |
| **Versioned Data Lineage** | Cleaning always emits a new immutable dataset version (`v1 -> v2 -> ...`) with explicit transformation audit entries. |

---

## 4. Acceptance Criteria Verification Matrix (`docs/PRODUCT_BACKLOG.md`)

| Backlog ID | Priority | Requirement Summary | Verification Evidence | Status |
|---|---|---|---|---|
| **BL-01** | Must Have | Express API (`/api/v1`), Zod contracts, `.env.example`, `/health`, `.data/` repo, Vitest | `tests/foundation.test.ts`, `tests/phase8_security_regression.test.ts` | **PASS** |
| **BL-02** | Must Have | Safe CSV & multi-sheet XLSX sample fixtures | `scripts/generateFixtures.ts`, `fixtures/*`, `tests/foundation.test.ts` | **PASS** |
| **BL-03** | Must Have | Real CSV & multi-sheet XLSX upload, size/type/encoding validation, preview | `server/engine/parser.ts`, `tests/phase3_ingestion_quality.test.ts` | **PASS** |
| **BL-04** | Must Have | Deterministic column profiler (types, nulls, duplicates, IQR outliers) | `server/engine/profiler.ts`, `tests/phase3_ingestion_quality.test.ts` | **PASS** |
| **BL-05** | Must Have | Controlled quality corrections with diff preview, `v1->v2`, audit trail | `server/engine/cleaner.ts`, `tests/phase3_ingestion_quality.test.ts` | **PASS** |
| **BL-06** | Must Have | Semantic field mapping with column/type compatibility checks | `server/engine/joiner.ts`, `tests/phase4_mapping_analysis.test.ts` | **PASS** |
| **BL-07** | Must Have | Multi-dataset join validator (`1:1`/`1:N`/`N:1`/`M:N`), preview, materialization | `server/engine/joiner.ts`, `tests/phase4_mapping_analysis.test.ts` | **PASS** |
| **BL-08** | Must Have | Reproducible deterministic KPI, period delta, segment & driver metrics + `EVD-*` | `server/engine/kpiAnalyzer.ts`, `tests/phase4_mapping_analysis.test.ts` | **PASS** |
| **BL-09** | Must Have | Explicit 9-stage LangGraph pipeline across 6 typed agents (`AG-01`..`AG-06`) | `server/orchestration/rootCauseGraph.ts`, `tests/phase5_rootcause_orchestration.test.ts` | **PASS** |
| **BL-10** | Must Have | Replaceable OpenRouter adapter + deterministic fallback / strict failure | `server/orchestration/modelProvider.ts`, `tests/phase5_rootcause_orchestration.test.ts`, `phase8` | **PASS** |
| **BL-11** | Must Have | Stage 8 Claim-to-Evidence validator guarding against hallucinated numbers/IDs | `server/orchestration/claimVerifier.ts`, `tests/phase5_rootcause_orchestration.test.ts` | **PASS** |
| **BL-12** | Must Have | Business Action Brief separating Measured Facts vs. AI Interpretations & Limitations | `server/orchestration/briefGenerator.ts`, `tests/phase6_action_brief.test.ts` | **PASS** |
| **BL-13** | Must Have | Brief preview UI & real `.md`, `.json`, printable HTML/PDF exports | `server/routes/briefs.ts`, `BusinessActionBriefPanel.tsx`, `phase6`, `phase8` | **PASS** |
| **BL-14** | Must Have | Fixed `src/team/nivethith/*` bugs & aligned landing claims with real platform | Phase 7 fixes + live Chrome browser verification | **PASS** |
| **BL-15** | Must Have | Seamless navigation (`/`, `/workspace`, `/auth`, `/dashboard`, `/panel`) preserving teammates | `src/App.tsx`, `git diff` boundary check, `phase8` route check | **PASS** |
| **BL-16** | Should Have | Sheet selector UI for multi-sheet `.xlsx` uploads | `DatasetIngestPanel.tsx`, `server/routes/datasets.ts` | **PASS** |
| **BL-17** | Should Have | Interactive stage inspector in `/workspace` with agent, timings & `EVD-*` refs | `RootCausePipelinePanel.tsx`, Chrome E2E walkthrough | **PASS** |
| **BL-18** | Should Have | Backwards-compatible `/api/v1/demo/*` endpoints (`upload`, `bootstrap`, `chat`, `report/pdf`) | `server/routes/demoCompat.ts`, `tests/foundation.test.ts` | **PASS** |
| **BL-19** | Could Have | Historical runs & brief comparison selector within `/workspace` | `GET /api/v1/rootcause/runs`, `GET /api/v1/briefs` implemented; Step 5–6 list selection supported | **Partial** (side-by-side diff UI not built; run/brief listing implemented) |
| **BL-20** | Should Have | In-flight cancellation endpoint (`POST /api/v1/rootcause/runs/:runId/cancel`) | `AbortController` wired in `server/routes/rootcause.ts` | **Implemented** (route & abort signal wired; not live-cancelled in automated test) |

---

## 5. Known Limitations & Dependency Notes

1. **Live OpenRouter Credential Check:** No live `OPENROUTER_API_KEY` secret exists in `.env` during repository verification. Live OpenRouter HTTP behavior (auth headers, HTTP 429 retry/backoff, secret redaction, JSON response parsing) was verified with mocked `fetch` and mocked `LlmProviderClient` in `tests/phase5_rootcause_orchestration.test.ts`; live cloud inference remains pending a real API key supplied at runtime.
2. **Storage & Memory Bounds:** Persisted datasets, versions, mappings, runs, and briefs use a local JSON/file repository (`.data/`) rather than an external database, capped at `MAX_UPLOAD_MB=25` and `MAX_DATASET_ROWS=100000` per dataset version.
3. **MCP Tool Scope:** Stage agent tooling currently inspects local repository dataset/evidence metadata (`server/orchestration/mcpTools.ts`); external Notion/Supabase MCP servers are not invoked inside the backend runtime.
4. **Pre-existing Code Outside M2 Scope:** Existing files in `src/team/gobiraam/`, `src/team/ashmiga/`, `src/team/sarukan/` contain ~20 pre-existing unused-variable warnings under strict `--noUnusedLocals` and unmounted root duplicate folders (`pages/`, `components/`, `services/`). M2 intentionally left all teammate files unmodified to avoid merge conflicts.
5. **Upstream `npm audit` Advisories:** `npm audit` reports 20 advisories (12 moderate, 5 high, 3 critical) in transitive/dev or major-pinned upstream packages (`vitest@2`/`tinypool`/`esbuild`/`vite@5`, `react-router-dom@6`, `exceljs@4`/`unzipper`/`archiver`, `zod@3`). Note that ExcelJS parses `.xlsx` buffers strictly in-memory (`workbook.xlsx.load(buffer)`) without extracting archive entries to disk, reducing `unzipper` Zip-Slip exposure. Upgrading major versions (`vite@8`, `vitest@5`, `react-router-dom@7`, `zod@4`) requires team-wide coordinated upgrades.
