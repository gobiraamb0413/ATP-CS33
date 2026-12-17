# DevConcord (ATP CS-33) — Platform Architecture & Data-Flow Specification

**Document Owner:** Nivethith Arasakumar (Member 2 — Product Owner / Project Lead & Platform Architect)  
**Version:** 1.0 (Phase 1 Implementation Blueprint)

---

## 1. Architectural Principles

1. **Preserve Team Boundaries:** All existing workspaces under `src/team/{gobiraam,ashmiga,saeyon,sarukan}` remain untouched unless a minimal integration bridge is explicitly justified. Member 2's frontend code resides in `src/team/nivethith/`, routing is registered in `src/App.tsx`, shared contracts reside in `src/team/nivethith/contracts/` (or `shared/`), and backend implementation resides in `server/`.
2. **Deterministic Math, Probabilistic Interpretation:** Parsing, type inference, profiling, quality detection, cleaning transforms, join validation, join execution, KPI calculation, variance decomposition, and statistical driver scoring are 100% deterministic TypeScript modules. LLMs never perform arithmetic or invent figures.
3. **Evidence-Locked AI Orchestration:** Every deterministic operation produces immutable `EvidenceRecord` objects (`EVD-*`). The 9-stage LangGraph pipeline passes `EvidenceRecord` references through typed graph state, and Stage 8 deterministically verifies all citations before Stage 9 emits the Business Action Brief.
4. **Zero Client-Side Secret Exposure:** Model provider keys (`OPENROUTER_API_KEY`, etc.) live exclusively in server-side `process.env`, never in `VITE_*` client environment variables, React state, logs, or API responses.

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
  subgraph Client["Frontend SPA (Vite + React 18 + TypeScript — Port 3001)"]
    LP["Landing Page (/)\nsrc/team/nivethith/pages/Home.tsx"]
    WS["RootCause Analytics Studio (/workspace)\nsrc/team/nivethith/pages/Workspace.tsx"]
    AUTH["Operator Session (/auth)\nsrc/team/saeyon/pages/Auth.tsx"]
    DASH["Team Telemetry Showcase (/dashboard)\nsrc/team/gobiraam/pages/Dashboard.tsx"]
    APIC["Typed API Client\nsrc/team/nivethith/services/workspaceApi.ts"]
  end

  subgraph Server["Backend API & Intelligence Runtime (Node.js + Express + TypeScript — Port 8000)"]
    REST["REST API Layer (/api/v1/*)\nZod Request/Response Validation & Error Middleware"]
    
    subgraph Deterministic["Deterministic Data & Analytics Engine (server/engine/)"]
      ING["CSV & XLSX Parser\n(papaparse + xlsx/exceljs)"]
      PROF["Column Profiler &\nQuality Issue Detector"]
      CLEAN["Controlled Cleaning Engine\n(Diff Preview + Versioned Apply)"]
      JOIN["Field Mapper &\nJoin Validator / Executor"]
      KPI["Deterministic KPI, Variance &\nDriver Attribution Engine"]
      EVD["Immutable Evidence Ledger\nBuilder (EVD-* Records)"]
    end

    subgraph Orchestration["Multi-Agent RootCause Runtime (server/orchestration/)"]
      LG["LangGraph StateGraph\n(9 Explicit Stages / 6 Typed Agents)"]
      TOOLS["MCP-Compatible Sandboxed\nRead-Only Tool Registry"]
      VER["Deterministic Claim-to-Evidence\nVerification Gate (Stage 8)"]
      BRIEF["Business Action Brief\nSynthesizer & Exporter (MD/JSON/HTML)"]
      LLM["Replaceable Model Provider Adapter\n(OpenRouter / OpenAI-Compatible / Deterministic Fallback)"]
    end

    STORE["Local File-Backed Persistence (server/storage/ -> .data/)\nDatasets, Versions, Cleaning Logs, Joins, Runs, Briefs"]
  end

  EXT["External LLM Endpoint\nOpenRouter API (https://openrouter.ai/api/v1)\nor Local Ollama (http://localhost:11434/v1)"]

  LP --> WS
  LP --> AUTH
  LP --> DASH
  WS --> APIC
  APIC <-->|"JSON / Multipart HTTP"| REST
  REST --> ING
  ING --> PROF
  PROF --> CLEAN
  CLEAN --> JOIN
  JOIN --> KPI
  PROF --> EVD
  CLEAN --> EVD
  JOIN --> EVD
  KPI --> EVD
  REST --> LG
  LG --> TOOLS
  TOOLS --> EVD
  LG --> LLM
  LLM <-->|"HTTPS Bearer (Server-Only)"| EXT
  LG --> VER
  VER --> BRIEF
  ING <--> STORE
  CLEAN <--> STORE
  JOIN <--> STORE
  LG <--> STORE
  BRIEF <--> STORE
