import React, { useState, useRef } from "react";
import {
  Upload,
  FileSpreadsheet,
  Database,
  CheckCircle2,
  AlertTriangle,
  Layers,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import type { DatasetRecord, PrimitiveCell } from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";

interface DatasetIngestPanelProps {
  datasets: DatasetRecord[];
  activeDataset: DatasetRecord | null;
  selectedVersionId: string | null;
  previewRows: Record<string, PrimitiveCell>[];
  totalRows: number;
  isBusy: boolean;
  onUploadFile: (file: File, customName?: string, sheetName?: string) => Promise<void>;
  onLoadSample: (sampleKey: "saas_accounts_billing" | "product_usage_support") => Promise<void>;
  onSelectDataset: (datasetId: string, versionId?: string) => Promise<void>;
  onSelectSheet: (datasetId: string, sheetName: string) => Promise<void>;
  onProceedToQuality: () => void;
}

export const DatasetIngestPanel: React.FC<DatasetIngestPanelProps> = ({
  datasets,
  activeDataset,
  selectedVersionId,
  previewRows,
  totalRows,
  isBusy,
  onUploadFile,
  onLoadSample,
  onSelectDataset,
  onSelectSheet,
  onProceedToQuality,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [customName, setCustomName] = useState<string>("");
  const [sheetInput, setSheetInput] = useState<string>("");
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeVersion =
    activeDataset?.versions.find((v) => v.versionId === (selectedVersionId || activeDataset.activeVersionId)) ||
    activeDataset?.versions[activeDataset.versions.length - 1] ||
    null;

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;
    await onUploadFile(
      selectedFile,
      customName.trim() || undefined,
      sheetInput.trim() || undefined
    );
    setSelectedFile(null);
    setCustomName("");
    setSheetInput("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      setSelectedFile(dropped);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Upload & Sample Ingestion Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Upload Card */}
        <form
          onSubmit={handleUploadSubmit}
          className="lg:col-span-7 rounded-2xl border border-border bg-card p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                <Upload className="h-4 w-4 text-emerald-500" />
                Upload CSV or XLSX Dataset
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Files are deterministically validated for structure, encoding, headers, and data types on the backend.
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
              .CSV · .XLSX
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={cn(
              "border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors",
              isDragging
                ? "border-emerald-500 bg-emerald-500/10"
                : "border-border hover:border-foreground/40 bg-muted/20 hover:bg-muted/30"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className="hidden"
            />
            <FileSpreadsheet className="h-7 w-7 mx-auto mb-2 text-emerald-500" />
            {selectedFile ? (
              <div className="space-y-1">
                <div className="text-xs font-bold text-foreground font-mono">
                  {selectedFile.name}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {(selectedFile.size / 1024).toFixed(1)} KB · Click to choose a different file
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="text-xs font-semibold text-foreground">
                  Click to select or drag &amp; drop a .csv or .xlsx file
                </div>
                <div className="text-[11px] text-muted-foreground font-mono">
                  UTF-8 CSV or Multi-Sheet Excel OpenXML (.xlsx)
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                Display Name (Optional)
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="e.g., Q4 Subscriptions Export"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                XLSX Worksheet Name (Optional)
              </label>
              <input
                type="text"
                value={sheetInput}
                onChange={(e) => setSheetInput(e.target.value)}
                placeholder="Defaults to first non-empty sheet"
                className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
              />
            </div>
          </div>

          <div className="flex justify-end pt-1">
            <Button
              type="submit"
              size="sm"
              disabled={!selectedFile || isBusy}
              className="rounded-xl gap-2 text-xs"
            >
              {isBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {isBusy ? "Processing File..." : "Upload & Profile Dataset"}
            </Button>
          </div>
        </form>

        {/* Privacy-Safe Real Sample Datasets & Loaded Workspace Datasets */}
        <div className="lg:col-span-5 rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Database className="h-4 w-4 text-sky-500" />
                Verified Synthetic Sample Files
              </h3>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                Real File Parser
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Ingest real on-disk CSV and multi-sheet XLSX fixtures through the exact backend parser and profiler to test cleaning, joining, KPI variance, and RootCause diagnostics.
            </p>

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample("saas_accounts_billing")}
                className="w-full text-left p-3 rounded-xl border border-border hover:border-foreground/40 bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground font-mono">
                    saas_accounts_billing.csv
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    CSV · 123 rows
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Q3–Q4 B2B SaaS MRR &amp; churn table containing duplicates, missing MRR, casing defects &amp; seat outliers.
                </p>
              </button>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => onLoadSample("product_usage_support")}
                className="w-full text-left p-3 rounded-xl border border-border hover:border-foreground/40 bg-muted/20 hover:bg-muted/40 transition-colors cursor-pointer disabled:opacity-50"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground font-mono">
                    product_usage_support.xlsx
                  </span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                    XLSX · 2 Sheets
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-1">
                  Multi-sheet Excel workbook (`Usage_And_Support` + `Data_Dictionary`) joinable on `record_key`.
                </p>
              </button>
            </div>
          </div>

          {datasets.length > 0 && (
            <div className="pt-3 border-t border-border space-y-2">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold block">
                Workspace Datasets ({datasets.length})
              </span>
              <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                {datasets.map((ds) => {
                  const isCurrent = ds.datasetId === activeDataset?.datasetId;
                  return (
                    <button
                      key={ds.datasetId}
                      type="button"
                      onClick={() => onSelectDataset(ds.datasetId)}
                      className={cn(
                        "w-full flex items-center justify-between px-3 py-2 rounded-lg border text-xs transition-colors cursor-pointer",
                        isCurrent
                          ? "bg-foreground text-background border-foreground font-semibold"
                          : "bg-background hover:bg-muted/50 border-border text-foreground"
                      )}
                    >
                      <span className="truncate max-w-[200px]">{ds.name}</span>
                      <span className="text-[10px] font-mono opacity-80 shrink-0">
                        {ds.fileFormat.toUpperCase()} · v{ds.activeVersionNumber}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Active Dataset Metadata, Worksheet Selector & Real Row Preview */}
      {activeDataset && activeVersion && (
        <div className="rounded-2xl border border-border bg-card p-6 space-y-5 shadow-sm">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-border">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-foreground">{activeDataset.name}</h3>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                  {activeDataset.originalFileName}
                </span>
                {activeVersion.sheetName && (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">
                    Sheet: {activeVersion.sheetName}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Version <strong>v{activeVersion.versionNumber}</strong> — {activeVersion.cleaningNotes || "Raw ingestion"}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* Version Switcher */}
              <div className="flex items-center gap-1 bg-muted/50 p-1 rounded-xl border border-border">
                {activeDataset.versions.map((v) => {
                  const selected = v.versionId === activeVersion.versionId;
                  return (
                    <button
                      key={v.versionId}
                      type="button"
                      onClick={() => onSelectDataset(activeDataset.datasetId, v.versionId)}
                      className={cn(
                        "px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold transition-colors cursor-pointer",
                        selected
                          ? "bg-foreground text-background"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      v{v.versionNumber}
                    </button>
                  );
                })}
              </div>

              <Button size="sm" onClick={onProceedToQuality} className="rounded-xl text-xs gap-1.5">
                <span>Inspect Quality &amp; Clean ({activeVersion.profile.qualityIssues.length} Findings)</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Multi-sheet XLSX selector */}
          {activeDataset.fileFormat === "xlsx" && activeDataset.availableSheets.length > 1 && (
            <div className="flex items-center gap-2 flex-wrap p-3 rounded-xl bg-muted/30 border border-border text-xs">
              <Layers className="h-4 w-4 text-indigo-500 shrink-0" />
              <span className="font-semibold text-foreground">Workbook Sheets:</span>
              {activeDataset.availableSheets.map((sheet) => {
                const isActiveSheet = activeVersion.sheetName === sheet;
                return (
                  <button
                    key={sheet}
                    type="button"
                    disabled={isBusy || isActiveSheet}
                    onClick={() => onSelectSheet(activeDataset.datasetId, sheet)}
                    className={cn(
                      "px-2.5 py-1 rounded-lg font-mono text-[11px] border transition-colors cursor-pointer",
                      isActiveSheet
                        ? "bg-indigo-600 text-white border-indigo-600 font-bold"
                        : "bg-background text-foreground border-border hover:bg-muted"
                    )}
                  >
                    {sheet}
                  </button>
                );
              })}
            </div>
          )}

          {/* Metadata KPI Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3.5 rounded-xl border border-border bg-muted/20">
              <span className="text-[10px] font-mono uppercase text-muted-foreground block">Total Rows</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {activeVersion.rowCount.toLocaleString()}
              </span>
            </div>
            <div className="p-3.5 rounded-xl border border-border bg-muted/20">
              <span className="text-[10px] font-mono uppercase text-muted-foreground block">Columns</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {activeVersion.columnCount}
              </span>
            </div>
            <div className="p-3.5 rounded-xl border border-border bg-muted/20">
              <span className="text-[10px] font-mono uppercase text-muted-foreground block">Completeness</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {activeVersion.profile.overallCompletenessPct}%
              </span>
            </div>
            <div className="p-3.5 rounded-xl border border-border bg-muted/20">
              <span className="text-[10px] font-mono uppercase text-muted-foreground block">Exact Duplicates</span>
              <span className="text-lg font-bold font-mono text-foreground">
                {activeVersion.profile.exactDuplicateRowCount}
              </span>
            </div>
            <div className="p-3.5 rounded-xl border border-border bg-muted/20">
              <span className="text-[10px] font-mono uppercase text-muted-foreground block">Quality Score</span>
              <div className="flex items-center gap-1.5">
                {activeVersion.profile.qualityIssues.length === 0 ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-500" />
                )}
                <span className="text-lg font-bold font-mono text-foreground">
                  {activeVersion.profile.qualityScore}%
                </span>
              </div>
            </div>
          </div>

          {/* Real Parsed Row Preview Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">
                Dataset Row Preview (Showing first {previewRows.length} of {totalRows.toLocaleString()} rows)
              </span>
              <span className="font-mono text-[11px]">
                Leading/trailing spaces rendered visibly with · markers
              </span>
            </div>

            <div className="rounded-xl border border-border overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs font-mono">
                <thead className="sticky top-0 bg-muted border-b border-border z-10">
                  <tr>
                    <th className="p-2.5 text-[10px] text-muted-foreground font-semibold w-12">#</th>
                    {activeVersion.columnNames.map((colName) => {
                      const colProf = activeVersion.profile.columns.find((c) => c.name === colName);
                      return (
                        <th key={colName} className="p-2.5 font-semibold text-foreground whitespace-nowrap">
                          <div>{colName}</div>
                          {colProf && (
                            <div className="text-[10px] font-normal text-muted-foreground">
                              {colProf.inferredType} · {colProf.uniqueCount} uniq
                            </div>
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50 bg-background">
                  {previewRows.map((row, rIdx) => (
                    <tr key={rIdx} className="hover:bg-muted/30">
                      <td className="p-2.5 text-[10px] text-muted-foreground">{rIdx + 1}</td>
                      {activeVersion.columnNames.map((col) => {
                        const cell = row[col];
                        if (cell === null || cell === undefined) {
                          return (
                            <td key={col} className="p-2.5 whitespace-nowrap">
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 text-[10px] font-bold">
                                NULL
                              </span>
                            </td>
                          );
                        }
                        const strVal = String(cell);
                        const hasEdgeSpace = typeof cell === "string" && cell !== cell.trim();
                        return (
                          <td
                            key={col}
                            className={cn(
                              "p-2.5 whitespace-nowrap text-foreground",
                              hasEdgeSpace && "bg-amber-500/10 text-amber-700 dark:text-amber-300"
                            )}
                          >
                            {hasEdgeSpace ? strVal.replace(/ /g, "·") : strVal}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
