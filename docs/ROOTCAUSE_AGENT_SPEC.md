# DevConcord (ATP CS-33) — 9-Stage RootCause Pipeline & 6-Agent Orchestration Specification

**Document Owner:** Nivethith Arasakumar (Member 2 — Product Owner / Project Lead & Platform Architect)  
**Version:** 1.0 (Phase 1 Implementation Blueprint)  
**Status of Official Naming:** **PROPOSED (Grounded Reconciliation of Repository Documents — Seeking Product Owner Approval Before Phase 5 Finalization)**

---

## 1. Grounding in Existing Repository Documents

Phase 0 repository inspection established that no standalone external RootCause specification file was committed to Git, and existing UI components contain two partially divergent drafts:

| Source File in Repository | Documented Stages | Documented Agents | Framing |
|---|---|---|---|
| `src/team/nivethith/components/FAQ.tsx` (L17–23) & `Hero.tsx` (L63–165) | **9 Stages:** 1. Dataset Ingestion, 2. Schema Validation, 3. Automated Cleaning, 4. Feature Engineering, 5. Model Training & Tuning, 6. Metric Evaluation, 7. Explainability & Bias Auditing, 8. Prediction & Risk Scoring *(Hero L139: Validation Agent Self-Critique)*, 9. Executive & Technical Reporting | **6 Agents:** 1. Supervisor Agent, 2. Data Engineering Agent, 3. Data Science Agent, 4. Machine Learning Agent, 5. Explainability Agent, 6. Report Agent *(HowItWorks L86 also mentions Research; Hero L139 mentions Validation)* | AutoML lifecycle |
| `src/team/gobiraam/components/AgentFleetConsole.tsx` (L22–58) & `StartupTelemetrySample.ts` | **5–6 Step Diagnostic Plan:** 1. Schema Contract & Profiling, 2. Statistical Outlier/Drift Test, 3. Correlation & Attribution, 4. Hallucination & Evidence Critique Loop, 5. Human Oversight Gate (HITL), 6. Executive Synthesis & Remediation Report | **5 Workers (+ HITL Gate):** 1. Supervisor Agent, 2. Inspection & Profiling Agent, 3. Statistical Analysis Specialist, 4. Critique & Quality Controller, 5. Synthesis & Report Agent | Root-Cause Analysis (RCA) & Diagnostics |
| `README.md` (L28–38) & M2 Master Implementation Brief (Section 2.C–2.D) | **File-based Data Analysis + 9-Stage RootCause Pipeline:** CSV/XLSX Upload -> Profiling & Quality -> Controlled Cleaning -> Field Mapping & Joining -> Deterministic KPI & Usage/Outcome Investigation -> Evidence Verification -> Business Action Brief | **6 Agents** coordinated via **LangGraph** with replaceable **OpenRouter** model routing and traceable evidence validation | Unified SaaS Engineering Intelligence & RootCause Diagnostics |

> **IMPORTANT — Naming Governance Note:**  
> Because the exact 9 RootCause stage titles and 6 agent titles differ between `FAQ.tsx` (AutoML framing) and `AgentFleetConsole.tsx` (5-agent RCA framing), the unified taxonomy below is explicitly marked **[PROPOSED]** per Phase 1 Task 5. It preserves the established roles from both files while aligning 1:1 with the agreed CSV/XLSX -> Quality -> Mapping/Join -> Deterministic KPI/RootCause -> Business Action Brief workflow.

---

## 2. Proposed 6-Agent Roster & Responsibilities `[PROPOSED]`

