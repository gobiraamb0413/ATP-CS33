import React, { useState, useRef, useEffect } from "react";
import {
  FileText,
  Download,
  Copy,
  Check,
  ShieldCheck,
  Brain,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Info,
  History,
} from "lucide-react";
import type {
  BusinessActionBrief,
  EvidenceRecord,
  RootCauseRunRecord,
} from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi } from "@/team/nivethith/services/apiClient";

interface BusinessActionBriefPanelProps {
  rootCauseRun: RootCauseRunRecord | null;
  pastRuns: RootCauseRunRecord[];
  onSelectRun: (run: RootCauseRunRecord) => void;
  onGoToRootCause: () => void;
}

export const BusinessActionBriefPanel: React.FC<BusinessActionBriefPanelProps> = ({
  rootCauseRun,
  pastRuns,
  onSelectRun,
  onGoToRootCause,
}) => {
  const [copiedMd, setCopiedMd] = useState<boolean>(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [inspectedEvidenceId, setInspectedEvidenceId] = useState<string | null>(null);
  const evidenceDrawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (inspectedEvidenceId && evidenceDrawerRef.current) {
      evidenceDrawerRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [inspectedEvidenceId]);

  const brief: BusinessActionBrief | undefined = rootCauseRun?.actionBrief;
  const completedRunsWithBriefs = pastRuns.filter((r) => Boolean(r.actionBrief));

  const inspectedEvidence: EvidenceRecord | null =
    (inspectedEvidenceId &&
      rootCauseRun?.evidenceLedger.find((e) => e.evidenceId === inspectedEvidenceId)) ||
    null;

  const handleCopyMarkdown = async () => {
    if (!brief) return;
    setExportError(null);
    try {
      const mdText = await workspaceApi.fetchBriefExportText(brief.briefId, "md");
      await navigator.clipboard.writeText(mdText);
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2500);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Failed to copy Markdown brief.");
    }
  };

  if (!rootCauseRun) {
    return (
      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3 shadow-sm">
          <FileText className="h-8 w-8 mx-auto text-muted-foreground" />
          <h3 className="text-base font-bold text-foreground">
            No Business Action Brief Selected
          </h3>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Execute the 9-stage LangGraph RootCause pipeline in Step 5 to generate a verified Business Action Brief grounded in deterministic calculations.
          </p>
          <Button size="sm" onClick={onGoToRootCause} className="rounded-xl text-xs">
            Go to Step 5: 9-Stage RootCause
          </Button>
        </div>

        {completedRunsWithBriefs.length > 0 && (
          <div className="rounded-2xl border border-border bg-card p-5 space-y-3 shadow-sm">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <History className="h-4 w-4 text-emerald-500" />
              <span>Previously Generated Briefs ({completedRunsWithBriefs.length})</span>
            </div>
            <div className="space-y-2">
              {completedRunsWithBriefs.map((run) => (
                <button
                  key={run.runId}
                  type="button"
                  onClick={() => onSelectRun(run)}
                  className="w-full text-left p-3 rounded-xl border border-border hover:border-foreground/40 bg-background flex items-center justify-between gap-3 text-xs cursor-pointer"
                >
                  <div>
                    <div className="font-bold text-foreground">
                      {run.actionBrief?.executiveHeadline}
                    </div>
                    <div className="text-[11px] text-muted-foreground font-mono mt-0.5">
                      {run.actionBrief?.briefId} · {run.question}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted border border-border shrink-0">
                    Load Brief
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (rootCauseRun.status === "failed" || rootCauseRun.status === "cancelled" || !brief) {
    return (
      <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-bold text-rose-700 dark:text-rose-300">
          <AlertTriangle className="h-4 w-4" />
          <span>
            Brief Not Generated (Run Status: {rootCauseRun.status.toUpperCase()})
          </span>
        </div>
        <p className="text-foreground leading-relaxed">
          To avoid producing misleading reports from incomplete or failed analyses, DevConcord withholds Business Action Brief generation when the RootCause pipeline fails or lacks verified data.
        </p>
        {rootCauseRun.errorMessage && (
          <div className="p-3 rounded-lg bg-background border border-border font-mono text-rose-700 dark:text-rose-300">
            {rootCauseRun.errorMessage}
          </div>
        )}
        <Button size="sm" variant="outline" onClick={onGoToRootCause} className="rounded-xl text-xs">
          Return to Step 5 Trace
        </Button>
      </div>
    );
  }

  const confidenceBadge = (lvl: "high" | "medium" | "low") => {
    const styles = {
      high: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      medium: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
      low: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
    };
    return (
      <span
        className={cn(
          "text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border font-bold",
          styles[lvl]
        )}
      >
        {lvl} confidence
      </span>
    );
  };

  return (
    <div className="space-y-6">
      {/* Past Briefs Bar (if multiple runs exist) */}
      {completedRunsWithBriefs.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          <span className="text-[11px] font-mono text-muted-foreground shrink-0">
            Saved Briefs:
          </span>
          {completedRunsWithBriefs.slice(0, 6).map((r) => {
            const active = r.runId === rootCauseRun.runId;
            return (
              <button
                key={r.runId}
                type="button"
                onClick={() => onSelectRun(r)}
                className={cn(
                  "px-2.5 py-1 rounded-full font-mono text-[11px] border whitespace-nowrap cursor-pointer transition-colors",
                  active
                    ? "bg-foreground text-background border-foreground font-bold"
                    : "bg-card text-muted-foreground border-border hover:text-foreground"
                )}
              >
                {r.actionBrief?.briefId}
              </button>
            );
          })}
        </div>
      )}

      {/* Top Action & Export Toolbar */}
      <div className="rounded-2xl border border-border bg-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <FileText className="h-4 w-4 text-emerald-500" />
            <h2 className="text-base font-bold text-foreground">Business Action Brief</h2>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground">
              {brief.briefId}
            </span>
            <span
              className={cn(
                "text-[10px] font-mono uppercase px-2 py-0.5 rounded border font-bold",
                brief.providerMode === "deterministic_fallback"
                  ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                  : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
              )}
            >
              {brief.providerMode === "deterministic_fallback"
                ? "Deterministic Evidence Mode"
                : `${brief.providerMode} · ${brief.modelUsed}`}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Strictly separates verified deterministic measurements from AI-generated interpretations and recommendations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyMarkdown}
            className="h-8 rounded-xl text-xs gap-1.5"
          >
            {copiedMd ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedMd ? "Copied MD" : "Copy Markdown"}</span>
          </Button>

          <a
            href={workspaceApi.getBriefExportUrl(brief.briefId, "md")}
            download={`devconcord-brief-${brief.briefId}.md`}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .MD</span>
          </a>

          <a
            href={workspaceApi.getBriefExportUrl(brief.briefId, "json")}
            download={`devconcord-brief-${brief.briefId}.json`}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-semibold text-foreground transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Audit .JSON</span>
          </a>

          <a
            href={workspaceApi.getBriefExportUrl(brief.briefId, "html", true)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-foreground text-background hover:opacity-90 text-xs font-semibold transition-opacity shadow-sm"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>Printable PDF View</span>
          </a>
        </div>
      </div>

      {exportError && (
        <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-rose-700 dark:text-rose-300">
          {exportError}
        </div>
      )}

      {/* Main Brief Document */}
      <div className="rounded-2xl border border-border bg-card p-6 sm:p-8 space-y-8 shadow-sm">
        {/* Header & Context */}
        <div className="space-y-4 pb-6 border-b border-border">
          <div className="space-y-1">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold">
              Executive Headline
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
              {brief.executiveHeadline}
            </h1>
          </div>

          <div className="p-4 rounded-xl border border-border bg-muted/30 space-y-2 text-xs">
            <div>
              <strong className="text-foreground">Business Question: </strong>
              <span className="text-foreground">{brief.businessQuestion}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border/60 font-mono text-[11px] text-muted-foreground">
              <div>
                Dataset: <strong className="text-foreground">{brief.datasetContext.datasetName}</strong> (v
                {brief.datasetContext.versionNumber})
              </div>
              <div>
                Dimensions:{" "}
                <strong className="text-foreground">
                  {brief.datasetContext.rowCount.toLocaleString()} rows × {brief.datasetContext.columnCount} cols
                </strong>
              </div>
              <div>
                Cleaning Steps Applied:{" "}
                <strong className="text-foreground">{brief.datasetContext.appliedCleaningSteps}</strong>
              </div>
            </div>
            {brief.datasetContext.isJoinedDataset && brief.datasetContext.joinSummary && (
              <div className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400">
                Linked Table Lineage: {brief.datasetContext.joinSummary}
              </div>
            )}
          </div>
        </div>

        {/* Section 1: Measured Facts (Deterministic) */}
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-500" />
              1. Measured Facts (Deterministic &amp; Reproducible)
            </h3>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 font-bold">
              Zero AI Arithmetic
            </span>
          </div>

          <div className="space-y-2.5">
            {brief.measuredFacts.map((fact) => (
              <div
                key={fact.factId}
                className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono">
                    <span className="font-bold text-emerald-700 dark:text-emerald-300">
                      {fact.factId}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      Columns: {fact.columnsReferenced.join(", ")}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {fact.evidenceRefs.map((ref) => (
                      <button
                        key={ref}
                        type="button"
                        onClick={() =>
                          setInspectedEvidenceId(inspectedEvidenceId === ref ? null : ref)
                        }
                        className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-background border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 cursor-pointer"
                        title="Click to inspect underlying EvidenceRecord"
                      >
                        {ref}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-foreground leading-relaxed font-medium">{fact.statement}</p>
                <div className="text-[11px] font-mono text-muted-foreground">
                  Calculation: {fact.metricSummary}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Clickable Evidence Drill-Down Drawer */}
        {inspectedEvidence && (
          <div
            ref={evidenceDrawerRef}
            className="rounded-2xl border-2 border-emerald-500/40 bg-muted/30 p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between border-b border-border pb-2 font-mono">
              <strong className="text-foreground">
                Evidence Drill-Down: {inspectedEvidence.evidenceId} — {inspectedEvidence.title}
              </strong>
              <button
                type="button"
                onClick={() => setInspectedEvidenceId(null)}
                className="text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
              >
                Close ×
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[11px]">
              <div>
                <span className="text-muted-foreground block">Formula / Method</span>
                <strong className="text-foreground">{inspectedEvidence.formulaOrMethod}</strong>
              </div>
              <div>
                <span className="text-muted-foreground block">Filters Applied</span>
                <strong className="text-foreground">
                  {inspectedEvidence.filtersApplied.join(" AND ")}
                </strong>
              </div>
              <div>
                <span className="text-muted-foreground block">Sample Size</span>
                <strong className="text-foreground">n = {inspectedEvidence.sampleSize}</strong>
              </div>
            </div>
            {inspectedEvidence.supportingRows.length > 0 && (
              <pre className="p-3 rounded-xl bg-background border border-border overflow-x-auto text-[10px] font-mono text-foreground">
                {JSON.stringify(inspectedEvidence.supportingRows, null, 2)}
              </pre>
            )}
          </div>
        )}

        {/* Section 2: Interpretations & RootCause Findings */}
        <div className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <Brain className="h-4 w-4 text-sky-500" />
              2. RootCause Interpretations (Stage 8 Evidence-Verified)
            </h3>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 font-bold">
              {brief.providerMode === "deterministic_fallback"
                ? "Deterministic Synthesis"
                : "Verified AI Interpretation"}
            </span>
          </div>

          {brief.aiInterpretations.length === 0 ? (
            <p className="text-xs text-muted-foreground p-4 rounded-xl border border-border bg-muted/20">
              No interpretive claims cleared Stage 8 evidence validation. Rely on the Measured Facts above.
            </p>
          ) : (
            <div className="space-y-3">
              {brief.aiInterpretations.map((interp) => (
                <div
                  key={interp.findingId}
                  className="p-4 rounded-xl border border-border bg-muted/20 space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sky-600 dark:text-sky-400">
                        {interp.findingId}
                      </span>
                      <h4 className="font-bold text-foreground">{interp.title}</h4>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {confidenceBadge(interp.confidenceLevel)}
                      {interp.evidenceRefs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() =>
                            setInspectedEvidenceId(inspectedEvidenceId === ref ? null : ref)
                          }
                          className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-background border border-border text-foreground hover:border-foreground/50 cursor-pointer"
                        >
                          {ref}
                        </button>
                      ))}
                    </div>
                  </div>

                  <p className="text-foreground leading-relaxed">{interp.interpretation}</p>

                  <div className="p-2.5 rounded-lg bg-background border border-border/80 text-[11px] text-muted-foreground">
                    <strong className="text-foreground">Causal Caveat: </strong>
                    {interp.causalCaveat}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 3: Prioritised Recommendations */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            3. Prioritised Action Recommendations
          </h3>

          {brief.recommendations.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              No recommendations cleared evidence verification.
            </p>
          ) : (
            <div className="space-y-2.5">
              {brief.recommendations.map((rec) => (
                <div
                  key={rec.recommendationId}
                  className="p-4 rounded-xl border border-border bg-background space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-bold",
                          rec.priority === "P1"
                            ? "bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30"
                            : "bg-muted text-foreground border border-border"
                        )}
                      >
                        {rec.priority}
                      </span>
                      <span className="font-bold text-foreground">{rec.recommendationId}</span>
                      <span className="text-muted-foreground">
                        Target: {rec.targetSegmentOrMetric}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {rec.supportingEvidenceRefs.map((ref) => (
                        <button
                          key={ref}
                          type="button"
                          onClick={() =>
                            setInspectedEvidenceId(inspectedEvidenceId === ref ? null : ref)
                          }
                          className="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-muted border border-border text-foreground hover:border-foreground/50 cursor-pointer"
                        >
                          {ref}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="font-semibold text-foreground">{rec.action}</p>
                  <p className="text-muted-foreground">
                    <strong>Expected Impact:</strong> {rec.expectedImpact}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 4: Limitations & Missing-Data Disclosures */}
        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
            <Info className="h-4 w-4" />
            <span>4. Disclosed Limitations, Assumptions &amp; Missing Data</span>
          </div>
          <ul className="list-disc list-inside space-y-1 text-muted-foreground leading-relaxed">
            {brief.limitationsAndDisclosures.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
