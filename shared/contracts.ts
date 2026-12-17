import { z } from "zod";

// ============================================================================
// 1. Common Identifiers, Primitives & Standard API Error Envelope
// ============================================================================

export const SafeIdSchema = z
  .string()
  .min(2)
  .max(96)
  .regex(/^[a-zA-Z0-9_-]+$/, "Identifier must contain only alphanumeric characters, hyphens, or underscores.");

export type PrimitiveCell = string | number | boolean | null;

export const PrimitiveCellSchema: z.ZodType<PrimitiveCell> = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.record(z.unknown()).optional(),
    requestId: z.string(),
  }),
});

export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  version: z.string(),
  timestamp: z.string(),
  storage: z.object({
    ready: z.boolean(),
    engine: z.literal("local-file-repository"),
  }),
  aiProvider: z.object({
    configured: z.boolean(),
    provider: z.enum(["openrouter", "openai_compatible", "mock", "unconfigured"]),
    model: z.string(),
    baseUrlHost: z.string(),
    fallbackMode: z.enum(["deterministic", "strict"]),
  }),
  limits: z.object({
    maxUploadMb: z.number(),
    maxDatasetRows: z.number(),
  }),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

// ============================================================================
// 2. Datasets, Profiling, Quality Issues & Controlled Cleaning (Phase 3)
// ============================================================================

export type InferredColumnType = "number" | "string" | "boolean" | "date" | "mixed" | "empty";

export interface NumericColumnStats {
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
}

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
  numericStats?: NumericColumnStats;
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

export const CleaningOperationTypeSchema = z.enum([
  "drop_exact_duplicates",
  "trim_whitespace",
  "normalize_case",
  "impute_numeric_median",
  "impute_numeric_mean",
  "impute_categorical_mode",
  "drop_rows_with_null",
  "coerce_numeric",
  "clip_iqr_outliers",
]);

export type CleaningOperationType = z.infer<typeof CleaningOperationTypeSchema>;

export const CleaningOperationSpecSchema = z.object({
  op: CleaningOperationTypeSchema,
  column: z.string().min(1).optional(),
  params: z
    .object({
      caseMode: z.enum(["lower", "upper", "title"]).optional(),
    })
    .optional(),
  rationale: z.string().optional(),
});

export type CleaningOperationSpec = z.infer<typeof CleaningOperationSpecSchema>;

export interface QualityIssue {
  id: string;
  type: QualityIssueType;
  severity: QualityIssueSeverity;
  column: string | null;
  affectedCount: number;
  affectedPct: number;
  description: string;
  suggestedOperations: CleaningOperationSpec[];
}

export interface DatasetProfileSummary {
  rowCount: number;
  columnCount: number;
  exactDuplicateRowCount: number;
  totalNullCells: number;
  overallCompletenessPct: number;
  qualityScore: number;
  columns: ColumnProfile[];
  qualityIssues: QualityIssue[];
}

export interface CleaningAuditEntry {
  auditId: string;
  fromVersionNumber: number;
  toVersionNumber: number;
  appliedAt: string;
  operations: CleaningOperationSpec[];
  rowsBefore: number;
  rowsAfter: number;
  cellsModified: number;
  summary: string;
}

export interface DatasetVersionMetadata {
  versionId: string;
  datasetId: string;
  versionNumber: number;
  createdAt: string;
  rowCount: number;
  columnCount: number;
  columnNames: string[];
  sheetName?: string;
  cleaningNotes?: string;
  profile: DatasetProfileSummary;
}

export interface JoinLineageInfo {
  leftDatasetId: string;
  leftVersionId: string;
  rightDatasetId: string;
  rightVersionId: string;
  leftKey: string;
  rightKey: string;
  joinType: "inner" | "left";
  cardinality: "1:1" | "1:N" | "N:1" | "M:N" | "empty";
  leftMatchPct: number;
}

