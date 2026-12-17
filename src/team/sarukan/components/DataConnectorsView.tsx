import React, { useState } from "react";
import {
  Database,
  Cloud,
  Upload,
  CheckCircle2,
  Plus,
  RefreshCw,
  Server,
  FileCode2,
  Check,
  AlertTriangle
} from "lucide-react";
import type { DatasetRecord, HealthResponse } from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi, ApiClientError } from "@/team/nivethith/services/apiClient";

interface ConnectorItem {
  id: string;
  name: string;
  type: "database" | "telemetry" | "cloud_storage" | "api_stream";
  provider: string;
  status: "connected" | "roadmap";
  detail: string;
}

interface DataConnectorsViewProps {
  liveDatasets?: DatasetRecord[];
  storage?: HealthResponse["storage"];
  aiProvider?: HealthResponse["aiProvider"];
  onRefreshDashboard?: () => Promise<void>;
}

export const DataConnectorsView: React.FC<DataConnectorsViewProps> = ({
  liveDatasets = [],
  storage,
  aiProvider,
  onRefreshDashboard,
}) => {
  const [connectors] = useState<ConnectorItem[]>([
    {
      id: "conn-local-repo",
      name: "CSV & Multi-Sheet XLSX Storage",
      type: "cloud_storage",
      provider: storage?.engine || "local-file-repository (.data/)",
      status: storage?.ready ? "connected" : "roadmap",
      detail: `${liveDatasets.length} persisted dataset(s)`,
    },
    {
      id: "conn-ai-router",
      name: "OpenRouter / Compatible AI Gateway",
      type: "api_stream",
      provider: aiProvider ? `${aiProvider.provider} (${aiProvider.model})` : "Configured via server .env",
      status: aiProvider?.configured ? "connected" : "roadmap",
      detail: aiProvider?.configured ? "Live LLM configured" : "Deterministic fallback mode",
    },
    {
      id: "conn-pg-01",
      name: "PostgreSQL / Supabase Connector",
      type: "database",
      provider: "Planned Warehouse Connector",
      status: "roadmap",
      detail: "Roadmap (not configured in local MVP)",
    },
    {
      id: "conn-clickhouse",
      name: "ClickHouse / Event Stream Adapter",
      type: "telemetry",
      provider: "Planned Telemetry Adapter",
      status: "roadmap",
      detail: "Roadmap (not configured in local MVP)",
    },
  ]);

  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [newConnModalOpen, setNewConnModalOpen] = useState<boolean>(false);
  const [connSuccessMessage, setConnSuccessMessage] = useState<string | null>(null);
  const [connErrorMessage, setConnErrorMessage] = useState<string | null>(null);

  const handleTestAllConnections = async () => {
    setIsSyncing(true);
    setConnErrorMessage(null);
    try {
      if (onRefreshDashboard) {
        await onRefreshDashboard();
      } else {
        await workspaceApi.getHealth();
      }
      setConnSuccessMessage("Verified backend storage and AI provider readiness via /api/v1.");
      setTimeout(() => setConnSuccessMessage(null), 3500);
    } catch (err) {
      setConnErrorMessage(
        err instanceof ApiClientError ? err.message : "Failed to reach /api/v1/health."
      );
    } finally {
      setIsSyncing(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    setIsUploading(true);
    setConnErrorMessage(null);
    setConnSuccessMessage(null);
    try {
      const result = await workspaceApi.uploadDataset(file);
      if (onRefreshDashboard) {
        await onRefreshDashboard();
      }
      setConnSuccessMessage(
        `Uploaded '${result.dataset.name}' (${result.totalRows.toLocaleString()} rows) into backend storage.`
      );
    } catch (err) {
      setConnErrorMessage(
        err instanceof ApiClientError
          ? `${err.code}: ${err.message}`
          : "Dataset upload failed."
      );
    } finally {
      setIsUploading(false);
      e.target.value = "";
    }
  };

  const handleAddConnector = () => {
    setNewConnModalOpen(false);
    setConnErrorMessage(
      "External database connectors are roadmap-only in the current MVP. Upload CSV or XLSX files below or use /workspace."
    );
    setTimeout(() => setConnErrorMessage(null), 4500);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border/70 bg-muted/20">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Server className="h-4 w-4 text-emerald-500" />
            Telemetry Connectors &amp; Ingestion Hub
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage live read-replicas, stream brokers, and sandboxed datasets for autonomous profiling.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleTestAllConnections}
            disabled={isSyncing}
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isSyncing && "animate-spin")} />
            <span>{isSyncing ? "Testing Ping..." : "Health Check All"}</span>
          </Button>

          <Button
            size="sm"
            onClick={() => setNewConnModalOpen(true)}
            className="h-8 text-xs bg-foreground text-background hover:opacity-90 gap-1.5 shadow-sm"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Connection</span>
          </Button>
        </div>
      </div>

      {connErrorMessage && (
        <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-medium flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{connErrorMessage}</span>
        </div>
      )}

      {connSuccessMessage && (
        <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-medium flex items-center gap-2">
          <Check className="h-4 w-4" />
          <span>{connSuccessMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {connectors.map((c) => (
          <div
            key={c.id}
            className="p-5 rounded-2xl border border-border/80 bg-background hover:border-foreground/30 transition-all space-y-3 shadow-sm"
          >
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-muted/60 border border-border flex items-center justify-center text-foreground">
                  {c.type === "database" && <Database className="h-4 w-4 text-emerald-500" />}
                  {c.type === "telemetry" && <Server className="h-4 w-4 text-purple-500" />}
                  {c.type === "cloud_storage" && <Cloud className="h-4 w-4 text-sky-500" />}
                  {c.type === "api_stream" && <RefreshCw className="h-4 w-4 text-amber-500" />}
                </div>
                <div>
                  <h4 className="text-xs font-bold text-foreground">{c.name}</h4>
                  <span className="text-[11px] font-mono text-muted-foreground block">{c.provider}</span>
                </div>
              </div>

              <span
                className={cn(
                  "inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold border",
                  c.status === "connected"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                    : "bg-muted text-muted-foreground border-border"
                )}
              >
                <span
                  className={cn(
                    "h-1.5 w-1.5 rounded-full",
                    c.status === "connected" ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground"
                  )}
                />
                {c.status === "connected" ? "Active" : "Roadmap"}
              </span>
            </div>

            <div className="pt-2 border-t border-border/60 text-xs font-mono text-muted-foreground">
              {c.detail}
            </div>
          </div>
        ))}
      </div>

      <div className="p-6 rounded-2xl border border-border/80 bg-background space-y-4">
        <div>
          <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
            <Upload className="h-4 w-4 text-emerald-500" />
            Dataset Upload to Backend Storage
          </h4>
          <p className="text-xs text-muted-foreground mt-0.5">
            Upload CSV or XLSX datasets directly to `/api/v1/datasets/upload` (max 25 MB, deterministic schema profiling).
          </p>
        </div>

        <label className="border-2 border-dashed border-border/80 hover:border-foreground/50 rounded-2xl p-8 flex flex-col items-center justify-center text-center cursor-pointer transition-colors bg-muted/10 hover:bg-muted/20">
          <input
            type="file"
            accept=".csv,.xlsx,.xls"
            onChange={handleFileUpload}
            disabled={isUploading}
            className="hidden"
          />
          <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mb-3 text-muted-foreground">
            <Upload className="h-5 w-5" />
          </div>
          <span className="text-xs font-semibold text-foreground">
            {isUploading ? "Uploading & profiling dataset..." : "Click to upload CSV or XLSX dataset"}
          </span>
          <span className="text-[11px] text-muted-foreground mt-1 font-mono">
            Supports .csv and .xlsx (Up to 25 MB per file)
          </span>
        </label>

        <div className="space-y-2 pt-2">
          <span className="text-[11px] font-mono uppercase tracking-wider text-muted-foreground font-bold block">
            Persisted Backend Datasets ({liveDatasets.length})
          </span>

          <div className="divide-y divide-border/60 border border-border/80 rounded-xl overflow-hidden bg-muted/10">
            {liveDatasets.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground">
                No datasets uploaded yet. Upload a CSV or XLSX file above or load sample fixtures in /workspace.
              </div>
            ) : (
              liveDatasets.map((ds) => {
                const activeVer =
                  ds.versions.find((v) => v.versionId === ds.activeVersionId) || ds.versions[0];
                return (
                  <div key={ds.datasetId} className="p-3.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-3">
                      <FileCode2 className="h-4 w-4 text-emerald-500 shrink-0" />
                      <div>
                        <span className="font-mono font-semibold text-foreground block">{ds.name}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">
                          v{activeVer?.versionNumber ?? 1} · {activeVer?.rowCount.toLocaleString() ?? 0} rows × {activeVer?.columnCount ?? 0} cols · Quality {activeVer?.profile.qualityScore ?? 0}%
                        </span>
                      </div>
                    </div>

                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="h-3 w-3" />
                      {ds.fileFormat.toUpperCase()}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {newConnModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-background p-6 space-y-4 shadow-2xl">
            <div>
              <h3 className="text-sm font-bold text-foreground">Register New Telemetry Connector</h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Connect a read-replica database pool, Kafka cluster, or cloud bucket.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-medium text-foreground block mb-1">Connector Type</label>
                <select className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground">
                  <option>PostgreSQL / Supabase Read-Replica</option>
                  <option>ClickHouse Real-time Analytics</option>
                  <option>Apache Kafka / Redpanda Stream</option>
                  <option>Amazon S3 / Google Cloud Storage</option>
                  <option>Datadog / OpenTelemetry APM Gateway</option>
                </select>
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">Connection URI / Host</label>
                <input
                  type="text"
                  placeholder="postgresql://read_only_agent@db.prod.internal:5432/telemetry"
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">Access Scope</label>
                <div className="p-3 rounded-lg bg-muted/40 border border-border text-[11px] text-muted-foreground space-y-1">
                  <div>✓ Read-Only Role enforced</div>
                  <div>✓ Query Timeout capped at 15 seconds</div>
                  <div>✓ Max partition window: 30 days</div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setNewConnModalOpen(false)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleAddConnector}
                className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Save &amp; Verify Connection
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
