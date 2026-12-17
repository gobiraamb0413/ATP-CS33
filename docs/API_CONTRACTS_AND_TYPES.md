# DevConcord (ATP CS-33) — API Contracts & Shared Data Types

**Document Owner:** Nivethith Arasakumar (Member 2 — Product Owner / Project Lead & Platform Architect)  
**Version:** 1.0 (Phase 1 Implementation Blueprint)  
**Base URL (Local Dev):** `http://localhost:8000/api/v1` (configurable via `VITE_API_URL`)

---

## 1. API Design Conventions & Error Envelope

- **Content Types:** `multipart/form-data` for file upload (`POST /api/v1/datasets/upload`); `application/json` for all other endpoints; `text/markdown`, `text/html`, or `application/json` for report downloads.
- **Validation:** Every request body, query parameter, and route parameter is validated with **Zod** (`shared/contracts.ts`).
- **Standard Error Envelope:** All `4xx` and `5xx` responses return a consistent JSON structure:

```json
{
  "error": {
    "code": "INVALID_FILE_FORMAT",
    "message": "Unsupported file type '.pdf'. Upload a valid .csv or .xlsx dataset.",
    "details": { "allowedExtensions": [".csv", ".xlsx"] },
    "requestId": "req_01j..."
  }
}
```

### Standard HTTP Status Codes
- `200 OK` / `201 Created`: Successful synchronous operation.
- `400 Bad Request`: Validation error, malformed CSV/XLSX, empty table, incompatible mapping, or invalid join key.
- `404 Not Found`: Unknown `datasetId`, `versionId`, `runId`, or `briefId`.
- `409 Conflict`: Invalid state transition (e.g., cancelling an already completed run).
- `413 Payload Too Large`: File exceeds `MAX_UPLOAD_MB` or row safety cap.
- `502 Bad Gateway` / `504 Gateway Timeout`: Upstream LLM provider error when fallback mode is disabled.

---

## 2. Core Shared Data Models (`shared/contracts.ts`)