export interface DatasetRecord {
  datasetId: string;
  name: string;
  sourceType: "upload" | "sample" | "joined";
  originalFileName: string;
  fileFormat: "csv" | "xlsx" | "joined";
  availableSheets: string[];
  activeVersionId: string;
  activeVersionNumber: number;
  versions: DatasetVersionMetadata[];
  cleaningHistory: CleaningAuditEntry[];
  joinLineage?: JoinLineageInfo;
  createdAt: string;
  updatedAt: string;
}

export const CleanPreviewRequestSchema = z.object({
  versionId: SafeIdSchema.optional(),
  operations: z.array(CleaningOperationSpecSchema).min(1, "Select at least one cleaning operation."),
});

export type CleanPreviewRequest = z.infer<typeof CleanPreviewRequestSchema>;

export interface CleaningRowDiff {
  rowIndex: number;
  action: "modified" | "dropped";
  before: Record<string, PrimitiveCell>;
  after: Record<string, PrimitiveCell> | null;
  changedColumns: string[];
}

export interface CleaningPreviewResponse {
  datasetId: string;
  versionId: string;
  rowsBefore: number;
  rowsAfter: number;
  rowsDropped: number;
  cellsModified: number;
  projectedQualityScore: number;
  diffs: CleaningRowDiff[];
}

// ============================================================================
// 3. Semantic Mapping, Joining & Deterministic KPI Analysis (Phase 4)
// ============================================================================

export const SemanticFieldMappingInputSchema = z.object({
  datasetId: SafeIdSchema,
  datasetVersionId: SafeIdSchema,
  entityKeyColumn: z.string().min(1).optional(),
  timestampColumn: z.string().min(1).optional(),
  primaryKpiColumn: z.string().min(1, "Primary KPI column is required."),
  kpiAggregation: z.enum(["sum", "mean", "median", "rate"]).default("sum"),
  segmentColumns: z.array(z.string().min(1)).default([]),
  usageMetricColumns: z.array(z.string().min(1)).default([]),
  outcomeMetricColumns: z.array(z.string().min(1)).default([]),
});

export type SemanticFieldMappingInput = z.infer<typeof SemanticFieldMappingInputSchema>;

export interface SemanticFieldMapping extends SemanticFieldMappingInput {
  mappingId: string;
  warnings: string[];
  createdAt: string;
}

export const JoinPreviewRequestSchema = z.object({
  leftDatasetId: SafeIdSchema,
  leftVersionId: SafeIdSchema.optional(),
  rightDatasetId: SafeIdSchema,
  rightVersionId: SafeIdSchema.optional(),
  leftKey: z.string().min(1),
  rightKey: z.string().min(1),
  joinType: z.enum(["inner", "left"]).default("left"),
  rightColumnsToInclude: z.array(z.string().min(1)).optional(),
});

export type JoinPreviewRequest = z.infer<typeof JoinPreviewRequestSchema>;

export const JoinApplyRequestSchema = JoinPreviewRequestSchema.extend({
  joinedDatasetName: z.string().min(2).max(120).optional(),
});

export type JoinApplyRequest = z.infer<typeof JoinApplyRequestSchema>;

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
  evidenceId: string;
  category:
    | "profiling"
    | "cleaning"
    | "mapping_join"
    | "kpi_summary"
    | "period_variance"
    | "segment_driver"
    | "usage_outcome";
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

export interface KpiSummaryMetrics {
  kpiColumn: string;
  aggregation: "sum" | "mean" | "median" | "rate";
  primaryValue: number;
  sum: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  std: number;
  validCount: number;
  nullCount: number;
}

export interface PeriodComparisonMetrics {
  available: boolean;
  reasonIfUnavailable?: string;
  timestampColumn?: string;
  baselineLabel?: string;
  comparisonLabel?: string;
  baselineValue?: number;
  comparisonValue?: number;
  baselineRowCount?: number;
  comparisonRowCount?: number;
  absoluteDelta?: number;
  percentDelta?: number | null;
}

export interface SegmentBreakdownItem {
  segmentColumn: string;
  segmentValue: string;
  rowCount: number;
  kpiValue: number;
  shareOfTotalPct: number;
  baselineValue?: number;
  comparisonValue?: number;
  periodDelta?: number;
  contributionToChangePct?: number | null;
}

