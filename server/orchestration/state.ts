import { Annotation } from "@langchain/langgraph";
import { z } from "zod";
import type {
  AnalysisResult,
  BusinessActionBrief,
  DatasetRecord,
  DatasetVersionMetadata,
  EvidenceRecord,
  SemanticFieldMapping,
  StageExecutionTrace,
} from "../../shared/contracts";

// ============================================================================
// Structured Stage Output Schemas (Agents AG-01 .. AG-06)
// ============================================================================

export const CandidateHypothesisSchema = z.object({
  hypothesisId: z.string().min(1),
  title: z.string().min(3),
  interpretation: z.string().min(10),
  confidenceLevel: z.enum(["high", "medium", "low"]),
  evidenceRefs: z.array(z.string().min(1)).min(1),
  causalCaveat: z.string().min(5),
});

export const CandidateRecommendationSchema = z.object({
  recommendationId: z.string().min(1),
  priority: z.enum(["P1", "P2", "P3"]),
  action: z.string().min(5),
  expectedImpact: z.string().min(5),
  targetSegmentOrMetric: z.string().min(2),
  supportingEvidenceRefs: z.array(z.string().min(1)).min(1),
});

export const HypothesisFormulationOutputSchema = z.object({
  executiveHeadline: z.string().min(10),
  hypotheses: z.array(CandidateHypothesisSchema).min(1).max(6),
  recommendations: z.array(CandidateRecommendationSchema).min(1).max(6),
  limitations: z.array(z.string()).default([]),
});

export type HypothesisFormulationOutput = z.infer<typeof HypothesisFormulationOutputSchema>;
export type CandidateHypothesis = z.infer<typeof CandidateHypothesisSchema>;
export type CandidateRecommendation = z.infer<typeof CandidateRecommendationSchema>;

export interface CritiqueVerdict {
  passed: boolean;
  verifiedHypotheses: CandidateHypothesis[];
  verifiedRecommendations: CandidateRecommendation[];
  rejectedFindings: Array<{
    id: string;
    reason: string;
  }>;
  warnings: string[];
  feedbackForRetry: string | null;
}

// ============================================================================
// LangGraph State Annotation (9-Stage RootCause Pipeline)
// ============================================================================

export const RootCauseAnnotation = Annotation.Root({
  runId: Annotation<string>,
  question: Annotation<string>,
  dataset: Annotation<DatasetRecord>,
  versionMeta: Annotation<DatasetVersionMetadata>,
  mapping: Annotation<SemanticFieldMapping>,

  // Run control & execution status
  status: Annotation<"running" | "succeeded" | "degraded_deterministic" | "failed" | "cancelled">,
  providerMode: Annotation<"openrouter" | "openai_compatible" | "mock" | "deterministic_fallback">,
  modelUsed: Annotation<string>,
  retryCount: Annotation<number>,
  maxRetries: Annotation<number>,
  abortedReason: Annotation<string | null>,

  // Deterministic artifacts & Evidence Ledger
  analysis: Annotation<AnalysisResult | null>,
  evidenceLedger: Annotation<EvidenceRecord[]>,
  hygieneCaveats: Annotation<string[]>,

  // Per-stage AI & Critique outputs
  candidateFormulation: Annotation<HypothesisFormulationOutput | null>,
  critiqueFeedback: Annotation<string | null>,
  critiqueVerdict: Annotation<CritiqueVerdict | null>,
  actionBrief: Annotation<BusinessActionBrief | null>,

  // Full stage observability trace (accumulated in order)
  stageTraces: Annotation<StageExecutionTrace[]>({
    reducer: (curr, update) => [...curr, ...update],
    default: () => [],
  }),
});

export type RootCauseGraphState = typeof RootCauseAnnotation.State;