```typescript
export type PrimitiveCell = string | number | boolean | null;
export type InferredColumnType = "number" | "string" | "boolean" | "date" | "mixed" | "empty";

export interface ColumnProfile {
  name: string;
  inferredType: InferredColumnType;
  totalCount: number;
  nonNullCount: number;
  nullCount: number;
  nullPct: number;
  uniqueCount: number;
  duplicateCount: number;
  sampleValues: string[];
  numericStats?: {
    min: number;
    q25: number;
    median: number;
    mean: number;
    q75: number;
    max: number;
    std: number;
    iqr: number;
    iqrOutlierCount: number;
    zeroCount: number;
  };
  topCategories?: Array<{ value: string; count: number; pct: number }>;
}

export type QualityIssueSeverity = "low" | "medium" | "high";
export type QualityIssueType =
  | "missing_values"
  | "duplicate_rows"
  | "duplicate_identifier"
  | "mixed_types"
  | "whitespace_or_casing"
  | "numeric_outliers"
  | "unparseable_dates"
  | "constant_column";

export interface QualityIssue {
  id: string;
  type: QualityIssueType;
  severity: QualityIssueSeverity;
  column: string | null; // null for table-wide issues like exact duplicate rows
  affectedCount: number;
  affectedPct: number;
  description: string;
  suggestedOperations: CleaningOperationSpec[];
}

export type CleaningOperationType =
  | "drop_exact_duplicates"
  | "trim_whitespace"
  | "normalize_case"
  | "impute_numeric_median"
  | "impute_numeric_mean"
  | "impute_categorical_mode"
  | "drop_rows_with_null"
  | "coerce_numeric"
  | "clip_iqr_outliers";

export interface CleaningOperationSpec {
  op: CleaningOperationType;
  column?: string;
  params?: { caseMode?: "lower" | "upper" | "title" };
  rationale: string;
}

export interface SemanticFieldMapping {
  id: string;
  datasetId: string;
  datasetVersionId: string;
  entityKeyColumn?: string;
  timestampColumn?: string;
  primaryKpiColumn: string;
  kpiAggregation: "sum" | "mean" | "median" | "rate";
  segmentColumns: string[];
  usageMetricColumns: string[];
  outcomeMetricColumns: string[];
  createdAt: string;
}

export interface JoinValidationResult {
  compatible: boolean;
  joinType: "inner" | "left";
  leftKey: string;
  rightKey: string;
  cardinality: "1:1" | "1:N" | "N:1" | "M:N" | "empty";
  leftRowCount: number;
  rightRowCount: number;
  leftDistinctKeys: number;
  rightDistinctKeys: number;
  leftNullKeys: number;
  rightNullKeys: number;
  matchedDistinctKeys: number;
  leftMatchPct: number;
  rightMatchPct: number;
  estimatedOutputRows: number;
  warnings: string[];
  errors: string[];
  previewColumns: string[];
  previewRows: Record<string, PrimitiveCell>[];
}

export interface EvidenceRecord {
  evidenceId: string; // e.g. "EVD-KPI-001", "EVD-DRV-002"
  category: "profiling" | "cleaning" | "mapping_join" | "kpi_summary" | "period_variance" | "segment_driver" | "usage_outcome";
  title: string;
  measuredFact: string;
  metricName: string;
  metricValue: number | string;
  unit?: string;
  formulaOrMethod: string;
  sourceDatasetId: string;
  sourceVersionId: string;
  columnsUsed: string[];
  filtersApplied: string[];
  sampleSize: number;
  supportingRows: Record<string, PrimitiveCell>[];
  createdAt: string;
}

export interface BusinessActionBrief {
  briefId: string;
  runId: string;
  generatedAt: string;
  providerMode: "openrouter" | "openai_compatible" | "deterministic_fallback";
  modelUsed: string;
  businessQuestion: string;
  datasetContext: {
    datasetName: string;
    datasetId: string;
    versionNumber: number;
    rowCount: number;
    columnCount: number;
    isJoinedDataset: boolean;
    joinSummary?: string;
    appliedCleaningSteps: number;
  };
  executiveHeadline: string;
  measuredFacts: Array<{
    factId: string;
    statement: string;
    metricSummary: string;
    evidenceRefs: string[];
    columnsReferenced: string[];
  }>;
  aiInterpretations: Array<{
    findingId: string;
    title: string;
    interpretation: string;
    confidenceLevel: "high" | "medium" | "low";
    evidenceRefs: string[];
    causalCaveat: string;
  }>;
  recommendations: Array<{
    recommendationId: string;
    priority: "P1" | "P2" | "P3";
    action: string;
    expectedImpact: string;
    targetSegmentOrMetric: string;
    supportingEvidenceRefs: string[];
  }>;
  limitationsAndDisclosures: string[];
}
```

---

## 3. REST Endpoint Contract Catalogue

### 3.1 Platform Health & Configuration Readiness
- **`GET /api/v1/health`**
  - **Response `200`:**
    ```json
    {
      "status": "ok",
      "service": "devconcord-api",
      "timestamp": "2026-12-16T16:00:00.000Z",
      "storage": { "ready": true },
      "aiProvider": {
        "configured": true,
        "provider": "openrouter",
        "model": "google/gemini-2.0-flash-001",
        "fallbackAvailable": true
      },
      "limits": { "maxUploadMb": 25, "maxRows": 100000 }
    }
    ```