export interface DriverAttributionItem {
  driverColumn: string;
  targetColumn: string;
  role: "usage" | "outcome" | "covariate";
  status: "computed" | "insufficient_data";
  reason?: string;
  sampleSize: number;
  pearsonR?: number;
  spearmanRho?: number;
  highGroupMeanTarget?: number;
  lowGroupMeanTarget?: number;
  groupSplitThreshold?: number;
  relativeLiftPct?: number | null;
  direction?: "positive" | "negative" | "neutral";
  strength?: "strong" | "moderate" | "weak";
}

export const AnalysisFilterSchema = z.object({
  column: z.string().min(1),
  op: z.enum(["eq", "neq", "gt", "gte", "lt", "lte"]),
  value: z.union([z.string(), z.number(), z.boolean()]),
});

export type AnalysisFilter = z.infer<typeof AnalysisFilterSchema>;

export const AnalysisRunRequestSchema = z.object({
  datasetId: SafeIdSchema,
  datasetVersionId: SafeIdSchema,
  mappingId: SafeIdSchema,
  filters: z.array(AnalysisFilterSchema).default([]),
});

export type AnalysisRunRequest = z.infer<typeof AnalysisRunRequestSchema>;

export interface AnalysisResult {
  analysisId: string;
  datasetId: string;
  datasetVersionId: string;
  mappingId: string;
  filtersApplied: AnalysisFilter[];
  computedAt: string;
  kpiSummary: KpiSummaryMetrics;
  periodComparison: PeriodComparisonMetrics;
  segmentBreakdowns: SegmentBreakdownItem[];
  driverAttributions: DriverAttributionItem[];
  assumptionsAndLimitations: string[];
  evidenceRecords: EvidenceRecord[];
}

// ============================================================================
// 4. 9-Stage RootCause Pipeline, 6 Agents & Business Action Brief (Phases 5–6)
// ============================================================================

export const OFFICIAL_AGENTS = [
  { id: "AG-01", name: "Supervisor & Planning Agent", role: "Objective Validation, Plan Routing & Budget Guardrails" },
  { id: "AG-02", name: "Data Ingestion & Quality Agent", role: "Schema Profiling, Hygiene Audit & Cleaning Lineage" },
  { id: "AG-03", name: "Schema Mapping & Join Agent", role: "Semantic Field Contracts & Join Cardinality Verification" },
  { id: "AG-04", name: "KPI & Statistical RootCause Agent", role: "Deterministic Variance, Driver Attribution & Hypothesis Formulation" },
  { id: "AG-05", name: "Evidence Critique & Validation Agent", role: "Claim-to-Evidence Verification & Anti-Hallucination Gate" },
  { id: "AG-06", name: "Business Action Brief Agent", role: "Fact-vs-Inference Synthesis, Citations & Actionable Brief" },
] as const;

export type OfficialAgentId = (typeof OFFICIAL_AGENTS)[number]["id"];

export const OFFICIAL_ROOTCAUSE_STAGES = [
  { stageNumber: 1, stageId: "objective_intake", name: "Objective & Context Intake", agentId: "AG-01" },
  { stageNumber: 2, stageId: "profiling_audit", name: "Dataset Profiling & Hygiene Audit", agentId: "AG-02" },
  { stageNumber: 3, stageId: "cleaning_readiness", name: "Cleaning Lineage & Readiness Check", agentId: "AG-02" },
  { stageNumber: 4, stageId: "mapping_join_audit", name: "Semantic Mapping & Join Integrity Audit", agentId: "AG-03" },
  { stageNumber: 5, stageId: "kpi_variance", name: "Deterministic KPI & Variance Decomposition", agentId: "AG-04" },
  { stageNumber: 6, stageId: "driver_attribution", name: "Usage & Outcome Driver Attribution", agentId: "AG-04" },
  { stageNumber: 7, stageId: "hypothesis_formulation", name: "RootCause Hypothesis Formulation", agentId: "AG-04" },
  { stageNumber: 8, stageId: "evidence_critique", name: "Evidence Self-Critique & Claim Validation", agentId: "AG-05" },
  { stageNumber: 9, stageId: "brief_synthesis", name: "Business Action Brief Synthesis", agentId: "AG-06" },
] as const;

