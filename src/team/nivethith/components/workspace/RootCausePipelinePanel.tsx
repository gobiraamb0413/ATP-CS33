import React, { useState } from "react";
import {
  Brain,
  Play,
  Bot,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Clock,
  ChevronDown,
  ShieldCheck,
  RefreshCw,
  ArrowRight,
  Wrench,
} from "lucide-react";
import {
  OFFICIAL_AGENTS,
  OFFICIAL_ROOTCAUSE_STAGES,
  type AnalysisResult,
  type DatasetRecord,
  type HealthResponse,
  type RootCauseRunRecord,
  type SemanticFieldMapping,
  type StageExecutionTrace,
} from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";

interface RootCausePipelinePanelProps {
  health: HealthResponse | null;
  dataset: DatasetRecord;
  selectedVersionId: string;
  activeMapping: SemanticFieldMapping | null;
  analysisResult: AnalysisResult | null;
  rootCauseRun: RootCauseRunRecord | null;
  isBusy: boolean;
  onRunRootCause: (question: string) => Promise<void>;
  onGoToMapping: () => void;
  onProceedToBrief: () => void;
}

export const RootCausePipelinePanel: React.FC<RootCausePipelinePanelProps> = ({
  health,
  dataset,
  selectedVersionId,
  activeMapping,
  analysisResult,
  rootCauseRun,
  isBusy,
  onRunRootCause,
  onGoToMapping,
  onProceedToBrief,
}) => {
  const versionMeta =
    dataset.versions.find((v) => v.versionId === selectedVersionId) ||
    dataset.versions[dataset.versions.length - 1];

  const [question, setQuestion] = useState<string>(
    `Why did ${activeMapping?.primaryKpiColumn || "the primary KPI"} shift in ${dataset.name}, and which segments, product usage metrics, or support outcomes explain the variance?`
  );
  const [expandedStageNum, setExpandedStageNum] = useState<number | null>(8);

  if (!activeMapping || activeMapping.datasetVersionId !== versionMeta.versionId) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3 shadow-sm">
        <h3 className="text-base font-bold text-foreground">
          Field Mapping Required Before RootCause Orchestration
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          Save a semantic field mapping for Version v{versionMeta.versionNumber} in Step 3 so the 6-agent LangGraph pipeline knows which KPI, time period, and driver columns to investigate.
        </p>
        <Button size="sm" onClick={onGoToMapping} className="rounded-xl text-xs">
          Go to Step 3: Map &amp; Link Datasets
        </Button>
      </div>
    );
  }

  const stageTraceMap = new Map<number, StageExecutionTrace>(
    (rootCauseRun?.stageTraces || []).map((t) => [t.stageNumber, t])
  );

  const statusBadge = (status?: StageExecutionTrace["status"]) => {
    switch (status) {
      case "succeeded":
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-bold">
            <CheckCircle2 className="h-3 w-3" /> Succeeded
          </span>
        );
      case "degraded":
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-bold">
            <AlertTriangle className="h-3 w-3" /> Degraded / Critique Flag
          </span>
        );
      case "failed":
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 font-bold">
            <XCircle className="h-3 w-3" /> Failed
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
            <Clock className="h-3 w-3" /> {isBusy ? "Queued" : "Not Run"}
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Question Intake & Execution Launcher */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Brain className="h-4 w-4 text-emerald-500" />
              9-Stage RootCause Pipeline &amp; 6-Agent LangGraph Orchestrator
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Executes explicit traceable stages across 6 specialized agents with read-only MCP tool adapters and Stage 8 anti-hallucination evidence verification.
            </p>
          </div>
          <div className="text-[11px] font-mono px-2.5 py-1 rounded-lg bg-muted border border-border text-foreground shrink-0">
            Routing:{" "}
            <strong>
              {health?.aiProvider.configured
                ? `${health.aiProvider.provider} (${health.aiProvider.model})`
                : "Deterministic Evidence Mode"}
            </strong>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRunRootCause(question);
          }}
          className="space-y-3"
        >
          <label className="text-xs font-semibold text-foreground block">
            Business or Engineering Diagnostic Question
          </label>
          <textarea
            rows={2}
            required
            minLength={5}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Why did net_mrr_change_usd drop in 2026-10, and what product usage or support drivers explain it?"
            className="w-full rounded-xl border border-border bg-background px-3.5 py-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-foreground leading-relaxed"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-muted-foreground font-mono">
              Target: <strong>{activeMapping.primaryKpiColumn}</strong> ({activeMapping.kpiAggregation}) ·{" "}
              {analysisResult
                ? `Reusing Analysis ${analysisResult.analysisId} (${analysisResult.evidenceRecords.length} EVD)`
                : "Deterministic KPI analysis will compute automatically in Stages 5–6"}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={isBusy || question.trim().length < 5}
                className="rounded-xl text-xs gap-2"
              >
                {isBusy ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5 fill-current" />
                )}
                <span>{isBusy ? "Running 9-Stage LangGraph..." : "Execute 9-Stage RootCause"}</span>
              </Button>

              {rootCauseRun?.actionBrief && (
                <Button
                  type="button"
                  size="sm"
                  onClick={onProceedToBrief}
                  className="rounded-xl text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  <span>View Business Action Brief</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* 2. 6-Agent Roster Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {OFFICIAL_AGENTS.map((agent) => {
          const agentTraces = (rootCauseRun?.stageTraces || []).filter((t) => t.agentId === agent.id);
          const latest = agentTraces[agentTraces.length - 1];
          return (
            <div
              key={agent.id}
              className="p-4 rounded-xl border border-border bg-card space-y-2 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-emerald-500" />
                  <span className="text-xs font-bold text-foreground">{agent.name}</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted border border-border text-muted-foreground">
                  {agent.id}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">{agent.role}</p>
              <div className="pt-1 border-t border-border/60 flex items-center justify-between text-[10px] font-mono">
                <span className="text-muted-foreground">
                  {agentTraces.length > 0 ? `${agentTraces.length} stage(s) executed` : "Idle"}
                </span>
                {latest && statusBadge(latest.status)}
              </div>
            </div>
          );
        })}
      </div>

      {/* 3. Run Status & Stage 8 Critique Summary Banner */}
      {rootCauseRun && (
        <div
          className={cn(
            "rounded-2xl border p-4 space-y-2 text-xs",
            rootCauseRun.status === "succeeded"
              ? "border-emerald-500/30 bg-emerald-500/10"
              : rootCauseRun.status === "degraded_deterministic"
                ? "border-amber-500/30 bg-amber-500/10"
                : "border-rose-500/30 bg-rose-500/10"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-foreground" />
              <strong className="text-foreground">Run {rootCauseRun.runId}</strong>
              <span className="px-2 py-0.5 rounded bg-background border border-border text-[10px] font-bold uppercase">
                {rootCauseRun.status}
              </span>
            </div>
            <div className="text-[11px] text-muted-foreground">
              Mode: <strong className="text-foreground">{rootCauseRun.providerMode}</strong> ({rootCauseRun.modelUsed}) ·{" "}
              Duration: <strong className="text-foreground">{rootCauseRun.totalDurationMs ?? 0}ms</strong> ·{" "}
              Stage 8 Retries: <strong className="text-foreground">{rootCauseRun.retryCount}</strong>
            </div>
          </div>

          {rootCauseRun.critiqueSummary && (
            <div className="text-xs text-foreground flex flex-wrap items-center gap-3 pt-1">
              <span>
                Stage 8 Verification:{" "}
                <strong>{rootCauseRun.critiqueSummary.passed ? "PASSED" : "WARNINGS/FILTERED"}</strong>
              </span>
              <span>
                Verified Claims: <strong>{rootCauseRun.critiqueSummary.verifiedClaimCount}</strong>
              </span>
              <span>
                Rejected Claims: <strong>{rootCauseRun.critiqueSummary.rejectedClaimCount}</strong>
              </span>
            </div>
          )}

          {rootCauseRun.errorMessage && (
            <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">
              Error: {rootCauseRun.errorMessage}
            </p>
          )}
        </div>
      )}

      {/* 4. Explicit 9-Stage Pipeline Trace Inspector */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-3 shadow-sm">
        <h3 className="text-sm font-bold text-foreground pb-2 border-b border-border">
          9-Stage Execution Trace &amp; Evidence Hand-Offs
        </h3>

        <div className="space-y-2.5">
          {OFFICIAL_ROOTCAUSE_STAGES.map((stageDef) => {
            const trace = stageTraceMap.get(stageDef.stageNumber);
            const isOpen = expandedStageNum === stageDef.stageNumber;
            const agent = OFFICIAL_AGENTS.find((a) => a.id === stageDef.agentId)!;

            return (
              <div
                key={stageDef.stageId}
                className="rounded-xl border border-border bg-background overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() =>
                    setExpandedStageNum(isOpen ? null : stageDef.stageNumber)
                  }
                  className="w-full p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-muted/30 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <span className="h-7 w-7 rounded-lg bg-muted border border-border flex items-center justify-center font-mono text-xs font-bold text-foreground shrink-0">
                      {stageDef.stageNumber}
                    </span>
                    <div>
                      <div className="text-xs font-bold text-foreground">{stageDef.name}</div>
                      <div className="text-[11px] text-muted-foreground font-mono">
                        {agent.id}: {agent.name}
                        {trace ? ` · ${trace.durationMs}ms` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {trace && trace.evidenceRefs.length > 0 && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground">
                        {trace.evidenceRefs.length} EVD ref(s)
                      </span>
                    )}
                    {statusBadge(trace?.status)}
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 text-muted-foreground transition-transform",
                        isOpen && "rotate-180"
                      )}
                    />
                  </div>
                </button>

                {isOpen && (
                  <div className="p-4 border-t border-border bg-muted/15 space-y-3 text-xs">
                    {trace ? (
                      <>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-lg bg-background border border-border space-y-1">
                            <span className="text-[10px] font-mono uppercase text-muted-foreground font-bold block">
                              Stage Input
                            </span>
                            <p className="text-foreground leading-relaxed">{trace.inputSummary}</p>
                          </div>
                          <div className="p-3 rounded-lg bg-background border border-border space-y-1">
                            <span className="text-[10px] font-mono uppercase text-muted-foreground font-bold block">
                              Stage Output
                            </span>
                            <p className="text-foreground leading-relaxed">{trace.outputSummary}</p>
                          </div>
                        </div>

                        {trace.toolCalls.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                            <Wrench className="h-3 w-3 text-muted-foreground" />
                            <span className="text-muted-foreground font-bold">Tools:</span>
                            {trace.toolCalls.map((tc, idx) => (
                              <span
                                key={idx}
                                className="px-2 py-0.5 rounded bg-background border border-border text-foreground"
                              >
                                {tc}
                              </span>
                            ))}
                          </div>
                        )}

                        {trace.evidenceRefs.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                            <span className="text-muted-foreground font-bold">Evidence:</span>
                            {trace.evidenceRefs.map((ref) => (
                              <span
                                key={ref}
                                className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 font-bold"
                              >
                                {ref}
                              </span>
                            ))}
                          </div>
                        )}

                        {trace.errorMessage && (
                          <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-mono text-[11px]">
                            {trace.errorMessage}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-muted-foreground">
                        Stage has not executed yet. Click &quot;Execute 9-Stage RootCause&quot; above to run the pipeline.
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