| Agent ID | Proposed Official Name | Repo Lineage | Core Responsibility | Uses LLM? | Allowed Tools |
|---|---|---|---|---|---|
| `AG-01` | **Supervisor & Planning Agent** | `FAQ.tsx` + `AgentFleetConsole.tsx` (*Supervisor Agent*) | Validates business question, dataset readiness, and mapping context; builds bounded execution plan; enforces timeouts, retry budgets, and stage transitions. | Optional (plan framing) + Deterministic routing | `inspect_workspace_context` |
| `AG-02` | **Data Ingestion & Quality Agent** | `FAQ.tsx` (*Data Engineering*) + `AgentFleetConsole.tsx` (*Inspection & Profiling*) | Audits CSV/XLSX ingestion metadata, column profiles, missingness, duplicates, outliers, and applied cleaning lineage (`v1 -> vk`) to surface data-hygiene caveats. | Deterministic primary (+ optional summary) | `read_dataset_profile`, `read_cleaning_lineage` |
| `AG-03` | **Schema Mapping & Join Agent** | Reconciles multi-dataset mapping/linking scope (`README.md` + M2 Scope 2.D) | Verifies semantic column mappings (`entity_key`, `timestamp`, `kpi_metric`, `segment`, `usage_metric`, `outcome_metric`) and audits multi-dataset join cardinality, orphan rates, and coverage risks. | Deterministic | `read_mapping_contract`, `audit_join_integrity` |
| `AG-04` | **KPI & Statistical RootCause Agent** | `FAQ.tsx` (*Data Science / Explainability*) + `AgentFleetConsole.tsx` (*Statistical Analysis Specialist*) | Executes deterministic KPI summaries, time-period variance decomposition, segment contributions, and usage/outcome driver attribution; then formulates structured candidate root-cause hypotheses strictly citing emitted `EVD-*` IDs. | Deterministic tools (Stages 5–6) + LLM interpretation (Stage 7) | `compute_kpi_variance`, `compute_driver_attribution`, `query_evidence_ledger` |
| `AG-05` | **Evidence Critique & Validation Agent** | `Hero.tsx` Stage 8 (*Validation Agent Self-Critique*) + `AgentFleetConsole.tsx` (*Critique & Quality Controller*) | Cross-checks every candidate hypothesis, recommendation, and cited metric against raw `EvidenceRecord` entries; blocks fabricated numbers, flags correlation-vs-causation overreach, and triggers bounded Stage 7 retry if citations fail. | Deterministic Rule Engine + Optional LLM Adversarial Critique | `verify_claim_citations`, `check_sample_sufficiency` |
| `AG-06` | **Business Action Brief Agent** | `FAQ.tsx` (*Report Agent*) + `AgentFleetConsole.tsx` (*Synthesis & Report Agent*) | Compiles verified findings into the structured **Business Action Brief**, separating **Measured Facts** from **AI Interpretations** and **Actionable Recommendations**, with column/filter citations and explicit limitations. | LLM synthesis constrained by verified JSON schema (+ deterministic template fallback) | `query_evidence_ledger`, `compile_action_brief` |

---

## 3. Proposed 9-Stage RootCause Pipeline `[PROPOSED]`

```mermaid
flowchart TD
  S1["Stage 1: Objective & Context Intake\n(AG-01 Supervisor & Planning Agent)"]
  S2["Stage 2: Dataset Profiling & Hygiene Audit\n(AG-02 Data Ingestion & Quality Agent)"]
  S3["Stage 3: Cleaning Lineage & Readiness Check\n(AG-02 Data Ingestion & Quality Agent)"]
  S4["Stage 4: Semantic Mapping & Join Integrity Audit\n(AG-03 Schema Mapping & Join Agent)"]
  S5["Stage 5: Deterministic KPI & Variance Decomposition\n(AG-04 KPI & Statistical RootCause Agent)"]
  S6["Stage 6: Usage & Outcome Driver Attribution\n(AG-04 KPI & Statistical RootCause Agent)"]
  S7["Stage 7: RootCause Hypothesis Formulation\n(AG-04 KPI & Statistical RootCause Agent — OpenRouter LLM)"]
  S8["Stage 8: Evidence Self-Critique & Claim Validation\n(AG-05 Evidence Critique & Validation Agent)"]
  S9["Stage 9: Business Action Brief Synthesis\n(AG-06 Business Action Brief Agent)"]
  FAIL["Controlled Failure / Insufficient Data Exit\n(Structured Diagnostics + Partial Trace Preserved)"]

  S1 -->|Valid Context| S2
  S1 -->|Invalid / Empty Dataset| FAIL
  S2 --> S3
  S3 --> S4
  S4 -->|Valid Mapping| S5
  S4 -->|Incompatible KPI Schema| FAIL
  S5 --> S6
  S6 --> S7
  S7 --> S8
  S8 -->|"Critique Failed & retryCount < maxRetries"| S7
  S8 -->|"Verified (or Unverified Claims Downgraded to Caveats)"| S9
```