export type OfficialStageId = (typeof OFFICIAL_ROOTCAUSE_STAGES)[number]["stageId"];

export interface StageExecutionTrace {
  stageNumber: number;
  stageId: OfficialStageId;
  stageName: string;
  agentId: OfficialAgentId;
  agentName: string;
  status: "pending" | "running" | "succeeded" | "degraded" | "failed" | "skipped";
  startedAt: string;
  completedAt: string;
  durationMs: number;
  inputSummary: string;
  outputSummary: string;
  structuredOutput: Record<string, unknown>;
  toolCalls: string[];
  evidenceRefs: string[];
  errorMessage?: string;
}

export interface BusinessActionBrief {
  briefId: string;
  runId: string;
  generatedAt: string;
  providerMode: "openrouter" | "openai_compatible" | "mock" | "deterministic_fallback";
  modelUsed: string;
  businessQuestion: string;
  datasetContext: {
    datasetName: string;
    datasetId: string;
    versionId: string;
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

export const RootCauseRunRequestSchema = z.object({
  datasetId: SafeIdSchema,
  datasetVersionId: SafeIdSchema,
  mappingId: SafeIdSchema,
  analysisId: SafeIdSchema.optional(),
  question: z.string().min(5, "Provide a clear diagnostic question (at least 5 characters).").max(1000),
});

export type RootCauseRunRequest = z.infer<typeof RootCauseRunRequestSchema>;

export interface RootCauseRunRecord {
  runId: string;
  question: string;
  datasetId: string;
  datasetVersionId: string;
  mappingId: string;
  analysisId: string;
  status: "running" | "succeeded" | "degraded_deterministic" | "failed" | "cancelled";
  providerMode: "openrouter" | "openai_compatible" | "mock" | "deterministic_fallback";
  modelUsed: string;
  retryCount: number;
  startedAt: string;
  completedAt?: string;
  totalDurationMs?: number;
  stageTraces: StageExecutionTrace[];
  evidenceLedger: EvidenceRecord[];
  critiqueSummary?: {
    passed: boolean;
    verifiedClaimCount: number;
    rejectedClaimCount: number;
    notes: string[];
  };
  briefId?: string;
  actionBrief?: BusinessActionBrief;
  errorMessage?: string;
}

// ============================================================================
// 5. Shared AI Copilot & Dashboard Integration Contracts
// ============================================================================

export const AiCopilotRequestSchema = z.object({
  question: z.string().trim().min(1, "Enter a question or prompt.").max(2000),
  datasetId: SafeIdSchema.optional(),
  runId: SafeIdSchema.optional(),
  briefId: SafeIdSchema.optional(),
  contextSurface: z.enum(["chat_widget", "dashboard_copilot", "workspace"]).optional(),
});

export type AiCopilotRequest = z.infer<typeof AiCopilotRequestSchema>;

export interface AiCopilotResponse {
  reply: string;
  providerMode: "openrouter" | "openai_compatible" | "mock" | "deterministic_fallback";
  modelUsed: string;
  groundedIn: {
    datasetCount: number;
    runCount: number;
    briefCount: number;
    activeDatasetName?: string;
    activeRunId?: string;
    activeBriefId?: string;
    evidenceIds: string[];
  };
  generatedAt: string;
}

export interface DashboardOverviewResponse {
  generatedAt: string;
  aiProvider: HealthResponse["aiProvider"];
  storage: HealthResponse["storage"];
  counts: {
    datasets: number;
    runs: number;
    briefs: number;
    evidenceRecords: number;
  };
  datasets: DatasetRecord[];
  runs: RootCauseRunRecord[];
  briefs: BusinessActionBrief[];
}
