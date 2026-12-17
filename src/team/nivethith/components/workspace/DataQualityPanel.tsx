import React, { useState, useEffect } from "react";
import {
  ShieldAlert,
  CheckCircle2,
  Sparkles,
  Eye,
  History,
  BarChart2,
  RefreshCw,
} from "lucide-react";
import type {
  CleaningOperationSpec,
  CleaningPreviewResponse,
  ColumnProfile,
  DatasetRecord,
  QualityIssue,
} from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";

interface DataQualityPanelProps {
  dataset: DatasetRecord;
  selectedVersionId: string;
  cleaningPreview: CleaningPreviewResponse | null;
  isBusy: boolean;
  onPreviewCleaning: (ops: CleaningOperationSpec[]) => Promise<void>;
  onApplyCleaning: (ops: CleaningOperationSpec[]) => Promise<void>;
  onClearPreview: () => void;
}

function serializeOpKey(op: CleaningOperationSpec): string {
  return `${op.op}::${op.column || "*"}::${op.params?.caseMode || ""}`;
}

export const DataQualityPanel: React.FC<DataQualityPanelProps> = ({
  dataset,
  selectedVersionId,
  cleaningPreview,
  isBusy,
  onPreviewCleaning,
  onApplyCleaning,
  onClearPreview,
}) => {
  const versionMeta =
    dataset.versions.find((v) => v.versionId === selectedVersionId) ||
    dataset.versions[dataset.versions.length - 1];

  const profile = versionMeta.profile;
  const [selectedOpMap, setSelectedOpMap] = useState<Record<string, CleaningOperationSpec>>({});
  const [inspectedColName, setInspectedColName] = useState<string>(
    profile.columns[0]?.name || ""
  );

  // Default-select safe hygiene fixes (deduplication, whitespace/case normalization, type coercion, primary imputation);
  // keep value-altering outlier clipping and row-dropping unchecked (opt-in) so genuine KPI anomalies are never clipped accidentally.
  useEffect(() => {
    const defaults: Record<string, CleaningOperationSpec> = {};
    for (const issue of profile.qualityIssues) {
      if (issue.type === "numeric_outliers") {
        continue;
      }
      if (issue.type === "missing_values" && issue.suggestedOperations.length > 0) {
        const primary = issue.suggestedOperations[0];
        if (primary.op !== "drop_rows_with_null") {
          defaults[serializeOpKey(primary)] = primary;
        }
      } else {
        for (const op of issue.suggestedOperations) {
          if (op.op !== "clip_iqr_outliers" && op.op !== "drop_rows_with_null") {
            defaults[serializeOpKey(op)] = op;
          }
        }
      }
    }
    setSelectedOpMap(defaults);
    onClearPreview();
    if (!profile.columns.some((c) => c.name === inspectedColName)) {
      setInspectedColName(profile.columns[0]?.name || "");
    }
  }, [versionMeta.versionId]);

  const toggleOperation = (op: CleaningOperationSpec) => {
    const key = serializeOpKey(op);
    setSelectedOpMap((prev) => {
      const next = { ...prev };
      if (next[key]) {
        delete next[key];
      } else {
        // Prevent conflicting missing-value operations on the exact same column
        if (
          op.column &&
          (op.op === "impute_numeric_median" ||
            op.op === "impute_numeric_mean" ||
            op.op === "impute_categorical_mode" ||
            op.op === "drop_rows_with_null")
        ) {
          for (const existingKey of Object.keys(next)) {
            const existing = next[existingKey];
            if (
              existing.column === op.column &&
              (existing.op.startsWith("impute_") || existing.op === "drop_rows_with_null")
            ) {
              delete next[existingKey];
            }
          }
        }
        next[key] = op;
      }
      return next;
    });
    onClearPreview();
  };

  const selectedOperations = Object.values(selectedOpMap);
  const inspectedCol: ColumnProfile | undefined =
    profile.columns.find((c) => c.name === inspectedColName) || profile.columns[0];

  const severityStyles: Record<QualityIssue["severity"], string> = {
    high: "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30",
    medium: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
    low: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/30",
  };

  return (
    <div className="space-y-6">
      {/* 1. Column Profiling & Distribution Explorer */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-4 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <BarChart2 className="h-4 w-4 text-emerald-500" />
              Deterministic Column Profiles — {dataset.name} (v{versionMeta.versionNumber})
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Click any column row to inspect quantiles, standard deviation, outlier counts, or top category distributions.
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded-lg bg-muted border border-border text-foreground font-semibold">
            Quality Score: {profile.qualityScore}%
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Column Summary Table */}
          <div className="lg:col-span-7 rounded-xl border border-border overflow-x-auto max-h-80">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead className="sticky top-0 bg-muted border-b border-border">
                <tr className="text-[10px] uppercase text-muted-foreground">
                  <th className="p-2.5 font-semibold">Column</th>
                  <th className="p-2.5 font-semibold">Type</th>
                  <th className="p-2.5 font-semibold">Missing</th>
                  <th className="p-2.5 font-semibold">Unique</th>
                  <th className="p-2.5 font-semibold">Duplicates</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50 bg-background">
                {profile.columns.map((col) => {
                  const active = col.name === inspectedCol?.name;
                  return (
                    <tr
                      key={col.name}
                      onClick={() => setInspectedColName(col.name)}
                      className={cn(
                        "cursor-pointer transition-colors",
                        active ? "bg-foreground/10 font-semibold" : "hover:bg-muted/40"
                      )}
                    >
                      <td className="p-2.5 text-foreground">{col.name}</td>
                      <td className="p-2.5">
                        <span className="px-1.5 py-0.5 rounded bg-muted border border-border text-[10px]">
                          {col.inferredType}
                        </span>
                      </td>
                      <td className="p-2.5">
                        <span
                          className={cn(
                            col.nullCount > 0
                              ? "text-amber-600 dark:text-amber-400 font-bold"
                              : "text-emerald-600 dark:text-emerald-400"
                          )}
                        >
                          {col.nullCount} ({col.nullPct}%)
                        </span>
                      </td>
                      <td className="p-2.5 text-foreground">{col.uniqueCount}</td>
                      <td className="p-2.5 text-muted-foreground">{col.duplicateCount}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Selected Column Distribution Inspector */}
          {inspectedCol && (
            <div className="lg:col-span-5 rounded-xl border border-border bg-muted/20 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-xs font-bold font-mono text-foreground">
                  {inspectedCol.name}
                </span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-background border border-border text-muted-foreground">
                  {inspectedCol.inferredType}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs font-mono">
                <div className="p-2 rounded-lg bg-background border border-border">
                  <span className="text-[10px] text-muted-foreground block">Non-Null</span>
                  <span className="font-bold text-foreground">{inspectedCol.nonNullCount}</span>
                </div>
                <div className="p-2 rounded-lg bg-background border border-border">
                  <span className="text-[10px] text-muted-foreground block">Missing</span>
                  <span className="font-bold text-foreground">{inspectedCol.nullCount}</span>
                </div>
                <div className="p-2 rounded-lg bg-background border border-border">
                  <span className="text-[10px] text-muted-foreground block">Unique</span>
                  <span className="font-bold text-foreground">{inspectedCol.uniqueCount}</span>
                </div>
              </div>

              {inspectedCol.numericStats && (
                <div className="space-y-2 pt-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground font-bold block">
                    Numeric Distribution &amp; Quantiles
                  </span>
                  <div className="grid grid-cols-3 gap-2 text-[11px] font-mono">
                    <div className="p-2 rounded bg-background border border-border">
                      <span className="text-[9px] text-muted-foreground block">Min</span>
                      <strong>{inspectedCol.numericStats.min}</strong>
                    </div>
                    <div className="p-2 rounded bg-background border border-border">
                      <span className="text-[9px] text-muted-foreground block">Median (Q2)</span>
                      <strong>{inspectedCol.numericStats.median}</strong>
                    </div>
                    <div className="p-2 rounded bg-background border border-border">
                      <span className="text-[9px] text-muted-foreground block">Max</span>
                      <strong>{inspectedCol.numericStats.max}</strong>
                    </div>
                    <div className="p-2 rounded bg-background border border-border">
                      <span className="text-[9px] text-muted-foreground block">Mean</span>
                      <strong>{inspectedCol.numericStats.mean}</strong>
                    </div>
                    <div className="p-2 rounded bg-background border border-border">
                      <span className="text-[9px] text-muted-foreground block">Std Dev</span>
                      <strong>{inspectedCol.numericStats.std}</strong>
                    </div>
                    <div className="p-2 rounded bg-background border border-border">
                      <span className="text-[9px] text-muted-foreground block">IQR Outliers</span>
                      <strong
                        className={cn(
                          inspectedCol.numericStats.iqrOutlierCount > 0 &&
                            "text-amber-600 dark:text-amber-400"
                        )}
                      >
                        {inspectedCol.numericStats.iqrOutlierCount}
                      </strong>
                    </div>
                  </div>
                </div>
              )}

              {inspectedCol.topCategories && inspectedCol.topCategories.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <span className="text-[10px] font-mono uppercase text-muted-foreground font-bold block">
                    Top Frequent Values
                  </span>
                  {inspectedCol.topCategories.map((cat) => (
                    <div key={cat.value} className="space-y-0.5">
                      <div className="flex justify-between text-[11px] font-mono">
                        <span className="truncate max-w-[180px]">
                          {cat.value.replace(/ /g, "·")}
                        </span>
                        <span className="text-muted-foreground">
                          {cat.count} ({cat.pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full"
                          style={{ width: `${Math.min(100, cat.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 2. Detected Quality Findings & Suggested Corrections (SUGGESTED / PENDING) */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
          <div>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-amber-500" />
              <h3 className="text-base font-bold text-foreground">
                Detected Quality Issues &amp; Suggested Corrections
              </h3>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 font-bold">
                Suggested · Not Yet Applied
              </span>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Select deterministic corrections, run a dry-run preview to verify cell-level diffs, then apply to create an immutable cleaned version.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              disabled={selectedOperations.length === 0 || isBusy}
              onClick={() => onPreviewCleaning(selectedOperations)}
              className="rounded-xl text-xs gap-1.5"
            >
              {isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
              <span>Preview Selected ({selectedOperations.length})</span>
            </Button>

            <Button
              size="sm"
              disabled={selectedOperations.length === 0 || isBusy}
              onClick={() => onApplyCleaning(selectedOperations)}
              className="rounded-xl text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Apply &amp; Save Version v{dataset.versions.length + 1}</span>
            </Button>
          </div>
        </div>

        {profile.qualityIssues.length === 0 ? (
          <div className="p-6 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center gap-3 text-xs text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0" />
            <div>
              <strong className="font-bold block">Zero Remaining Data-Quality Defects Detected</strong>
              <span>
                Version v{versionMeta.versionNumber} achieved a 100% deterministic quality score and is ready for schema mapping, joining, and KPI analysis.
              </span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {profile.qualityIssues.map((issue) => (
              <div
                key={issue.id}
                className="p-4 rounded-xl border border-border bg-muted/20 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        "text-[10px] font-mono uppercase px-2 py-0.5 rounded border font-bold",
                        severityStyles[issue.severity]
                      )}
                    >
                      {issue.severity}
                    </span>
                    <span className="text-xs font-bold font-mono text-foreground">
                      {issue.column ? `Column: ${issue.column}` : "Table-Wide Check"}
                    </span>
                    <span className="text-[11px] font-mono text-muted-foreground">
                      ({issue.affectedCount} affected · {issue.affectedPct}%)
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-muted-foreground">
                    Rule: {issue.type}
                  </span>
                </div>

                <p className="text-xs text-foreground leading-relaxed">{issue.description}</p>

                {issue.suggestedOperations.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    {issue.suggestedOperations.map((op) => {
                      const key = serializeOpKey(op);
                      const checked = Boolean(selectedOpMap[key]);
                      return (
                        <label
                          key={key}
                          className={cn(
                            "flex items-start gap-2.5 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors",
                            checked
                              ? "bg-background border-foreground/40 shadow-xs"
                              : "bg-background/50 border-border/70 text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleOperation(op)}
                            className="mt-0.5 accent-emerald-600"
                          />
                          <div className="flex-1">
                            <span className="font-mono font-semibold text-foreground">
                              {op.op}
                              {op.column ? `(${op.column})` : ""}
                              {op.params?.caseMode ? ` [${op.params.caseMode}]` : ""}
                            </span>
                            {op.rationale && (
                              <span className="block text-[11px] text-muted-foreground mt-0.5">
                                {op.rationale}
                              </span>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 3. Dry-Run Cleaning Preview Diffs (DISTINCT FROM APPLIED) */}
      {cleaningPreview && (
        <div className="rounded-2xl border-2 border-sky-500/40 bg-sky-500/5 p-6 space-y-4 shadow-md">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-sky-500/20">
            <div>
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4 text-sky-500" />
                <h3 className="text-sm font-bold text-foreground">
                  Correction Dry-Run Preview
                </h3>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-sky-500/20 text-sky-700 dark:text-sky-300 font-bold">
                  Preview Only · Version v{versionMeta.versionNumber} Unchanged
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Inspect exact row and cell changes below before committing Version v{dataset.versions.length + 1}.
              </p>
            </div>

            <Button
              size="sm"
              disabled={isBusy}
              onClick={() => onApplyCleaning(selectedOperations)}
              className="rounded-xl text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Confirm &amp; Apply Changes</span>
            </Button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div className="p-3 rounded-xl bg-background border border-border">
              <span className="text-[10px] text-muted-foreground block">Rows Before → After</span>
              <strong className="text-sm text-foreground">
                {cleaningPreview.rowsBefore} → {cleaningPreview.rowsAfter}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-background border border-border">
              <span className="text-[10px] text-muted-foreground block">Rows Dropped</span>
              <strong className="text-sm text-amber-600 dark:text-amber-400">
                {cleaningPreview.rowsDropped}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-background border border-border">
              <span className="text-[10px] text-muted-foreground block">Cells Modified</span>
              <strong className="text-sm text-sky-600 dark:text-sky-400">
                {cleaningPreview.cellsModified}
              </strong>
            </div>
            <div className="p-3 rounded-xl bg-background border border-border">
              <span className="text-[10px] text-muted-foreground block">Projected Quality</span>
              <strong className="text-sm text-emerald-600 dark:text-emerald-400">
                {profile.qualityScore}% → {cleaningPreview.projectedQualityScore}%
              </strong>
            </div>
          </div>

          {cleaningPreview.diffs.length > 0 && (
            <div className="rounded-xl border border-border bg-background overflow-x-auto max-h-72">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead className="sticky top-0 bg-muted border-b border-border text-[10px] uppercase text-muted-foreground">
                  <tr>
                    <th className="p-2.5">Row #</th>
                    <th className="p-2.5">Action</th>
                    <th className="p-2.5">Column(s)</th>
                    <th className="p-2.5">Before</th>
                    <th className="p-2.5">After</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {cleaningPreview.diffs.map((diff, idx) => (
                    <tr key={idx} className="hover:bg-muted/20">
                      <td className="p-2.5 text-muted-foreground">#{diff.rowIndex}</td>
                      <td className="p-2.5">
                        <span
                          className={cn(
                            "px-1.5 py-0.5 rounded text-[10px] font-bold uppercase",
                            diff.action === "dropped"
                              ? "bg-rose-500/15 text-rose-600 dark:text-rose-400"
                              : "bg-sky-500/15 text-sky-600 dark:text-sky-400"
                          )}
                        >
                          {diff.action}
                        </span>
                      </td>
                      <td className="p-2.5 text-foreground">
                        {diff.action === "dropped"
                          ? "(entire duplicate/null row)"
                          : diff.changedColumns.join(", ")}
                      </td>
                      <td className="p-2.5 text-rose-600 dark:text-rose-400">
                        {diff.action === "dropped"
                          ? JSON.stringify(diff.before).slice(0, 70) + "…"
                          : diff.changedColumns
                              .map((c) => `${c}: ${diff.before[c] === null ? "NULL" : `'${String(diff.before[c]).replace(/ /g, "·")}'`}`)
                              .join("; ")}
                      </td>
                      <td className="p-2.5 text-emerald-600 dark:text-emerald-400 font-semibold">
                        {diff.action === "dropped" || !diff.after
                          ? "REMOVED"
                          : diff.changedColumns
                              .map((c) => `${c}: ${diff.after![c] === null ? "NULL" : `'${String(diff.after![c])}'`}`)
                              .join("; ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Applied Transformations & Immutable Audit Lineage (APPLIED) */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-4 shadow-sm">
        <div className="flex items-center justify-between pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-500" />
            <h3 className="text-sm font-bold text-foreground">
              Applied Cleaning Lineage &amp; Audit Trail
            </h3>
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-bold">
              Applied &amp; Committed ({dataset.cleaningHistory.length})
            </span>
          </div>
        </div>

        {dataset.cleaningHistory.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No transformations have been applied to this dataset yet. Original raw data is preserved as <strong>v1</strong>.
          </p>
        ) : (
          <div className="space-y-2.5">
            {dataset.cleaningHistory.map((entry) => (
              <div
                key={entry.auditId}
                className="p-3.5 rounded-xl border border-emerald-500/25 bg-emerald-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-mono">
                    <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                      v{entry.fromVersionNumber} → v{entry.toVersionNumber}
                    </span>
                    <span className="text-muted-foreground text-[11px]">
                      {new Date(entry.appliedAt).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="text-foreground font-medium">{entry.summary}</p>
                </div>
                <div className="font-mono text-[11px] text-muted-foreground shrink-0">
                  Rows: <strong className="text-foreground">{entry.rowsBefore} → {entry.rowsAfter}</strong> · Cells Modified:{" "}
                  <strong className="text-foreground">{entry.cellsModified}</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
