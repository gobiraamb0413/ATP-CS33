import React, { useState } from "react";
import {
  TrendingUp,
  Play,
  Filter,
  Plus,
  Trash2,
  ShieldCheck,
  Info,
  RefreshCw,
  ArrowRight,
} from "lucide-react";
import type {
  AnalysisFilter,
  AnalysisResult,
  DatasetRecord,
  EvidenceRecord,
  SemanticFieldMapping,
} from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";

interface DeterministicAnalysisPanelProps {
  dataset: DatasetRecord;
  selectedVersionId: string;
  activeMapping: SemanticFieldMapping | null;
  analysisResult: AnalysisResult | null;
  isBusy: boolean;
  onRunAnalysis: (filters: AnalysisFilter[]) => Promise<void>;
  onGoToMapping: () => void;
  onProceedToRootCause: () => void;
}

export const DeterministicAnalysisPanel: React.FC<DeterministicAnalysisPanelProps> = ({
  dataset,
  selectedVersionId,
  activeMapping,
  analysisResult,
  isBusy,
  onRunAnalysis,
  onGoToMapping,
  onProceedToRootCause,
}) => {
  const versionMeta =
    dataset.versions.find((v) => v.versionId === selectedVersionId) ||
    dataset.versions[dataset.versions.length - 1];

  const [filters, setFilters] = useState<AnalysisFilter[]>([]);
  const [filterCol, setFilterCol] = useState<string>(versionMeta.columnNames[0] || "");
  const [filterOp, setFilterOp] = useState<AnalysisFilter["op"]>("eq");
  const [filterVal, setFilterVal] = useState<string>("");
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string>("");

  if (!activeMapping || activeMapping.datasetVersionId !== versionMeta.versionId) {
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-3 shadow-sm">
        <h3 className="text-base font-bold text-foreground">
          Field Mapping Required for Version v{versionMeta.versionNumber}
        </h3>
        <p className="text-xs text-muted-foreground max-w-md mx-auto">
          Validate and save a semantic field mapping in Step 3 before executing deterministic KPI and variance calculations.
        </p>
        <Button size="sm" onClick={onGoToMapping} className="rounded-xl text-xs">
          Go to Step 3: Map &amp; Link Datasets
        </Button>
      </div>
    );
  }

  const handleAddFilter = () => {
    if (!filterCol || filterVal.trim() === "") return;
    const colProf = versionMeta.profile.columns.find((c) => c.name === filterCol);
    let parsedVal: string | number | boolean = filterVal.trim();
    if (colProf?.inferredType === "number" && !isNaN(Number(parsedVal))) {
      parsedVal = Number(parsedVal);
    } else if (parsedVal.toLowerCase() === "true") {
      parsedVal = true;
    } else if (parsedVal.toLowerCase() === "false") {
      parsedVal = false;
    }
    setFilters((prev) => [...prev, { column: filterCol, op: filterOp, value: parsedVal }]);
    setFilterVal("");
  };

  const selectedEvidence: EvidenceRecord | undefined =
    analysisResult?.evidenceRecords.find((e) => e.evidenceId === selectedEvidenceId) ||
    analysisResult?.evidenceRecords[0];

  return (
    <div className="space-y-6">
      {/* Execution & Filter Control Bar */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-4 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-3 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-500" />
              Deterministic KPI, Period Variance &amp; Driver Engine
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5 font-mono">
              Target: <strong>{activeMapping.kpiAggregation.toUpperCase()}({activeMapping.primaryKpiColumn})</strong>
              {activeMapping.timestampColumn ? ` · Period: ${activeMapping.timestampColumn}` : ""}
              {activeMapping.segmentColumns.length > 0
                ? ` · Segments: ${activeMapping.segmentColumns.join(", ")}`
                : ""}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              disabled={isBusy}
              onClick={() => onRunAnalysis(filters)}
              className="rounded-xl text-xs gap-2"
            >
              {isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              <span>{isBusy ? "Calculating..." : "Run Deterministic Analysis"}</span>
            </Button>

            {analysisResult && (
              <Button
                size="sm"
                onClick={onProceedToRootCause}
                className="rounded-xl text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <span>Proceed to RootCause Diagnostics</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* Traceable Filter Builder */}
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 text-muted-foreground font-semibold">
            <Filter className="h-3.5 w-3.5" />
            <span>Optional Deterministic Row Filters (Recorded in Evidence Lineage):</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterCol}
              onChange={(e) => setFilterCol(e.target.value)}
              className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
            >
              {versionMeta.columnNames.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={filterOp}
              onChange={(e) => setFilterOp(e.target.value as AnalysisFilter["op"])}
              className="rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
            >
              <option value="eq">= (eq)</option>
              <option value="neq">!= (neq)</option>
              <option value="gt">&gt; (gt)</option>
              <option value="gte">&gt;= (gte)</option>
              <option value="lt">&lt; (lt)</option>
              <option value="lte">&lt;= (lte)</option>
            </select>

            <input
              type="text"
              value={filterVal}
              onChange={(e) => setFilterVal(e.target.value)}
              placeholder="Filter value (e.g. Enterprise)"
              className="rounded-lg border border-border bg-background px-3 py-1.5 font-mono text-xs text-foreground w-48"
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddFilter}
              className="h-8 rounded-lg text-xs gap-1"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Filter
            </Button>
          </div>

          {filters.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {filters.map((f, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-muted border border-border font-mono text-[11px] text-foreground"
                >
                  <span>
                    {f.column} {f.op} {String(f.value)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFilters((prev) => prev.filter((_, i) => i !== idx))}
                    className="text-muted-foreground hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Deterministic Analysis Results */}
      {analysisResult && (
        <div className="space-y-6">
          {/* 1. KPI Summary & Period Shift Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-3 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase font-mono text-muted-foreground">
                  Global KPI Summary ({analysisResult.kpiSummary.kpiColumn})
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted border border-border">
                  n = {analysisResult.kpiSummary.validCount} valid ({analysisResult.kpiSummary.nullCount} null)
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-xs">
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <span className="text-[10px] text-muted-foreground block uppercase">
                    {analysisResult.kpiSummary.aggregation}
                  </span>
                  <strong className="text-base text-foreground">
                    {analysisResult.kpiSummary.primaryValue.toLocaleString()}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <span className="text-[10px] text-muted-foreground block uppercase">Mean</span>
                  <strong className="text-base text-foreground">
                    {analysisResult.kpiSummary.mean.toLocaleString()}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <span className="text-[10px] text-muted-foreground block uppercase">Median</span>
                  <strong className="text-base text-foreground">
                    {analysisResult.kpiSummary.median.toLocaleString()}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-muted/30 border border-border">
                  <span className="text-[10px] text-muted-foreground block uppercase">Std Dev</span>
                  <strong className="text-base text-foreground">
                    {analysisResult.kpiSummary.std.toLocaleString()}
                  </strong>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-5 space-y-3 shadow-sm">
              <span className="text-xs font-bold uppercase font-mono text-muted-foreground block">
                Period-over-Period Comparison
              </span>
              {analysisResult.periodComparison.available ? (
                <div className="space-y-2 font-mono text-xs">
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>
                      Baseline ({analysisResult.periodComparison.baselineLabel}, n=
                      {analysisResult.periodComparison.baselineRowCount})
                    </span>
                    <strong className="text-foreground">
                      {analysisResult.periodComparison.baselineValue?.toLocaleString()}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>
                      Comparison ({analysisResult.periodComparison.comparisonLabel}, n=
                      {analysisResult.periodComparison.comparisonRowCount})
                    </span>
                    <strong className="text-foreground">
                      {analysisResult.periodComparison.comparisonValue?.toLocaleString()}
                    </strong>
                  </div>
                  <div className="pt-2 border-t border-border flex items-center justify-between">
                    <span className="font-sans font-semibold text-foreground">Net Period Delta</span>
                    <span
                      className={cn(
                        "text-sm font-bold",
                        (analysisResult.periodComparison.absoluteDelta ?? 0) >= 0
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400"
                      )}
                    >
                      {(analysisResult.periodComparison.absoluteDelta ?? 0) >= 0 ? "+" : ""}
                      {analysisResult.periodComparison.absoluteDelta?.toLocaleString()}
                      {analysisResult.periodComparison.percentDelta !== null &&
                      analysisResult.periodComparison.percentDelta !== undefined
                        ? ` (${analysisResult.periodComparison.percentDelta >= 0 ? "+" : ""}${
                            analysisResult.periodComparison.percentDelta
                          }%)`
                        : ""}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {analysisResult.periodComparison.reasonIfUnavailable}
                </p>
              )}
            </div>
          </div>

          {/* 2. Segment Breakdown & Contribution to Change */}
          {analysisResult.segmentBreakdowns.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-6 space-y-3 shadow-sm">
              <h3 className="text-sm font-bold text-foreground">
                Segment Breakdown &amp; Variance Contribution
              </h3>
              <div className="rounded-xl border border-border overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead className="bg-muted border-b border-border text-[10px] uppercase text-muted-foreground">
                    <tr>
                      <th className="p-2.5">Dimension</th>
                      <th className="p-2.5">Segment</th>
                      <th className="p-2.5">Rows (n)</th>
                      <th className="p-2.5">KPI Value</th>
                      <th className="p-2.5">Share %</th>
                      {analysisResult.periodComparison.available && (
                        <>
                          <th className="p-2.5">Baseline → Comparison</th>
                          <th className="p-2.5">Period Delta</th>
                          <th className="p-2.5">% of Total Change</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {analysisResult.segmentBreakdowns.map((seg, idx) => (
                      <tr key={idx} className="hover:bg-muted/20">
                        <td className="p-2.5 text-muted-foreground">{seg.segmentColumn}</td>
                        <td className="p-2.5 font-bold text-foreground">{seg.segmentValue}</td>
                        <td className="p-2.5">{seg.rowCount}</td>
                        <td className="p-2.5">{seg.kpiValue.toLocaleString()}</td>
                        <td className="p-2.5">{seg.shareOfTotalPct}%</td>
                        {analysisResult.periodComparison.available && (
                          <>
                            <td className="p-2.5 text-muted-foreground">
                              {seg.baselineValue?.toLocaleString()} → {seg.comparisonValue?.toLocaleString()}
                            </td>
                            <td
                              className={cn(
                                "p-2.5 font-bold",
                                (seg.periodDelta ?? 0) < 0
                                  ? "text-rose-600 dark:text-rose-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                              )}
                            >
                              {(seg.periodDelta ?? 0) >= 0 ? "+" : ""}
                              {seg.periodDelta?.toLocaleString()}
                            </td>
                            <td className="p-2.5">
                              {seg.contributionToChangePct !== null &&
                              seg.contributionToChangePct !== undefined
                                ? `${seg.contributionToChangePct}%`
                                : "n/a"}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. Product Usage & Customer Outcome Driver Attribution */}
          {analysisResult.driverAttributions.length > 0 && (
            <div className="rounded-2xl border border-border bg-card p-6 space-y-3 shadow-sm">
              <h3 className="text-sm font-bold text-foreground">
                Product Usage &amp; Customer Outcome Driver Attribution (vs.{" "}
                <span className="font-mono">{analysisResult.kpiSummary.kpiColumn}</span>)
              </h3>
              <div className="rounded-xl border border-border overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead className="bg-muted border-b border-border text-[10px] uppercase text-muted-foreground">
                    <tr>
                      <th className="p-2.5">Driver Column</th>
                      <th className="p-2.5">Role</th>
                      <th className="p-2.5">Paired n</th>
                      <th className="p-2.5">Pearson r</th>
                      <th className="p-2.5">Spearman ρ</th>
                      <th className="p-2.5">Association</th>
                      <th className="p-2.5">Low vs High Group Mean KPI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {analysisResult.driverAttributions.map((drv) => (
                      <tr key={drv.driverColumn} className="hover:bg-muted/20">
                        <td className="p-2.5 font-bold text-foreground">{drv.driverColumn}</td>
                        <td className="p-2.5">
                          <span className="px-1.5 py-0.5 rounded bg-muted border border-border text-[10px]">
                            {drv.role}
                          </span>
                        </td>
                        <td className="p-2.5">{drv.sampleSize}</td>
                        {drv.status === "computed" ? (
                          <>
                            <td className="p-2.5">{drv.pearsonR}</td>
                            <td className="p-2.5">{drv.spearmanRho}</td>
                            <td className="p-2.5">
                              <span
                                className={cn(
                                  "px-2 py-0.5 rounded text-[10px] font-bold uppercase",
                                  drv.strength === "strong"
                                    ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                    : drv.strength === "moderate"
                                      ? "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                                      : "bg-muted text-muted-foreground"
                                )}
                              >
                                {drv.strength} {drv.direction}
                              </span>
                            </td>
                            <td className="p-2.5 text-muted-foreground">
                              ≤{drv.groupSplitThreshold}: <strong className="text-foreground">{drv.lowGroupMeanTarget}</strong>{" "}
                              | &gt;{drv.groupSplitThreshold}:{" "}
                              <strong className="text-foreground">{drv.highGroupMeanTarget}</strong>
                            </td>
                          </>
                        ) : (
                          <td colSpan={4} className="p-2.5 font-sans text-amber-600 dark:text-amber-400">
                            Insufficient data: {drv.reason}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 4. Traceable Evidence Records & Assumptions */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 rounded-2xl border border-border bg-card p-5 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 pb-2 border-b border-border">
                <ShieldCheck className="h-4 w-4 text-emerald-500" />
                <h3 className="text-sm font-bold text-foreground">
                  Generated Deterministic Evidence Ledger ({analysisResult.evidenceRecords.length})
                </h3>
              </div>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {analysisResult.evidenceRecords.map((ev) => {
                  const active = ev.evidenceId === selectedEvidence?.evidenceId;
                  return (
                    <button
                      key={ev.evidenceId}
                      type="button"
                      onClick={() => setSelectedEvidenceId(ev.evidenceId)}
                      className={cn(
                        "w-full text-left p-3 rounded-xl border text-xs transition-colors cursor-pointer space-y-1",
                        active
                          ? "bg-muted/60 border-foreground/40 shadow-xs"
                          : "bg-background hover:bg-muted/30 border-border"
                      )}
                    >
                      <div className="flex items-center justify-between font-mono">
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {ev.evidenceId}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {ev.category} · n={ev.sampleSize}
                        </span>
                      </div>
                      <div className="font-semibold text-foreground">{ev.title}</div>
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {ev.measuredFact}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              {selectedEvidence && (
                <div className="rounded-2xl border border-border bg-card p-5 space-y-2.5 shadow-sm text-xs">
                  <div className="flex items-center justify-between border-b border-border pb-2 font-mono">
                    <strong className="text-foreground">{selectedEvidence.evidenceId} Trace</strong>
                    <span className="text-[10px] text-muted-foreground">
                      Cols: {selectedEvidence.columnsUsed.join(", ")}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                      Formula / Method
                    </span>
                    <span className="font-mono text-[11px] text-foreground">
                      {selectedEvidence.formulaOrMethod}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase text-muted-foreground block">
                      Filters Applied
                    </span>
                    <span className="font-mono text-[11px] text-foreground">
                      {selectedEvidence.filtersApplied.join(" AND ")}
                    </span>
                  </div>
                  {selectedEvidence.supportingRows.length > 0 && (
                    <div className="pt-1">
                      <span className="text-[10px] font-mono uppercase text-muted-foreground block mb-1">
                        Supporting Sample Rows
                      </span>
                      <pre className="p-2.5 rounded-lg bg-muted/40 border border-border overflow-x-auto text-[10px] font-mono text-foreground">
                        {JSON.stringify(selectedEvidence.supportingRows, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-2xl border border-border bg-card p-5 space-y-2 shadow-sm text-xs">
                <div className="flex items-center gap-1.5 font-bold text-foreground">
                  <Info className="h-3.5 w-3.5 text-amber-500" />
                  <span>Recorded Assumptions &amp; Caveats</span>
                </div>
                {analysisResult.assumptionsAndLimitations.length === 0 ? (
                  <p className="text-muted-foreground">
                    No missing-data warnings or caveats recorded on this version.
                  </p>
                ) : (
                  <ul className="list-disc list-inside space-y-1 text-muted-foreground leading-relaxed">
                    {analysisResult.assumptionsAndLimitations.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
