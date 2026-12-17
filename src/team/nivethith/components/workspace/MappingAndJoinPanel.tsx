import React, { useState, useEffect } from "react";
import {
  GitMerge,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Eye,
  Database,
  ArrowRight,
  RefreshCw,
  Sliders,
} from "lucide-react";
import type {
  DatasetRecord,
  JoinApplyRequest,
  JoinPreviewRequest,
  JoinValidationResult,
  SemanticFieldMapping,
  SemanticFieldMappingInput,
} from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";

interface MappingAndJoinPanelProps {
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord;
  selectedVersionId: string;
  activeMapping: SemanticFieldMapping | null;
  suggestedMapping: SemanticFieldMappingInput | null;
  joinPreview: JoinValidationResult | null;
  isBusy: boolean;
  onLoadSample: (sampleKey: "saas_accounts_billing" | "product_usage_support") => Promise<void>;
  onPreviewJoin: (req: JoinPreviewRequest) => Promise<void>;
  onApplyJoin: (req: JoinApplyRequest) => Promise<void>;
  onClearJoinPreview: () => void;
  onSaveMapping: (input: SemanticFieldMappingInput) => Promise<void>;
  onProceedToAnalysis: () => void;
}

export const MappingAndJoinPanel: React.FC<MappingAndJoinPanelProps> = ({
  datasets,
  activeDataset,
  selectedVersionId,
  activeMapping,
  suggestedMapping,
  joinPreview,
  isBusy,
  onLoadSample,
  onPreviewJoin,
  onApplyJoin,
  onClearJoinPreview,
  onSaveMapping,
  onProceedToAnalysis,
}) => {
  const versionMeta =
    activeDataset.versions.find((v) => v.versionId === selectedVersionId) ||
    activeDataset.versions[activeDataset.versions.length - 1];

  // --- Join Builder State ---
  const otherDatasets = datasets.filter((d) => d.datasetId !== activeDataset.datasetId);
  const [rightDatasetId, setRightDatasetId] = useState<string>(otherDatasets[0]?.datasetId || "");
  const rightDataset = datasets.find((d) => d.datasetId === rightDatasetId) || otherDatasets[0] || null;
  const rightVersionMeta = rightDataset
    ? rightDataset.versions.find((v) => v.versionId === rightDataset.activeVersionId) ||
      rightDataset.versions[rightDataset.versions.length - 1]
    : null;

  const [leftKey, setLeftKey] = useState<string>("");
  const [rightKey, setRightKey] = useState<string>("");
  const [joinType, setJoinType] = useState<"left" | "inner">("left");
  const [joinedName, setJoinedName] = useState<string>("");

  useEffect(() => {
    if (otherDatasets.length > 0 && !otherDatasets.some((d) => d.datasetId === rightDatasetId)) {
      setRightDatasetId(otherDatasets[0].datasetId);
    }
  }, [datasets, activeDataset.datasetId]);

  useEffect(() => {
    if (!rightVersionMeta) return;
    const rightCols = rightVersionMeta.columnNames;
    const sharedKey =
      versionMeta.columnNames.find(
        (c) => rightCols.includes(c) && /(record_key|account_id|id|_key)$/i.test(c)
      ) ||
      versionMeta.columnNames.find((c) => rightCols.includes(c));

    setLeftKey(sharedKey || versionMeta.columnNames[0] || "");
    setRightKey(sharedKey || rightCols[0] || "");
    setJoinedName(`${activeDataset.name} + ${rightDataset?.name || "Linked"}`);
    onClearJoinPreview();
  }, [activeDataset.datasetId, versionMeta.versionId, rightDataset?.datasetId]);

  // --- Semantic Field Mapping State ---
  const [primaryKpiColumn, setPrimaryKpiColumn] = useState<string>("");
  const [kpiAggregation, setKpiAggregation] = useState<"sum" | "mean" | "median" | "rate">("sum");
  const [entityKeyColumn, setEntityKeyColumn] = useState<string>("");
  const [timestampColumn, setTimestampColumn] = useState<string>("");
  const [segmentColumns, setSegmentColumns] = useState<string[]>([]);
  const [usageMetricColumns, setUsageMetricColumns] = useState<string[]>([]);
  const [outcomeMetricColumns, setOutcomeMetricColumns] = useState<string[]>([]);

  useEffect(() => {
    const seed =
      activeMapping && activeMapping.datasetVersionId === versionMeta.versionId
        ? activeMapping
        : suggestedMapping;
    if (!seed) return;

    setPrimaryKpiColumn(seed.primaryKpiColumn || versionMeta.columnNames[0] || "");
    setKpiAggregation(seed.kpiAggregation || "sum");
    setEntityKeyColumn(seed.entityKeyColumn || "");
    setTimestampColumn(seed.timestampColumn || "");
    setSegmentColumns(seed.segmentColumns || []);
    setUsageMetricColumns(seed.usageMetricColumns || []);
    setOutcomeMetricColumns(seed.outcomeMetricColumns || []);
  }, [activeMapping?.mappingId, suggestedMapping?.datasetVersionId, versionMeta.versionId]);

  const toggleMultiCol = (
    colName: string,
    list: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter(list.includes(colName) ? list.filter((c) => c !== colName) : [...list, colName]);
  };

  const handlePreviewJoinClick = () => {
    if (!rightDataset || !rightVersionMeta) return;
    onPreviewJoin({
      leftDatasetId: activeDataset.datasetId,
      leftVersionId: versionMeta.versionId,
      rightDatasetId: rightDataset.datasetId,
      rightVersionId: rightVersionMeta.versionId,
      leftKey,
      rightKey,
      joinType,
    });
  };

  const handleApplyJoinClick = () => {
    if (!rightDataset || !rightVersionMeta) return;
    onApplyJoin({
      leftDatasetId: activeDataset.datasetId,
      leftVersionId: versionMeta.versionId,
      rightDatasetId: rightDataset.datasetId,
      rightVersionId: rightVersionMeta.versionId,
      leftKey,
      rightKey,
      joinType,
      joinedDatasetName: joinedName.trim() || undefined,
    });
  };

  const handleSaveMappingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveMapping({
      datasetId: activeDataset.datasetId,
      datasetVersionId: versionMeta.versionId,
      primaryKpiColumn,
      kpiAggregation,
      entityKeyColumn: entityKeyColumn || undefined,
      timestampColumn: timestampColumn || undefined,
      segmentColumns,
      usageMetricColumns: usageMetricColumns.filter((c) => c !== primaryKpiColumn),
      outcomeMetricColumns: outcomeMetricColumns.filter((c) => c !== primaryKpiColumn),
    });
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1: MULTI-DATASET LINKING / JOIN BUILDER */}
      <div className="rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <GitMerge className="h-4 w-4 text-indigo-500" />
              Link / Join Related Datasets (Optional Multi-Table Preparation)
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Validate join keys, null keys, duplicate keys, and exact cardinality (`1:1`, `1:N`, `N:1`, `M:N`) with a dry-run preview before materializing a linked dataset.
            </p>
          </div>
          {activeDataset.joinLineage && (
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/25 font-bold">
              Active Dataset is Linked ({activeDataset.joinLineage.cardinality} · {activeDataset.joinLineage.leftMatchPct}% match)
            </span>
          )}
        </div>

        {otherDatasets.length === 0 ? (
          <div className="p-4 rounded-xl border border-dashed border-border bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <strong className="text-foreground block">
                Only 1 dataset is currently loaded (`{activeDataset.name}`).
              </strong>
              <span className="text-muted-foreground">
                You can map fields on this single dataset directly below, or load a second dataset to link/join tables.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                disabled={isBusy}
                onClick={() =>
                  onLoadSample(
                    activeDataset.originalFileName.includes("billing")
                      ? "product_usage_support"
                      : "saas_accounts_billing"
                  )
                }
                className="rounded-xl text-xs gap-1.5"
              >
                <Database className="h-3.5 w-3.5 text-indigo-500" />
                <span>
                  Load Companion Sample (
                  {activeDataset.originalFileName.includes("billing") ? "Usage XLSX" : "Billing CSV"})
                </span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  Left Dataset (Active)
                </label>
                <div className="font-mono font-bold text-foreground truncate">
                  {activeDataset.name} (v{versionMeta.versionNumber})
                </div>
                <label className="text-[10px] text-muted-foreground block pt-1">Left Join Key</label>
                <select
                  value={leftKey}
                  onChange={(e) => {
                    setLeftKey(e.target.value);
                    onClearJoinPreview();
                  }}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                >
                  {versionMeta.columnNames.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  Right Dataset to Link
                </label>
                <select
                  value={rightDataset?.datasetId || ""}
                  onChange={(e) => {
                    setRightDatasetId(e.target.value);
                    onClearJoinPreview();
                  }}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1 font-semibold text-xs text-foreground"
                >
                  {otherDatasets.map((d) => (
                    <option key={d.datasetId} value={d.datasetId}>
                      {d.name} (v{d.activeVersionNumber})
                    </option>
                  ))}
                </select>
                <label className="text-[10px] text-muted-foreground block pt-0.5">Right Join Key</label>
                <select
                  value={rightKey}
                  onChange={(e) => {
                    setRightKey(e.target.value);
                    onClearJoinPreview();
                  }}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 font-mono text-xs text-foreground"
                >
                  {(rightVersionMeta?.columnNames || []).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1.5">
                <label className="text-[11px] font-semibold text-muted-foreground block">
                  Join Strategy
                </label>
                <select
                  value={joinType}
                  onChange={(e) => {
                    setJoinType(e.target.value as "left" | "inner");
                    onClearJoinPreview();
                  }}
                  className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-semibold text-foreground"
                >
                  <option value="left">LEFT JOIN (keep all left rows)</option>
                  <option value="inner">INNER JOIN (matched keys only)</option>
                </select>
                <p className="text-[10px] text-muted-foreground pt-1 leading-snug">
                  Colliding column names on the right table are automatically suffixed with `_right`.
                </p>
              </div>

              <div className="p-3 rounded-xl border border-border bg-muted/20 space-y-1.5 flex flex-col justify-between">
                <div>
                  <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                    Linked Dataset Name
                  </label>
                  <input
                    type="text"
                    value={joinedName}
                    onChange={(e) => setJoinedName(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs text-foreground"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy || !leftKey || !rightKey}
                  onClick={handlePreviewJoinClick}
                  className="w-full rounded-xl text-xs gap-1.5 mt-2"
                >
                  {isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                  <span>Validate &amp; Preview Join</span>
                </Button>
              </div>
            </div>

            {/* Join Validation & Preview Output */}
            {joinPreview && (
              <div
                className={cn(
                  "rounded-2xl border-2 p-5 space-y-4",
                  joinPreview.compatible
                    ? "border-indigo-500/40 bg-indigo-500/5"
                    : "border-rose-500/40 bg-rose-500/5"
                )}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
                  <div className="flex items-center gap-2 flex-wrap">
                    {joinPreview.compatible ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-500" />
                    )}
                    <span className="text-sm font-bold text-foreground">
                      Join Pre-Flight Check: {joinPreview.compatible ? "Compatible" : "Rejected"}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-background border border-border font-bold text-foreground">
                      Cardinality: {joinPreview.cardinality}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-background border border-border text-muted-foreground">
                      {joinPreview.joinType.toUpperCase()} on {joinPreview.leftKey} = {joinPreview.rightKey}
                    </span>
                  </div>

                  {joinPreview.compatible && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isBusy}
                      onClick={handleApplyJoinClick}
                      className="rounded-xl text-xs bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      <span>Materialize Linked Dataset ({joinPreview.estimatedOutputRows} rows)</span>
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs font-mono">
                  <div className="p-2.5 rounded-xl bg-background border border-border">
                    <span className="text-[10px] text-muted-foreground block">Matched Keys</span>
                    <strong>{joinPreview.matchedDistinctKeys}</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-background border border-border">
                    <span className="text-[10px] text-muted-foreground block">Left Match %</span>
                    <strong className="text-emerald-600 dark:text-emerald-400">
                      {joinPreview.leftMatchPct}%
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-background border border-border">
                    <span className="text-[10px] text-muted-foreground block">Right Match %</span>
                    <strong>{joinPreview.rightMatchPct}%</strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-background border border-border">
                    <span className="text-[10px] text-muted-foreground block">Null Keys (L / R)</span>
                    <strong>
                      {joinPreview.leftNullKeys} / {joinPreview.rightNullKeys}
                    </strong>
                  </div>
                  <div className="p-2.5 rounded-xl bg-background border border-border">
                    <span className="text-[10px] text-muted-foreground block">Output Rows</span>
                    <strong>{joinPreview.estimatedOutputRows}</strong>
                  </div>
                </div>

                {joinPreview.errors.length > 0 && (
                  <div className="space-y-1 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300">
                    {joinPreview.errors.map((err, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <XCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{err}</span>
                      </div>
                    ))}
                  </div>
                )}

                {joinPreview.warnings.length > 0 && (
                  <div className="space-y-1 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
                    {joinPreview.warnings.map((w, i) => (
                      <div key={i} className="flex items-start gap-2">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{w}</span>
                      </div>
                    ))}
                  </div>
                )}

                {joinPreview.compatible && joinPreview.previewRows.length > 0 && (
                  <div className="rounded-xl border border-border bg-background overflow-x-auto max-h-56">
                    <table className="w-full text-left border-collapse text-xs font-mono">
                      <thead className="sticky top-0 bg-muted border-b border-border text-[10px] text-muted-foreground">
                        <tr>
                          {joinPreview.previewColumns.map((col) => (
                            <th key={col} className="p-2 whitespace-nowrap font-semibold">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {joinPreview.previewRows.slice(0, 10).map((r, idx) => (
                          <tr key={idx}>
                            {joinPreview.previewColumns.map((col) => (
                              <td key={col} className="p-2 whitespace-nowrap text-foreground">
                                {r[col] === null || r[col] === undefined ? "NULL" : String(r[col])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* SECTION 2: SEMANTIC FIELD MAPPING FOR ACTIVE DATASET */}
      <form
        onSubmit={handleSaveMappingSubmit}
        className="rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <Sliders className="h-4 w-4 text-emerald-500" />
              Semantic Field Mapping — {activeDataset.name} (v{versionMeta.versionNumber})
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Bind dataset columns to KPI, temporal, segment, product-usage, and customer-outcome roles with strict type validation.
            </p>
          </div>

          {activeMapping && activeMapping.datasetVersionId === versionMeta.versionId && (
            <span className="text-[10px] font-mono px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25 font-bold">
              Saved Mapping: {activeMapping.mappingId}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="space-y-1.5">
            <label className="font-semibold text-foreground block">
              Primary KPI Column <span className="text-rose-500">*</span>
            </label>
            <select
              value={primaryKpiColumn}
              onChange={(e) => setPrimaryKpiColumn(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
            >
              {versionMeta.profile.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.inferredType})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-foreground block">KPI Aggregation Formula</label>
            <select
              value={kpiAggregation}
              onChange={(e) => setKpiAggregation(e.target.value as any)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-semibold text-foreground"
            >
              <option value="sum">SUM (Total volume / net MRR)</option>
              <option value="mean">MEAN (Arithmetic average)</option>
              <option value="median">MEDIAN (50th percentile)</option>
              <option value="rate">RATE (Proportion / mean rate)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-foreground block">
              Timestamp / Period Column (Optional)
            </label>
            <select
              value={timestampColumn}
              onChange={(e) => setTimestampColumn(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
            >
              <option value="">-- None (Cross-sectional only) --</option>
              {versionMeta.profile.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.inferredType})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="font-semibold text-foreground block">
              Entity / Account Key (Optional)
            </label>
            <select
              value={entityKeyColumn}
              onChange={(e) => setEntityKeyColumn(e.target.value)}
              className="w-full rounded-xl border border-border bg-background px-3 py-2 font-mono text-xs text-foreground"
            >
              <option value="">-- None --</option>
              {versionMeta.profile.columns.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.uniqueCount} uniq)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Multi-column Tag Pickers */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-2 text-xs">
          <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2">
            <span className="font-bold text-foreground block">
              Segment Dimensions (Cohort Breakdown)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {versionMeta.profile.columns
                .filter((c) => c.name !== primaryKpiColumn && c.name !== entityKeyColumn)
                .map((c) => {
                  const selected = segmentColumns.includes(c.name);
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => toggleMultiCol(c.name, segmentColumns, setSegmentColumns)}
                      className={cn(
                        "px-2.5 py-1 rounded-full font-mono text-[11px] border transition-colors cursor-pointer",
                        selected
                          ? "bg-foreground text-background border-foreground font-semibold"
                          : "bg-background text-muted-foreground border-border hover:text-foreground"
                      )}
                    >
                      {c.name}
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2">
            <span className="font-bold text-foreground block">
              Product Usage Metrics (Numeric Drivers)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {versionMeta.profile.columns
                .filter(
                  (c) =>
                    c.name !== primaryKpiColumn &&
                    (c.inferredType === "number" || c.inferredType === "boolean")
                )
                .map((c) => {
                  const selected = usageMetricColumns.includes(c.name);
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() =>
                        toggleMultiCol(c.name, usageMetricColumns, setUsageMetricColumns)
                      }
                      className={cn(
                        "px-2.5 py-1 rounded-full font-mono text-[11px] border transition-colors cursor-pointer",
                        selected
                          ? "bg-sky-600 text-white border-sky-600 font-semibold"
                          : "bg-background text-muted-foreground border-border hover:text-foreground"
                      )}
                    >
                      {c.name} ({c.inferredType})
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-border bg-muted/20 space-y-2">
            <span className="font-bold text-foreground block">
              Customer Outcome Metrics (Numeric Drivers)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {versionMeta.profile.columns
                .filter(
                  (c) =>
                    c.name !== primaryKpiColumn &&
                    (c.inferredType === "number" || c.inferredType === "boolean")
                )
                .map((c) => {
                  const selected = outcomeMetricColumns.includes(c.name);
                  return (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() =>
                        toggleMultiCol(c.name, outcomeMetricColumns, setOutcomeMetricColumns)
                      }
                      className={cn(
                        "px-2.5 py-1 rounded-full font-mono text-[11px] border transition-colors cursor-pointer",
                        selected
                          ? "bg-emerald-600 text-white border-emerald-600 font-semibold"
                          : "bg-background text-muted-foreground border-border hover:text-foreground"
                      )}
                    >
                      {c.name} ({c.inferredType})
                    </button>
                  );
                })}
            </div>
          </div>
        </div>

        {activeMapping &&
          activeMapping.datasetVersionId === versionMeta.versionId &&
          activeMapping.warnings.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 space-y-1 text-xs text-amber-800 dark:text-amber-300">
              {activeMapping.warnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
          <Button
            type="submit"
            variant={activeMapping?.datasetVersionId === versionMeta.versionId ? "outline" : "default"}
            size="sm"
            disabled={isBusy || !primaryKpiColumn}
            className="rounded-xl text-xs gap-1.5"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Validate &amp; Save Field Mapping</span>
          </Button>

          {activeMapping && activeMapping.datasetVersionId === versionMeta.versionId && (
            <Button
              type="button"
              size="sm"
              onClick={onProceedToAnalysis}
              className="rounded-xl text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <span>Proceed to Deterministic KPI Analysis</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </form>
    </div>
  );
};