```

---

## 3. Directory & Module Layout Plan

```text
c:\Users\Nive\ATP-CS33\
├── .env.example                           # Safe placeholder environment template
├── docs/                                  # Phase 1+ architecture, backlog, API & RootCause specs
│   ├── PRODUCT_BACKLOG.md
│   ├── ARCHITECTURE_AND_DATAFLOW.md
│   ├── ROOTCAUSE_AGENT_SPEC.md
│   ├── API_CONTRACTS_AND_TYPES.md
│   └── IMPLEMENTATION_CHECKLIST_AND_TESTING.md
├── fixtures/                              # Safe synthetic CSV & XLSX datasets for testing & demo
│   ├── saas_accounts_billing.csv
│   └── product_usage_support.xlsx
├── server/                                # Backend API, deterministic engine & LangGraph runtime
│   ├── index.ts                           # Express app bootstrap on PORT (default 8000)
│   ├── app.ts                             # Express app factory (importable directly by Vitest)
│   ├── config/
│   │   └── env.ts                         # Validated server env loading (no secret leakage)
│   ├── storage/
│   │   └── repository.ts                  # Atomic file-backed persistence under gitignored .data/
│   ├── engine/
│   │   ├── parser.ts                      # CSV & XLSX parsing, encoding/sheet/structure validation
│   │   ├── profiler.ts                    # Deterministic column stats & quality issue rules
│   │   ├── cleaner.ts                     # Correction suggestions, dry-run preview & versioned apply
│   │   ├── joiner.ts                      # Field mapping validation, join cardinality & execution
│   │   ├── kpiAnalyzer.ts                 # Reproducible KPIs, period variance, segment & driver math
│   │   └── evidenceBuilder.ts             # Constructs verifiable EVD-* records from calculations
│   ├── orchestration/
│   │   ├── state.ts                       # LangGraph Annotation.Root state & stage schemas
│   │   ├── modelProvider.ts               # OpenRouter / OpenAI-compatible / deterministic adapter
│   │   ├── mcpTools.ts                    # Typed read-only tool adapters exposed to agents
│   │   ├── agents/                        # 6 specialized agent modules with structured prompts/schemas
│   │   ├── claimVerifier.ts               # Stage 8 deterministic + critique verification engine
│   │   ├── rootCauseGraph.ts              # 9-stage LangGraph StateGraph compilation & runner
│   │   └── briefGenerator.ts              # Business Action Brief assembly & MD/JSON/HTML export
│   └── routes/
│       ├── health.ts                      # GET /api/v1/health
│       ├── datasets.ts                    # Upload, preview, profile, quality, clean preview/apply
│       ├── mappingsAndJoins.ts            # Field mapping, join validation/preview, join apply
│       ├── analysis.ts                    # Deterministic KPI & driver analysis runs
│       ├── rootcause.ts                   # 9-stage RootCause execution, status, trace & cancellation
│       ├── briefs.ts                      # Business Action Brief retrieval & export
│       └── demoCompat.ts                  # Backwards-compatible /api/v1/demo/* endpoints
├── shared/
│   └── contracts.ts                       # Single source of truth Zod schemas & TypeScript types
├── src/
│   ├── App.tsx                            # Adds /workspace route alongside /, /auth, /dashboard
│   └── team/
│       ├── nivethith/
│       │   ├── pages/
│       │   │   ├── Home.tsx               # Truthful landing page
│       │   │   └── Workspace.tsx          # End-to-end RootCause Analytics Studio
│       │   ├── components/
│       │   │   ├── ...                    # Existing 14 landing components (bug-fixed & aligned)
│       │   │   └── workspace/             # Modular UI panels: Upload, Profile/Clean, Map/Join, KPI, RootCause, Brief
│       │   └── services/
│       │       └── workspaceApi.ts        # Typed API client matching shared/contracts.ts
│       ├── gobiraam/                      # Protected (untouched unless optional nav link approved)
│       ├── ashmiga/                       # Protected
│       ├── saeyon/                        # Protected
│       └── sarukan/                       # Protected
└── tests/                                 # Automated Vitest unit & API integration tests
```

---

## 4. End-to-End Data Flow & Immutability Model

1. **Ingestion (`Dataset` + `DatasetVersion v1`):**
   - Raw uploaded CSV/XLSX bytes are parsed in memory into normalized tabular rows (`Record<string, CellValue>[]`) and persisted as immutable `DatasetVersion v1` in `.data/datasets/<datasetId>/v1.json`.
   - Deterministic `profiler.ts` computes `DatasetProfile` and `QualityIssue[]` immediately on `v1`, emitting baseline profiling `EvidenceRecord`s (`EVD-PROF-*`).
2. **Controlled Cleaning (`DatasetVersion v1` -> `v2`):**
   - `POST /api/v1/datasets/:id/clean/preview` runs `cleaner.ts` in dry-run mode on the active version, returning `CleaningPreview` (row counts before/after, modified cell count, and up to 15 before/after row diffs) **without writing to storage**.
   - `POST /api/v1/datasets/:id/clean/apply` executes the approved operations, persists `DatasetVersion v(k+1)` alongside a `CleaningAuditEntry`, and re-profiles the new version so users can compare quality scores before and after cleaning.
3. **Field Mapping & Dataset Linking (`JoinedDataset` -> new `Dataset` + `DatasetVersion v1`):**
   - Semantic field mappings attach typed roles (`entity_key`, `timestamp`, `kpi_metric`, `segment`, `usage_metric`, `outcome_metric`) to a dataset version.
   - Joining Dataset A (`v_a`) and Dataset B (`v_b`) runs `joiner.ts` pre-flight validation first (`JoinValidationResult`: cardinality, key overlap %, duplicate keys, null keys, sample preview rows). Upon confirmation, `join/apply` materializes a first-class linked dataset (`sourceType: "joined"`, retaining parent lineage IDs `leftVersionId` and `rightVersionId`).
4. **Deterministic KPI & Variance Analysis (`AnalysisResult` + `EvidenceLedger`):**
   - `kpiAnalyzer.ts` runs against the selected (single or joined) dataset version and semantic mapping:
     - **Global KPI Summary:** Sum, mean, median, min, max, standard deviation, valid row count $n$, null count.
     - **Time-Window Comparison (if `timestamp` mapped):** Splits ordered records into baseline period vs. comparison period (e.g., first half vs. second half or prior month vs. latest month), computing exact absolute delta ($\Delta = V_{\text{curr}} - V_{\text{prev}}$) and relative change ($\Delta\%$).
     - **Segment Contribution Breakdown (if `segment` mapped):** Computes per-segment KPI share, per-segment period delta, and exact percentage contribution to total KPI change.
     - **Usage & Outcome Driver Analysis (if `usage_metric` / `outcome_metric` mapped):** Computes deterministic Pearson $r$ and Spearman rank $\rho$ correlations for numeric drivers, threshold/quartile lift comparisons (e.g., top quartile vs. bottom quartile usage outcome rates), and cohort anomaly flags.
   - Every computed metric produces a uniquely addressable `EvidenceRecord` (`EVD-KPI-001`, `EVD-SEG-002`, `EVD-DRV-003`, etc.) containing exact numbers, formulas, column names, filter predicates, sample sizes, and supporting row samples.
5. **9-Stage RootCause Pipeline (`RootCauseRun`):**
   - Takes `{ datasetVersionId, analysisId, question }` and runs the 9-stage LangGraph `StateGraph`.
   - Stages 1–6 assemble and verify deterministic context, quality lineage, join integrity, KPI shifts, and statistical drivers.
   - Stage 7 invokes the configured LLM provider (OpenRouter) with structured JSON output schema requiring explicit `evidenceRefs: string[]` for every hypothesis.
   - Stage 8 deterministically validates every `evidenceRef` and numeric claim against the `EvidenceLedger`, triggering at most `maxRetries` corrective re-prompts if an invalid citation or ungrounded number is detected, or downgrading unsupported claims to `unverified_caveats`.
   - Stage 9 compiles the verified state into a persisted `BusinessActionBrief`.

---

## 5. External Dependencies, MCP Policy & Local Development Alternatives

| Component | Primary Choice | Local / Zero-Cost Fallback | Security & Boundary Rule |
|---|---|---|---|
| **LLM Routing** | **OpenRouter** (`https://openrouter.ai/api/v1`, configurable model e.g. `google/gemini-2.0-flash-001` or `openai/gpt-4o-mini` or free-tier OpenRouter models) | 1. Any OpenAI-compatible local server (`http://localhost:11434/v1` via Ollama)<br>2. Built-in **Deterministic Evidence-Only Mode** (clearly badged when `OPENROUTER_API_KEY` is unset) | API key read only on server from `.env`; redacted from all logs and health responses. |
| **Orchestration** | **`@langchain/langgraph`** (`StateGraph`) | Runs 100% locally in Node.js with zero external cloud dependency | Typed `Annotation.Root` state; per-stage timeout & bounded retry loop. |
| **Persistence** | Local atomic JSON/dataset repository under `.data/` (gitignored) | Zero external DB required for local start, testing, and demo | Path traversal prevented via UUID validation (`zod.uuid()`); `.data/` added to `.gitignore`. |
| **MCP Integration** | Internal MCP-compatible typed read-only tool adapters (`file_profile_tool`, `join_audit_tool`, `kpi_variance_tool`, `evidence_lookup_tool`) + Antigravity `chrome-devtools` MCP for live browser verification | Zero paid MCP servers required; `supabase_mcp` untouched unless cloud persistence is explicitly requested | Tools enforce read-only access to dataset versions; agents cannot execute arbitrary shell or SQL strings. |
| **Deployment** | Local full-stack (`npm run dev` running Vite `:3001` + API `:8000`) + Vercel-compatible `/api` entry | Works completely offline on localhost | SPA rewrite rules documented for Vercel compatibility. |
