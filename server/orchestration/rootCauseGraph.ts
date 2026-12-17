import crypto from "crypto";
import { END, START, StateGraph } from "@langchain/langgraph";
import {
  AnalysisResult,
  DatasetRecord,
  DatasetVersionMetadata,
  OFFICIAL_AGENTS,
  OFFICIAL_ROOTCAUSE_STAGES,
  OfficialAgentId,
  OfficialStageId,
  PrimitiveCell,
  RootCauseRunRecord,
  SemanticFieldMapping,
  StageExecutionTrace,
} from "../../shared/contracts";
import type { ServerConfig } from "../config/env";
import { redactSecrets } from "../config/env";
import { AppError } from "../utils/errors";
import { logEvent } from "../utils/logger";
import { buildBusinessActionBrief } from "./briefGenerator";
import { verifyCandidateClaims } from "./claimVerifier";
import { ScopedMcpToolkit } from "./mcpTools";
import { createLlmProviderClient, LlmProviderClient } from "./modelProvider";
import {
  HypothesisFormulationOutput,
  HypothesisFormulationOutputSchema,
  RootCauseAnnotation,
  RootCauseGraphState,
} from "./state";

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

function getAgentMeta(agentId: OfficialAgentId) {
  return OFFICIAL_AGENTS.find((a) => a.id === agentId)!;
}

function getStageMeta(stageId: OfficialStageId) {
  return OFFICIAL_ROOTCAUSE_STAGES.find((s) => s.stageId === stageId)!;
}

function buildTrace(params: {
  stageId: OfficialStageId;
  status: StageExecutionTrace["status"];
  startedAtMs: number;
  inputSummary: string;
  outputSummary: string;
  structuredOutput: Record<string, unknown>;
  toolCalls: string[];
  evidenceRefs: string[];
  errorMessage?: string;
}): StageExecutionTrace {
  const stageMeta = getStageMeta(params.stageId);
  const agentMeta = getAgentMeta(stageMeta.agentId);
  const completedAtMs = Date.now();

  return {
    stageNumber: stageMeta.stageNumber,
    stageId: stageMeta.stageId,
    stageName: stageMeta.name,
    agentId: agentMeta.id,
    agentName: agentMeta.name,
    status: params.status,
    startedAt: new Date(params.startedAtMs).toISOString(),
    completedAt: new Date(completedAtMs).toISOString(),
    durationMs: Math.max(0, completedAtMs - params.startedAtMs),
    inputSummary: params.inputSummary,
    outputSummary: params.outputSummary,
    structuredOutput: params.structuredOutput,
    toolCalls: params.toolCalls,
    evidenceRefs: params.evidenceRefs,
    errorMessage: params.errorMessage,
  };
}

/**
 * Deterministic fallback synthesis used strictly when OPENROUTER_API_KEY is unconfigured
 * or when fallbackMode="deterministic" handles a transient upstream LLM failure.
 * Every statement and number is lifted verbatim from verified EvidenceRecords.
 */