### Detailed Stage Specifications

| Stage # | Stage ID | Proposed Stage Name | Owning Agent | Required Inputs | Deterministic / AI Actions | Output Schema Artifact | Failure / Edge Handling |
|---|---|---|---|---|---|---|---|
| **1** | `objective_intake` | **Objective & Context Intake** | `AG-01` Supervisor & Planning Agent | `question`, `datasetVersionId`, `mappingId`, `runConfig` | Validates question non-empty, confirms dataset version exists and has `rowCount > 0`, resolves execution plan and timeout/retry limits. | `IntakePlanArtifact` | Aborts cleanly with `EMPTY_DATASET` or `MISSING_DATASET` before wasting compute/tokens. |
| **2** | `profiling_audit` | **Dataset Profiling & Hygiene Audit** | `AG-02` Data Ingestion & Quality Agent | `DatasetVersion`, `DatasetProfile`, `QualityIssue[]` | Summarizes column types, missingness rates, duplicate counts, and unresolved high-severity quality warnings; emits `EVD-PROF-*`. | `HygieneAuditArtifact` | Records unresolved quality issues as mandatory report caveats rather than silently hiding them. |
| **3** | `cleaning_readiness` | **Cleaning Lineage & Readiness Check** | `AG-02` Data Ingestion & Quality Agent | `CleaningAuditEntry[]`, `DatasetProfile` | Audits how many rows/cells were imputed, trimmed, deduplicated, or dropped across versions (`v1 -> vk`); emits `EVD-CLN-*`. | `CleaningReadinessArtifact` | If `>50%` of rows were dropped during cleaning, attaches a high-visibility sample-attrition warning. |
| **4** | `mapping_join_audit` | **Semantic Mapping & Join Integrity Audit** | `AG-03` Schema Mapping & Join Agent | `FieldMapping`, optional `JoinLineage` | Verifies primary KPI column is numeric, checks optional timestamp/segment/usage/outcome bindings, and records join match % and cardinality (`1:1`, `1:N`, etc.); emits `EVD-MAP-*` / `EVD-JOIN-*`. | `MappingIntegrityArtifact` | Rejects non-numeric KPI target with `INVALID_KPI_MAPPING`; flags orphan join keys (`>10%`) as explicit limitations. |
| **5** | `kpi_variance` | **Deterministic KPI & Variance Decomposition** | `AG-04` KPI & Statistical RootCause Agent | Tabular rows + validated `FieldMapping` | Deterministically computes overall KPI aggregates (`sum`, `mean`, `median`, `std`, `iqr`), period-over-period change ($\Delta$, $\Delta\%$), and segment contribution breakdown; emits `EVD-KPI-*` & `EVD-SEG-*`. | `KpiVarianceArtifact` | If no `timestamp` column is mapped, skips temporal split cleanly and performs cross-sectional segment decomposition only. |
| **6** | `driver_attribution` | **Usage & Outcome Driver Attribution** | `AG-04` KPI & Statistical RootCause Agent | Tabular rows + `usage_metric` / `outcome_metric` / numeric columns | Deterministically computes Pearson $r$, Spearman rank $\rho$, high-vs-low group comparisons (median/quartile split lift), and anomaly cohorts; emits `EVD-DRV-*`. | `DriverAttributionArtifact` | Columns with `< 5` valid paired observations or zero variance are skipped with `"insufficient_variance"` metadata (never `NaN`). |
| **7** | `hypothesis_formulation` | **RootCause Hypothesis Formulation** | `AG-04` KPI & Statistical RootCause Agent | `question`, Stages 2–6 artifacts, read-only `EvidenceRecord[]`, optional `critiqueFeedback` | Calls configured LLM provider (OpenRouter) with strict JSON schema to interpret the top root causes and candidate recommendations. Every hypothesis **must** declare `evidenceRefs: ["EVD-..."]` and `ExactMeasuredValuesUsed`. | `CandidateHypothesesArtifact` | On LLM timeout/429/5xx: bounded exponential backoff. If no API key or provider offline: switches transparently to `deterministic_fallback` summary with explicit status badge. |
| **8** | `evidence_critique` | **Evidence Self-Critique & Claim Validation** | `AG-05` Evidence Critique & Validation Agent | `CandidateHypothesesArtifact`, immutable `EvidenceRecord[]` | **Rule 1:** Every `evidenceRef` must exist in `EvidenceLedger`.<br>**Rule 2:** Any numeric metric quoted in a claim must match an `EvidenceRecord` value within rounding tolerance (`0.05`).<br>**Rule 3:** Correlation claims cannot assert unproven causation (`"caused by"` without experimental control is rewritten/flagged as `"strongly associated with"`). | `CritiqueVerdictArtifact` (`passed`, `verifiedClaims`, `rejectedClaims`, `feedback`) | If validation fails and `retryCount < maxRetries` (default `2`), loops back to Stage 7 with specific correction feedback. After `maxRetries`, strips rejected claims and passes only verified claims + disclosed caveats to Stage 9. |
| **9** | `brief_synthesis` | **Business Action Brief Synthesis** | `AG-06` Business Action Brief Agent | Verified claims, `EvidenceRecord[]`, hygiene/join caveats, `question` | Synthesizes the final `BusinessActionBrief` with strict structural separation between **Measured Facts**, **AI Interpretations**, **Prioritised Recommendations**, and **Limitations & Data Gaps**. | `BusinessActionBrief` | Guarantees zero empty/misleading briefs: if 0 verified claims exist, outputs an honest diagnostic limitation report detailing why data was insufficient. |