### 3.2 Datasets, Profiling & Controlled Quality Corrections (Phase 3)
- **`GET /api/v1/datasets`** — List uploaded/joined datasets and active versions.
- **`POST /api/v1/datasets/samples/:sampleKey`** — Ingest one of the real bundled fixture files (`saas_accounts_billing` CSV or `product_usage_support` XLSX) through the real parser so evaluators can test with one click or upload custom files.
- **`POST /api/v1/datasets/upload`** — Multipart file upload (`file`: `.csv` or `.xlsx`, optional `sheetName`, optional `name`). Returns `{ dataset, activeVersion, profile, qualityIssues, previewRows, availableSheets }`.
- **`GET /api/v1/datasets/:datasetId`** — Fetch dataset metadata, version history, active `DatasetProfile`, `QualityIssue[]`, cleaning audit history, and paginated row preview (`?version=2&limit=50&offset=0`).
- **`POST /api/v1/datasets/:datasetId/clean/preview`**
  - **Request:** `{ "versionId": "...", "operations": [{ "op": "drop_exact_duplicates" }, { "op": "impute_numeric_median", "column": "monthly_mrr" }] }`
  - **Response `200`:** `{ "rowsBefore": 520, "rowsAfter": 500, "cellsModified": 18, "diffs": [...], "projectedNullReduction": 18 }` (zero mutation).
- **`POST /api/v1/datasets/:datasetId/clean/apply`**
  - **Request:** Same payload as preview.
  - **Response `201`:** `{ "newVersion": {...}, "auditEntries": [...], "updatedProfile": {...}, "remainingIssues": [...] }`.

### 3.3 Semantic Field Mapping, Multi-Dataset Joining & Deterministic KPIs (Phase 4)
- **`POST /api/v1/mappings`** — Validate and save a `SemanticFieldMapping` for a dataset version. Returns compatibility warnings/errors if types conflict.
- **`POST /api/v1/joins/preview`**
  - **Request:** `{ "leftDatasetId": "...", "leftVersionId": "...", "rightDatasetId": "...", "rightVersionId": "...", "leftKey": "account_id", "rightKey": "account_id", "joinType": "left", "rightColumnsToInclude": [...] }`
  - **Response `200`:** `JoinValidationResult` (cardinality, match rates, warnings, sample joined rows).
- **`POST /api/v1/joins/apply`**
  - **Request:** Same as preview + `{ "joinedDatasetName": "Linked SaaS Billing & Usage" }`.
  - **Response `201`:** Materialized `Dataset` (`v1`) + full `DatasetProfile` + `QualityIssue[]`.
- **`POST /api/v1/analysis/run`**
  - **Request:** `{ "datasetId": "...", "versionId": "...", "mappingId": "...", "filters": [...] }`
  - **Response `200`:** Deterministic `AnalysisResult` (KPI summary, period comparison, segment breakdown, usage/outcome drivers, and emitted `EvidenceRecord[]`).

### 3.4 9-Stage RootCause Pipeline & Business Action Briefs (Phases 5 & 6)
- **`POST /api/v1/rootcause/runs`**
  - **Request:** `{ "datasetId": "...", "versionId": "...", "mappingId": "...", "analysisId": "...", "question": "Why did churn spike and net MRR slow down in Q4?" }`
  - **Response `201`:** Full `RootCauseRun` containing all 9 `StageExecutionTrace` objects, verified `EvidenceRecord[]`, critique audit summary, and generated `BusinessActionBrief`.
- **`GET /api/v1/rootcause/runs/:runId`** — Retrieve run status, stage traces, evidence ledger, and brief.
- **`POST /api/v1/rootcause/runs/:runId/cancel`** — Request cancellation of an in-flight run.
- **`GET /api/v1/briefs/:briefId`** — Retrieve structured `BusinessActionBrief`.
- **`GET /api/v1/briefs/:briefId/export?format=md|json|html`** — Download formatted Business Action Brief (`Content-Disposition: attachment`).

### 3.5 Legacy Demo Compatibility Endpoints (`src/team/sarukan/services/api.ts`)
- `GET /api/v1/demo/bootstrap`, `POST /api/v1/demo/upload`, `POST /api/v1/demo/train`, `POST /api/v1/demo/chat`, `GET /api/v1/demo/report/pdf`, `GET /api/v1/jobs/:jobId`:
  - Thin compatibility routes wired to real dataset/health state so existing calls from `Hero.tsx` and `ChatWidget.tsx` no longer fail with network connection errors when the backend server is running.