export function buildDeterministicFallbackFormulation(
  question: string,
  dataset: DatasetRecord,
  analysis: AnalysisResult
): HypothesisFormulationOutput {
  const evidence = analysis.evidenceRecords;
  const perEvd = evidence.find((e) => e.evidenceId === "EVD-PER-001");
  const kpiEvd = evidence.find((e) => e.evidenceId === "EVD-KPI-001");
  const segEvds = evidence.filter((e) => e.category === "segment_driver");
  const drvEvds = evidence.filter((e) => e.category === "usage_outcome");

  const hypotheses: HypothesisFormulationOutput["hypotheses"] = [];
  const recommendations: HypothesisFormulationOutput["recommendations"] = [];

  if (perEvd && analysis.periodComparison.available) {
    const pc = analysis.periodComparison;
    hypotheses.push({
      hypothesisId: "HYP-01",
      title: `Observed ${analysis.kpiSummary.kpiColumn} shift between ${pc.baselineLabel} and ${pc.comparisonLabel}`,
      interpretation: `Measured ${analysis.kpiSummary.aggregation}(${analysis.kpiSummary.kpiColumn}) moved from ${pc.baselineValue} in ${pc.baselineLabel} to ${pc.comparisonValue} in ${pc.comparisonLabel} (delta ${pc.absoluteDelta}). This shift represents the primary temporal variance relevant to: "${question}".`,
      confidenceLevel: "high",
      evidenceRefs: [perEvd.evidenceId],
      causalCaveat: "Temporal comparison reflects observed period-over-period change before controlling for external seasonality.",
    });
  } else if (kpiEvd) {
    hypotheses.push({
      hypothesisId: "HYP-01",
      title: `Baseline ${analysis.kpiSummary.kpiColumn} distribution across ${analysis.kpiSummary.validCount} records`,
      interpretation: `Deterministic aggregation shows ${analysis.kpiSummary.aggregation}(${analysis.kpiSummary.kpiColumn}) = ${analysis.kpiSummary.primaryValue} across ${analysis.kpiSummary.validCount} valid records (mean ${analysis.kpiSummary.mean}, median ${analysis.kpiSummary.median}).`,
      confidenceLevel: "medium",
      evidenceRefs: [kpiEvd.evidenceId],
      causalCaveat: "Cross-sectional baseline summary without multi-period temporal comparison.",
    });
  }

  if (segEvds.length > 0 && analysis.segmentBreakdowns.length > 0) {
    const topSegEvd = segEvds[0];
    const topSeg = analysis.segmentBreakdowns[0];
    hypotheses.push({
      hypothesisId: "HYP-02",
      title: `Concentrated variance in segment '${topSeg.segmentColumn} = ${topSeg.segmentValue}'`,
      interpretation: `Cohort '${topSeg.segmentColumn} = ${topSeg.segmentValue}' (n=${topSeg.rowCount}) recorded ${analysis.kpiSummary.aggregation}(${analysis.kpiSummary.kpiColumn}) = ${topSeg.kpiValue}${
        topSeg.periodDelta !== undefined ? ` with period delta ${topSeg.periodDelta}` : ""
      }${
        topSeg.contributionToChangePct !== null && topSeg.contributionToChangePct !== undefined
          ? `, accounting for ${topSeg.contributionToChangePct}% of total KPI change`
          : ""
      }.`,
      confidenceLevel: "high",
      evidenceRefs: [topSegEvd.evidenceId],
      causalCaveat: "Segment concentration shows where variance occurred rather than isolating root mechanism alone.",
    });

    recommendations.push({
      recommendationId: "REC-01",
      priority: "P1",
      action: `Focus diagnostic triage and account review on '${topSeg.segmentColumn} = ${topSeg.segmentValue}' (n=${topSeg.rowCount}).`,
      expectedImpact: `Targets the cohort exhibiting ${topSeg.shareOfTotalPct}% magnitude share on ${analysis.kpiSummary.kpiColumn}.`,
      targetSegmentOrMetric: `${topSeg.segmentColumn}:${topSeg.segmentValue}`,
      supportingEvidenceRefs: [topSegEvd.evidenceId],
    });
  }

  const computedDrivers = analysis.driverAttributions.filter((d) => d.status === "computed");
  if (drvEvds.length > 0 && computedDrivers.length > 0) {
    const topDrv = computedDrivers[0];
    const topDrvEvd = drvEvds[0];
    hypotheses.push({
      hypothesisId: "HYP-03",
      title: `Statistical association between '${topDrv.driverColumn}' and '${topDrv.targetColumn}'`,
      interpretation: `'${topDrv.driverColumn}' (${topDrv.role}) shows a ${topDrv.strength} ${topDrv.direction} correlation with '${topDrv.targetColumn}' across ${topDrv.sampleSize} observations (Pearson r=${topDrv.pearsonR}, Spearman rho=${topDrv.spearmanRho}; mean target shifts from ${topDrv.lowGroupMeanTarget} to ${topDrv.highGroupMeanTarget} across threshold ${topDrv.groupSplitThreshold}).`,
      confidenceLevel: topDrv.strength === "strong" ? "high" : "medium",
      evidenceRefs: [topDrvEvd.evidenceId],
      causalCaveat: "Observational correlation and group-mean lift do not establish causation without controlled intervention.",
    });

    recommendations.push({
      recommendationId: `REC-${String(recommendations.length + 1).padStart(2, "0")}`,
      priority: "P1",
      action: `Monitor and remediate '${topDrv.driverColumn}' outliers around threshold ${topDrv.groupSplitThreshold} for impacted entities.`,
      expectedImpact: `Addresses the strongest measured driver (r=${topDrv.pearsonR}) associated with ${topDrv.targetColumn} variance.`,
      targetSegmentOrMetric: topDrv.driverColumn,
      supportingEvidenceRefs: [topDrvEvd.evidenceId],
    });
  }

  if (recommendations.length === 0 && kpiEvd) {
    recommendations.push({
      recommendationId: "REC-01",
      priority: "P2",
      action: `Enrich dataset '${dataset.name}' with additional temporal or usage/outcome dimensions and re-run analysis.`,
      expectedImpact: `Expands diagnostic granularity beyond baseline KPI summary (${analysis.kpiSummary.validCount} records).`,
      targetSegmentOrMetric: analysis.kpiSummary.kpiColumn,
      supportingEvidenceRefs: [kpiEvd.evidenceId],
    });
  }

  const headline =
    analysis.periodComparison.available && analysis.periodComparison.absoluteDelta !== undefined
      ? `${analysis.kpiSummary.kpiColumn} shifted by ${analysis.periodComparison.absoluteDelta} (${analysis.periodComparison.percentDelta ?? "n/a"}%) in ${dataset.name}`
      : `Deterministic RootCause Brief for ${dataset.name}: ${analysis.kpiSummary.kpiColumn}`;

  return {
    executiveHeadline: headline,
    hypotheses,
    recommendations,
    limitations: [],
  };
}