---

## 4. LangGraph State Schema & Controlled Hand-Offs

The LangGraph `StateGraph` (`server/orchestration/state.ts`) maintains a typed state object across all 9 nodes:

```typescript
export interface RootCauseGraphState {
  runId: string;
  question: string;
  datasetId: string;
  datasetVersionId: string;
  mappingId: string;
  config: {
    provider: "openrouter" | "openai_compatible" | "deterministic_fallback";
    model: string;
    timeoutMs: number;
    maxRetries: number;
  };
  currentStage: number; // 1..9
  status: "running" | "succeeded" | "degraded_deterministic" | "failed" | "cancelled";
  cancelRequested: boolean;
  retryCount: number;

  // Immutable deterministic inputs & accumulated Evidence Ledger
  evidenceLedger: EvidenceRecord[];

  // Per-stage structured outputs
  intakePlan?: IntakePlanArtifact;
  hygieneAudit?: HygieneAuditArtifact;
  cleaningReadiness?: CleaningReadinessArtifact;
  mappingIntegrity?: MappingIntegrityArtifact;
  kpiVariance?: KpiVarianceArtifact;
  driverAttribution?: DriverAttributionArtifact;
  candidateHypotheses?: CandidateHypothesesArtifact;
  critiqueVerdict?: CritiqueVerdictArtifact;
  actionBrief?: BusinessActionBrief;

  // Full observability trace
  stageTraces: StageExecutionTrace[];
  errors: Array<{ stageNumber: number; code: string; message: string; recoverable: boolean }>;
}
```

---

## 5. Security, Observability & MCP Tool Governance

1. **Read-Only Sandboxed Tools:** Agents only invoke registered TypeScript tool adapters (`mcpTools.ts`) bound to the specific `datasetVersionId` of the run. No dynamic `eval()`, arbitrary SQL execution, or arbitrary filesystem path access is permitted.
2. **Secret Redaction:** `modelProvider.ts` reads `process.env.OPENROUTER_API_KEY` internally when constructing the `Authorization: Bearer ...` HTTP header. Neither `StageExecutionTrace`, error messages, nor logs ever serialize HTTP headers or environment objects.
3. **Traceability:** Every `StageExecutionTrace` logs wall-clock timestamps, latency (`durationMs`), agent ID, tool calls executed, token usage (when returned by OpenRouter), and exact `EVD-*` IDs produced or cited.