export interface ExecuteRootCausePipelineParams {
  runId?: string;
  question: string;
  dataset: DatasetRecord;
  versionMeta: DatasetVersionMetadata;
  rows: Record<string, PrimitiveCell>[];
  mapping: SemanticFieldMapping;
  precomputedAnalysis?: AnalysisResult;
  config: ServerConfig;
  llmClient?: LlmProviderClient;
  signal?: AbortSignal;
}

export async function executeRootCausePipeline(
  params: ExecuteRootCausePipelineParams
): Promise<RootCauseRunRecord> {
  const runId = params.runId || makeShortId("run");
  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  const llmClient = params.llmClient ?? createLlmProviderClient(params.config);
  const toolkit = new ScopedMcpToolkit({
    dataset: params.dataset,
    versionMeta: params.versionMeta,
    rows: params.rows,
    mapping: params.mapping,
    precomputedAnalysis: params.precomputedAnalysis,
  });

  const checkCancelled = () => {
    if (params.signal?.aborted) {
      throw new AppError("RUN_CANCELLED", "RootCause run was cancelled by operator.", 409);
    }
  };

  // Build explicit 9-Stage LangGraph StateGraph
  const graph = new StateGraph(RootCauseAnnotation)
    // Stage 1: Objective & Context Intake (AG-01)
    .addNode("stage1_objective_intake", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const q = state.question.trim();
      if (q.length < 5 || state.versionMeta.rowCount === 0) {
        const reason =
          q.length < 5
            ? "Diagnostic question is too short to frame a bounded investigation."
            : "Dataset version contains 0 rows.";
        return {
          status: "failed" as const,
          abortedReason: reason,
          stageTraces: [
            buildTrace({
              stageId: "objective_intake",
              status: "failed",
              startedAtMs: t0,
              inputSummary: `Question (${q.length} chars), Dataset '${state.dataset.name}' (${state.versionMeta.rowCount} rows)`,
              outputSummary: reason,
              structuredOutput: { valid: false, reason },
              toolCalls: [],
              evidenceRefs: [],
              errorMessage: reason,
            }),
          ],
        };
      }

      return {
        stageTraces: [
          buildTrace({
            stageId: "objective_intake",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `Question: "${q}" | Dataset '${state.dataset.name}' v${state.versionMeta.versionNumber}`,
            outputSummary: `Validated bounded 9-stage plan targeting KPI '${state.mapping.primaryKpiColumn}' (${state.mapping.kpiAggregation}) with maxRetries=${state.maxRetries}.`,
            structuredOutput: {
              question: q,
              targetKpi: state.mapping.primaryKpiColumn,
              rowCount: state.versionMeta.rowCount,
              columnCount: state.versionMeta.columnCount,
            },
            toolCalls: ["mcp.supervisor.validate_plan_scope()"],
            evidenceRefs: [],
          }),
        ],
      };
    })

    // Stage 2: Dataset Profiling & Hygiene Audit (AG-02)
    .addNode("stage2_profiling_audit", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const profCall = toolkit.readDatasetProfile();
      const caveats: string[] = [...state.hygieneCaveats];
      const highOrMed = profCall.result.activeIssues.filter(
        (i) => i.severity === "high" || i.severity === "medium"
      );
      for (const issue of highOrMed) {
        caveats.push(`Unresolved Data-Quality Issue (${issue.severity}): ${issue.description}`);
      }

      return {
        hygieneCaveats: caveats,
        stageTraces: [
          buildTrace({
            stageId: "profiling_audit",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `Profiling summary for v${state.versionMeta.versionNumber}`,
            outputSummary: `Quality score ${profCall.result.qualityScore}%, completeness ${profCall.result.completenessPct}%, ${profCall.result.activeIssues.length} active quality issue(s).`,
            structuredOutput: profCall.result,
            toolCalls: [profCall.toolCall],
            evidenceRefs: ["EVD-PROF-001"],
          }),
        ],
      };
    })

    // Stage 3: Cleaning Lineage & Readiness Check (AG-02)
    .addNode("stage3_cleaning_readiness", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const clnCall = toolkit.readCleaningLineage();
      const caveats: string[] = [...state.hygieneCaveats];
      if (clnCall.result.rowAttritionPct > 50) {
        caveats.push(
          `High cleaning attrition: ${clnCall.result.rowAttritionPct}% of original rows were dropped during cleaning.`
        );
      }

      return {
        hygieneCaveats: caveats,
        stageTraces: [
          buildTrace({
            stageId: "cleaning_readiness",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `${clnCall.result.appliedBatches} cleaning batch(es) in lineage`,
            outputSummary: `Audited ${clnCall.result.appliedBatches} transformation batch(es); ${clnCall.result.totalCellsModified} cell(s) modified (${clnCall.result.rowAttritionPct}% row attrition).`,
            structuredOutput: clnCall.result,
            toolCalls: [clnCall.toolCall],
            evidenceRefs: clnCall.result.appliedBatches > 0 ? ["EVD-CLN-001"] : [],
          }),
        ],
      };
    })

    // Stage 4: Semantic Mapping & Join Integrity Audit (AG-03)
    .addNode("stage4_mapping_join_audit", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const mapCall = toolkit.auditMappingAndJoin();
      if (!mapCall.result.mappingValid) {
        const reason = `Semantic mapping '${state.mapping.mappingId}' is incompatible with primary KPI '${state.mapping.primaryKpiColumn}'.`;
        return {
          status: "failed" as const,
          abortedReason: reason,
          stageTraces: [
            buildTrace({
              stageId: "mapping_join_audit",
              status: "failed",
              startedAtMs: t0,
              inputSummary: `Mapping '${state.mapping.mappingId}'`,
              outputSummary: reason,
              structuredOutput: mapCall.result,
              toolCalls: [mapCall.toolCall],
              evidenceRefs: [],
              errorMessage: reason,
            }),
          ],
        };
      }

      const caveats: string[] = [...state.hygieneCaveats];
      if (mapCall.result.joinLineage && mapCall.result.joinLineage.leftMatchPct < 90) {
        caveats.push(
          `Join match coverage is ${mapCall.result.joinLineage.leftMatchPct}%; unmatched records may introduce selection bias.`
        );
      }

      return {
        hygieneCaveats: caveats,
        stageTraces: [
          buildTrace({
            stageId: "mapping_join_audit",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `Mapping '${state.mapping.mappingId}' (${state.mapping.segmentColumns.length} segments, ${state.mapping.usageMetricColumns.length} usage, ${state.mapping.outcomeMetricColumns.length} outcome)`,
            outputSummary: mapCall.result.isJoinedDataset
              ? `Verified mapping & ${mapCall.result.joinLineage?.cardinality} join (${mapCall.result.joinLineage?.leftMatchPct}% match coverage).`
              : "Verified single-table semantic mapping contract.",
            structuredOutput: mapCall.result,
            toolCalls: [mapCall.toolCall],
            evidenceRefs: mapCall.result.isJoinedDataset ? ["EVD-JOIN-001"] : [],
          }),
        ],
      };
    })

    // Stage 5: Deterministic KPI & Variance Decomposition (AG-04)
    .addNode("stage5_kpi_variance", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      let kpiCall: ReturnType<typeof toolkit.readKpiVariance>;
      let fullAna: ReturnType<typeof toolkit.getOrComputeDeterministicAnalysis>;
      try {
        kpiCall = toolkit.readKpiVariance();
        fullAna = toolkit.getOrComputeDeterministicAnalysis();
      } catch (err: any) {
        const reason = err instanceof Error ? err.message : "Insufficient KPI data for analysis.";
        return {
          status: "failed" as const,
          abortedReason: reason,
          stageTraces: [
            buildTrace({
              stageId: "kpi_variance",
              status: "failed",
              startedAtMs: t0,
              inputSummary: `Computing ${state.mapping.kpiAggregation}(${state.mapping.primaryKpiColumn})`,
              outputSummary: reason,
              structuredOutput: { errorCode: err?.code || "INSUFFICIENT_KPI_DATA", validCount: 0 },
              toolCalls: ["mcp.analytics.run_kpi_variance()"],
              evidenceRefs: [],
              errorMessage: reason,
            }),
          ],
        };
      }

      if (fullAna.kpiSummary.validCount <= 0) {
        const reason = `Insufficient valid data: 0 valid numeric observations found for KPI '${fullAna.kpiSummary.kpiColumn}'.`;
        return {
          status: "failed" as const,
          abortedReason: reason,
          analysis: fullAna,
          evidenceLedger: fullAna.evidenceRecords,
          stageTraces: [
            buildTrace({
              stageId: "kpi_variance",
              status: "failed",
              startedAtMs: t0,
              inputSummary: `Computing ${fullAna.kpiSummary.aggregation}(${fullAna.kpiSummary.kpiColumn})`,
              outputSummary: reason,
              structuredOutput: { validCount: 0, kpiColumn: fullAna.kpiSummary.kpiColumn },
              toolCalls: [kpiCall.toolCall],
              evidenceRefs: kpiCall.result.evidenceRefs,
              errorMessage: reason,
            }),
          ],
        };
      }

      return {
        analysis: fullAna,
        evidenceLedger: fullAna.evidenceRecords,
        stageTraces: [
          buildTrace({
            stageId: "kpi_variance",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `Computing ${fullAna.kpiSummary.aggregation}(${fullAna.kpiSummary.kpiColumn}) & segment variance`,
            outputSummary: kpiCall.result.periodComparison.available
              ? `KPI=${kpiCall.result.kpiSummary.primaryValue}; Period delta=${kpiCall.result.periodComparison.absoluteDelta} (${kpiCall.result.periodComparison.percentDelta ?? "n/a"}%); ${kpiCall.result.topSegments.length} top segment rows.`
              : `KPI=${kpiCall.result.kpiSummary.primaryValue} (n=${kpiCall.result.kpiSummary.validCount}); ${kpiCall.result.periodComparison.reasonIfUnavailable}`,
            structuredOutput: {
              kpiSummary: kpiCall.result.kpiSummary,
              periodComparison: kpiCall.result.periodComparison,
              segmentCount: fullAna.segmentBreakdowns.length,
            },
            toolCalls: [kpiCall.toolCall],
            evidenceRefs: kpiCall.result.evidenceRefs,
          }),
        ],
      };
    })

    // Stage 6: Usage & Outcome Driver Attribution (AG-04)
    .addNode("stage6_driver_attribution", async () => {
      checkCancelled();
      const t0 = Date.now();
      const drvCall = toolkit.readDriverAttribution();
      const computed = drvCall.result.driverAttributions.filter((d) => d.status === "computed");

      return {
        stageTraces: [
          buildTrace({
            stageId: "driver_attribution",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `Evaluating ${drvCall.result.driverAttributions.length} usage/outcome driver candidate(s)`,
            outputSummary:
              computed.length > 0
                ? `Computed ${computed.length} driver correlation(s); strongest: '${computed[0].driverColumn}' (r=${computed[0].pearsonR}, rho=${computed[0].spearmanRho}).`
                : "No numeric usage/outcome drivers met minimum paired sample size (n>=5) and variance criteria.",
            structuredOutput: {
              computedCount: computed.length,
              insufficientCount: drvCall.result.driverAttributions.length - computed.length,
              topDrivers: computed.slice(0, 4),
            },
            toolCalls: [drvCall.toolCall],
            evidenceRefs: drvCall.result.evidenceRefs,
          }),
        ],
      };
    })

    // Stage 7: RootCause Hypothesis Formulation (AG-04 + OpenRouter LLM or explicit fallback)
    .addNode("stage7_hypothesis_formulation", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const ana = state.analysis!;
      const evdLookup = toolkit.lookupEvidenceRecords();

      // If provider is not configured
      if (!llmClient.isConfigured) {
        if (llmClient.fallbackMode === "strict") {
          const msg =
            "OPENROUTER_API_KEY is not configured on the server and LLM_FALLBACK_MODE is set to 'strict'.";
          return {
            status: "failed" as const,
            abortedReason: msg,
            stageTraces: [
              buildTrace({
                stageId: "hypothesis_formulation",
                status: "failed",
                startedAtMs: t0,
                inputSummary: `Question + ${evdLookup.records.length} EvidenceRecords`,
                outputSummary: msg,
                structuredOutput: { errorCode: "LLM_NOT_CONFIGURED" },
                toolCalls: [evdLookup.toolCall],
                evidenceRefs: [],
                errorMessage: msg,
              }),
            ],
          };
        }

        const fallbackFormulation = buildDeterministicFallbackFormulation(
          state.question,
          state.dataset,
          ana
        );
        return {
          status: "degraded_deterministic" as const,
          providerMode: "deterministic_fallback" as const,
          modelUsed: "deterministic-evidence-synthesizer",
          candidateFormulation: fallbackFormulation,
          stageTraces: [
            buildTrace({
              stageId: "hypothesis_formulation",
              status: "degraded",
              startedAtMs: t0,
              inputSummary: `Attempt #${state.retryCount + 1} | ${evdLookup.records.length} EVD records (No OpenRouter key configured)`,
              outputSummary: `Synthesized ${fallbackFormulation.hypotheses.length} hypotheses & ${fallbackFormulation.recommendations.length} recommendations via explicit deterministic fallback mode.`,
              structuredOutput: {
                mode: "deterministic_fallback",
                hypothesisCount: fallbackFormulation.hypotheses.length,
                recommendationCount: fallbackFormulation.recommendations.length,
              },
              toolCalls: [evdLookup.toolCall],
              evidenceRefs: evdLookup.records.map((e) => e.evidenceId),
            }),
          ],
        };
      }

      // Live LLM invocation via replaceable OpenRouter / OpenAI-compatible provider
      const evidencePayload = evdLookup.records.map((e) => ({
        evidenceId: e.evidenceId,
        category: e.category,
        title: e.title,
        measuredFact: e.measuredFact,
        metricName: e.metricName,
        metricValue: e.metricValue,
        columnsUsed: e.columnsUsed,
        sampleSize: e.sampleSize,
      }));

      const retryPromptAddon = state.critiqueFeedback
        ? `\n\nPREVIOUS ATTEMPT FAILED STAGE 8 CRITIQUE:\n${state.critiqueFeedback}\nFix all listed issues strictly.`
        : "";

      const systemPrompt =
        `You are AG-04 (KPI & Statistical RootCause Agent) in DevConcord.\n` +
        `Analyze the user's diagnostic question using ONLY the verified deterministic EvidenceRecords provided.\n` +
        `STRICT RULES:\n` +
        `1. NEVER invent or alter numbers. Quote numbers verbatim from the EvidenceRecords you cite.\n` +
        `2. Every hypothesis MUST include at least one valid evidenceId from the provided list in 'evidenceRefs'.\n` +
        `3. Every recommendation MUST include valid evidenceId(s) in 'supportingEvidenceRefs'.\n` +
        `4. Do NOT claim definitive causation from correlation/observational data; include an honest 'causalCaveat'.\n` +
        `5. Respond ONLY with a JSON object matching: { "executiveHeadline": string, "hypotheses": [{ "hypothesisId": "HYP-01", "title": string, "interpretation": string, "confidenceLevel": "high"|"medium"|"low", "evidenceRefs": string[], "causalCaveat": string }], "recommendations": [{ "recommendationId": "REC-01", "priority": "P1"|"P2"|"P3", "action": string, "expectedImpact": string, "targetSegmentOrMetric": string, "supportingEvidenceRefs": string[] }], "limitations": string[] }.`;

      const userPrompt =
        `Diagnostic Question: "${state.question}"\n` +
        `Dataset: ${state.dataset.name} (${state.versionMeta.rowCount} rows)\n` +
        `Verified Deterministic EvidenceRecords:\n${JSON.stringify(evidencePayload, null, 2)}${retryPromptAddon}`;

      try {
        const completion = await llmClient.completeJson(HypothesisFormulationOutputSchema, {
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt },
          ],
          temperature: 0.15,
          signal: params.signal,
        });

        const citedRefs = Array.from(
          new Set([
            ...completion.data.hypotheses.flatMap((h) => h.evidenceRefs),
            ...completion.data.recommendations.flatMap((r) => r.supportingEvidenceRefs),
          ])
        );

        return {
          providerMode: completion.providerMode,
          modelUsed: completion.modelUsed,
          candidateFormulation: completion.data,
          stageTraces: [
            buildTrace({
              stageId: "hypothesis_formulation",
              status: "succeeded",
              startedAtMs: t0,
              inputSummary: `Attempt #${state.retryCount + 1} via ${completion.providerMode} (${completion.modelUsed})`,
              outputSummary: `Generated ${completion.data.hypotheses.length} hypotheses & ${completion.data.recommendations.length} recommendations (${completion.usage?.totalTokens ?? "n/a"} tokens).`,
              structuredOutput: {
                providerMode: completion.providerMode,
                modelUsed: completion.modelUsed,
                attempts: completion.attempts,
                usage: completion.usage || null,
                hypothesisCount: completion.data.hypotheses.length,
              },
              toolCalls: [evdLookup.toolCall, `llm.complete_json(model='${completion.modelUsed}')`],
              evidenceRefs: citedRefs,
            }),
          ],
        };
      } catch (err: any) {
        if ((err instanceof AppError && err.code === "RUN_CANCELLED") || (err?.name === "AbortError" && params.signal?.aborted)) {
          throw err instanceof AppError ? err : new AppError("RUN_CANCELLED", "RootCause run was cancelled.", 409);
        }
        const safeErr = redactSecrets(err?.message || "Model provider call failed.", params.config.llm.apiKey);

        if (llmClient.fallbackMode === "strict") {
          return {
            status: "failed" as const,
            abortedReason: safeErr,
            stageTraces: [
              buildTrace({
                stageId: "hypothesis_formulation",
                status: "failed",
                startedAtMs: t0,
                inputSummary: `Attempt #${state.retryCount + 1} via ${llmClient.providerType} (${llmClient.model})`,
                outputSummary: `Provider error in strict mode: ${safeErr}`,
                structuredOutput: { errorCode: err?.code || "LLM_ERROR" },
                toolCalls: [evdLookup.toolCall],
                evidenceRefs: [],
                errorMessage: safeErr,
              }),
            ],
          };
        }

        // Graceful degraded fallback to deterministic synthesis
        const fallbackFormulation = buildDeterministicFallbackFormulation(
          state.question,
          state.dataset,
          ana
        );
        return {
          status: "degraded_deterministic" as const,
          providerMode: "deterministic_fallback" as const,
          modelUsed: `fallback-after-error(${llmClient.model})`,
          hygieneCaveats: [
            ...state.hygieneCaveats,
            `Cloud LLM provider failed (${safeErr}); Stage 7 fell back to verified deterministic evidence synthesis.`,
          ],
          candidateFormulation: fallbackFormulation,
          stageTraces: [
            buildTrace({
              stageId: "hypothesis_formulation",
              status: "degraded",
              startedAtMs: t0,
              inputSummary: `Attempt #${state.retryCount + 1} via ${llmClient.providerType} (${llmClient.model})`,
              outputSummary: `Upstream LLM failed (${safeErr}); degraded gracefully to deterministic evidence synthesis.`,
              structuredOutput: {
                fallbackReason: safeErr,
                hypothesisCount: fallbackFormulation.hypotheses.length,
              },
              toolCalls: [evdLookup.toolCall],
              evidenceRefs: evdLookup.records.map((e) => e.evidenceId),
              errorMessage: safeErr,
            }),
          ],
        };
      }
    })

    // Stage 8: Evidence Self-Critique & Claim Validation (AG-05)
    .addNode("stage8_evidence_critique", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const formulation = state.candidateFormulation!;
      const verdict = verifyCandidateClaims(formulation, state.evidenceLedger);
      const willRetry = !verdict.passed && state.retryCount < state.maxRetries;

      return {
        critiqueVerdict: verdict,
        critiqueFeedback: verdict.feedbackForRetry,
        retryCount: willRetry ? state.retryCount + 1 : state.retryCount,
        stageTraces: [
          buildTrace({
            stageId: "evidence_critique",
            status: verdict.passed ? "succeeded" : "degraded",
            startedAtMs: t0,
            inputSummary: `Auditing ${formulation.hypotheses.length} hypotheses & ${formulation.recommendations.length} recommendations against ${state.evidenceLedger.length} EVD records`,
            outputSummary: verdict.passed
              ? `All claims verified (${verdict.verifiedHypotheses.length} hypotheses, ${verdict.verifiedRecommendations.length} recommendations).`
              : `Rejected ${verdict.rejectedFindings.length} ungrounded claim(s). ${
                  willRetry
                    ? `Triggering Stage 7 retry #${state.retryCount + 1}.`
                    : "Retry budget exhausted; stripping unverified claims."
                }`,
            structuredOutput: {
              passed: verdict.passed,
              verifiedHypotheses: verdict.verifiedHypotheses.length,
              verifiedRecommendations: verdict.verifiedRecommendations.length,
              rejectedFindings: verdict.rejectedFindings,
              willRetry,
            },
            toolCalls: ["mcp.evidence.verify_claim_citations()"],
            evidenceRefs: state.evidenceLedger.map((e) => e.evidenceId),
          }),
        ],
      };
    })

    // Stage 9: Business Action Brief Synthesis (AG-06)
    .addNode("stage9_brief_synthesis", async (state) => {
      checkCancelled();
      const t0 = Date.now();
      const brief = buildBusinessActionBrief({
        runId: state.runId,
        question: state.question,
        dataset: state.dataset,
        versionMeta: state.versionMeta,
        analysis: state.analysis!,
        evidenceLedger: state.evidenceLedger,
        formulation: state.candidateFormulation,
        critiqueVerdict: state.critiqueVerdict,
        hygieneCaveats: state.hygieneCaveats,
        providerMode: state.providerMode,
        modelUsed: state.modelUsed,
      });

      const finalStatus =
        state.status === "degraded_deterministic" ? "degraded_deterministic" : "succeeded";

      return {
        status: finalStatus,
        actionBrief: brief,
        stageTraces: [
          buildTrace({
            stageId: "brief_synthesis",
            status: "succeeded",
            startedAtMs: t0,
            inputSummary: `Compiling brief from ${brief.measuredFacts.length} measured facts & ${brief.aiInterpretations.length} verified interpretations`,
            outputSummary: `Compiled Business Action Brief '${brief.briefId}' with ${brief.measuredFacts.length} measured facts, ${brief.aiInterpretations.length} interpretations, ${brief.recommendations.length} recommendations, and ${brief.limitationsAndDisclosures.length} disclosures.`,
            structuredOutput: {
              briefId: brief.briefId,
              measuredFactsCount: brief.measuredFacts.length,
              interpretationsCount: brief.aiInterpretations.length,
              recommendationsCount: brief.recommendations.length,
              limitationsCount: brief.limitationsAndDisclosures.length,
            },
            toolCalls: ["mcp.brief.compile_action_brief()"],
            evidenceRefs: Array.from(
              new Set(brief.measuredFacts.flatMap((f) => f.evidenceRefs))
            ),
          }),
        ],
      };
    })

    // Explicit Graph Edges & Conditional Routing
    .addEdge(START, "stage1_objective_intake")
    .addConditionalEdges("stage1_objective_intake", (state) =>
      state.abortedReason ? END : "stage2_profiling_audit"
    )
    .addEdge("stage2_profiling_audit", "stage3_cleaning_readiness")
    .addEdge("stage3_cleaning_readiness", "stage4_mapping_join_audit")
    .addConditionalEdges("stage4_mapping_join_audit", (state) =>
      state.abortedReason ? END : "stage5_kpi_variance"
    )
    .addConditionalEdges("stage5_kpi_variance", (state) =>
      state.abortedReason ? END : "stage6_driver_attribution"
    )
    .addEdge("stage6_driver_attribution", "stage7_hypothesis_formulation")
    .addConditionalEdges("stage7_hypothesis_formulation", (state) =>
      state.abortedReason ? END : "stage8_evidence_critique"
    )
    .addConditionalEdges("stage8_evidence_critique", (state) => {
      if (state.critiqueVerdict && !state.critiqueVerdict.passed && state.critiqueFeedback) {
        // Retry loop only if retryCount was incremented and hasn't exceeded maxRetries
        const lastStage8 = state.stageTraces[state.stageTraces.length - 1];
        if ((lastStage8?.structuredOutput as any)?.willRetry === true) {
          return "stage7_hypothesis_formulation";
        }
      }
      return "stage9_brief_synthesis";
    })
    .addEdge("stage9_brief_synthesis", END);

  const compiled = graph.compile();

  try {
    const initialState: RootCauseGraphState = {
      runId,
      question: params.question,
      dataset: params.dataset,
      versionMeta: params.versionMeta,
      mapping: params.mapping,
      status: "running",
      providerMode:
        llmClient.providerType === "unconfigured"
          ? "deterministic_fallback"
          : llmClient.providerType,
      modelUsed: llmClient.isConfigured ? llmClient.model : "deterministic-evidence-synthesizer",
      retryCount: 0,
      maxRetries: params.config.llm.maxRetries,
      abortedReason: null,
      analysis: params.precomputedAnalysis ?? null,
      evidenceLedger: params.precomputedAnalysis?.evidenceRecords ?? [],
      hygieneCaveats: [],
      candidateFormulation: null,
      critiqueFeedback: null,
      critiqueVerdict: null,
      actionBrief: null,
      stageTraces: [],
    };

    const finalState = await compiled.invoke(initialState, {
      recursionLimit: 25,
    });

    const completedAt = new Date().toISOString();
    const totalDurationMs = Date.now() - startedMs;

    const record: RootCauseRunRecord = {
      runId,
      question: params.question,
      datasetId: params.dataset.datasetId,
      datasetVersionId: params.versionMeta.versionId,
      mappingId: params.mapping.mappingId,
      analysisId: finalState.analysis?.analysisId || params.precomputedAnalysis?.analysisId || "",
      status: finalState.abortedReason
        ? "failed"
        : finalState.status === "degraded_deterministic"
          ? "degraded_deterministic"
          : "succeeded",
      providerMode: finalState.providerMode,
      modelUsed: finalState.modelUsed,
      retryCount: finalState.retryCount,
      startedAt,
      completedAt,
      totalDurationMs,
      stageTraces: finalState.stageTraces,
      evidenceLedger: finalState.evidenceLedger,
      critiqueSummary: finalState.critiqueVerdict
        ? {
            passed: finalState.critiqueVerdict.passed,
            verifiedClaimCount:
              finalState.critiqueVerdict.verifiedHypotheses.length +
              finalState.critiqueVerdict.verifiedRecommendations.length,
            rejectedClaimCount: finalState.critiqueVerdict.rejectedFindings.length,
            notes: [
              ...finalState.critiqueVerdict.warnings,
              ...finalState.critiqueVerdict.rejectedFindings.map((r) => `${r.id}: ${r.reason}`),
            ],
          }
        : undefined,
      briefId: finalState.actionBrief?.briefId,
      actionBrief: finalState.actionBrief || undefined,
      errorMessage: finalState.abortedReason || undefined,
    };

    return record;
  } catch (err: any) {
    if (err instanceof AppError && err.code === "RUN_CANCELLED") {
      return {
        runId,
        question: params.question,
        datasetId: params.dataset.datasetId,
        datasetVersionId: params.versionMeta.versionId,
        mappingId: params.mapping.mappingId,
        analysisId: params.precomputedAnalysis?.analysisId || "",
        status: "cancelled",
        providerMode: "deterministic_fallback",
        modelUsed: llmClient.model,
        retryCount: 0,
        startedAt,
        completedAt: new Date().toISOString(),
        totalDurationMs: Date.now() - startedMs,
        stageTraces: [],
        evidenceLedger: params.precomputedAnalysis?.evidenceRecords ?? [],
        errorMessage: err.message,
      };
    }

    const safeMessage = redactSecrets(err?.message || "RootCause pipeline error.", params.config.llm.apiKey);
    logEvent("error", "rootcause_pipeline_exception", { runId, error: safeMessage }, params.config.llm.apiKey);
    throw err;
  }
}
