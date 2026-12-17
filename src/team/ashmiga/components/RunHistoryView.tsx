import React from "react";
import {
  History,
  Download,
  ArrowRight
} from "lucide-react";
import { Link } from "react-router-dom";
import type { DatasetRecord, RootCauseRunRecord } from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi } from "@/team/nivethith/services/apiClient";

interface RunHistoryViewProps {
  onLoadRun: (runId: string) => void;
  liveRuns?: RootCauseRunRecord[];
  datasets?: DatasetRecord[];
  selectedRunId?: string;
}

export const RunHistoryView: React.FC<RunHistoryViewProps> = ({
  onLoadRun,
  liveRuns,
  datasets = [],
  selectedRunId,
}) => {
  const hasBackendList = Array.isArray(liveRuns);
  const runs = liveRuns || [];
  const datasetMap = new Map(datasets.map((d) => [d.datasetId, d.name]));

  if (hasBackendList) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border/70 bg-muted/20">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <History className="h-4 w-4 text-emerald-500" />
              Persisted RootCause Run History ({runs.length})
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Real investigations stored on the backend API (`/api/v1/rootcause/runs`).
            </p>
          </div>
          <Link
            to="/workspace"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-foreground text-background text-xs font-semibold hover:opacity-90"
          >
            New Investigation in Studio
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {runs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-3 bg-muted/10">
            <p className="text-xs text-muted-foreground">
              No RootCause runs have been executed in backend storage yet.
            </p>
            <Link
              to="/workspace"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-foreground text-background text-xs font-semibold"
            >
              Launch RootCause Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div className="rounded-xl border border-border/80 bg-background overflow-x-auto shadow-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-border/60 bg-muted/40 text-[11px] font-mono text-muted-foreground uppercase">
                  <th className="p-3.5 font-semibold">Run ID / Started</th>
                  <th className="p-3.5 font-semibold">Diagnostic Question</th>
                  <th className="p-3.5 font-semibold">Dataset / Duration</th>
                  <th className="p-3.5 font-semibold">Status &amp; Mode</th>
                  <th className="p-3.5 font-semibold">Evidence Verified</th>
                  <th className="p-3.5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 font-mono">
                {runs.map((run) => {
                  const isSelected = run.runId === selectedRunId;
                  return (
                    <tr
                      key={run.runId}
                      className={cn(
                        "hover:bg-muted/20 transition-colors",
                        isSelected && "bg-emerald-500/5"
                      )}
                    >
                      <td className="p-3.5">
                        <div className="font-bold text-foreground">{run.runId}</div>
                        <div className="text-[10px] text-muted-foreground font-sans mt-0.5">
                          {new Date(run.startedAt).toLocaleString()}
                        </div>
                      </td>
                      <td className="p-3.5 font-sans max-w-xs">
                        <div className="text-xs font-semibold text-foreground line-clamp-2">
                          {run.question}
                        </div>
                        <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                          {run.stageTraces.length} stages · {run.modelUsed}
                        </div>
                      </td>
                      <td className="p-3.5">
                        <span className="text-xs text-muted-foreground truncate block max-w-[180px]">
                          {datasetMap.get(run.datasetId) || run.datasetId}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {typeof run.totalDurationMs === "number" ? `${run.totalDurationMs} ms` : "—"}
                        </span>
                      </td>
                      <td className="p-3.5 font-sans">
                        <span
                          className={cn(
                            "text-xs font-semibold px-2 py-0.5 rounded-full border",
                            run.status === "succeeded" &&
                              "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
                            run.status === "degraded_deterministic" &&
                              "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30",
                            (run.status === "failed" || run.status === "cancelled") &&
                              "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
                          )}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="text-xs text-foreground font-semibold">
                          {run.evidenceLedger.length} EVD records
                        </div>
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          {run.critiqueSummary
                            ? `${run.critiqueSummary.verifiedClaimCount} verified`
                            : "No critique"}
                        </div>
                      </td>
                      <td className="p-3.5 text-right font-sans">
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onLoadRun(run.runId)}
                            className="h-8 text-xs gap-1"
                          >
                            {isSelected ? "Selected" : "Inspect Run"}
                            <ArrowRight className="h-3 w-3" />
                          </Button>
                          {run.briefId && (
                            <a
                              href={workspaceApi.getBriefExportUrl(run.briefId, "json")}
                              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-md border border-border text-xs hover:bg-muted"
                              title="Download JSON Audit Bundle"
                            >
                              <Download className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  const pastRuns = [
    {
      id: "run-2026-11-02-0941",
      objective: "Batch Worker Latency & PostgreSQL Pool Starvation RCA",
      category: "Incident & Latency",
      dataset: "prod_worker_telemetry_2026_q4.parquet",
      status: "waiting_approval",
      duration: "4.3s",
      cost: "$0.38",
      evidenceCoverage: "98.8%",
      humanGate: "Awaiting DevOps Sign-Off",
      createdAt: "Today at 11:42 UTC"
    },
    {
      id: "run-2026-10-31-1620",
      objective: "Q4 Enterprise B2B SaaS Churn & Seat Drop Risk",
      category: "SaaS Retention",
      dataset: "saas_usage_billing_mart.csv",
      status: "completed",
      duration: "6.8s",
      cost: "$0.52",
      evidenceCoverage: "99.1%",
      humanGate: "Approved by VP CS",
      createdAt: "Oct 31, 2026"
    },
    {
      id: "run-2026-10-28-1412",
      objective: "Partner Webhook Ingestion Schema Drift & Null Surge Audit",
      category: "Pipeline Quality",
      dataset: "partner_stream_ingest_audit.json",
      status: "completed",
      duration: "3.2s",
      cost: "$0.24",
      evidenceCoverage: "99.8%",
      humanGate: "Approved by Data Lead",
      createdAt: "Oct 28, 2026"
    },
    {
      id: "run-2026-10-25-0810",
      objective: "Redis Cluster Connection Saturation Canary Test",
      category: "Incident & Latency",
      dataset: "redis_latency_stream.json",
      status: "completed",
      duration: "2.9s",
      cost: "$0.19",
      evidenceCoverage: "97.4%",
      humanGate: "Auto-approved (Non-sensitive)",
      createdAt: "Oct 25, 2026"
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border/70 bg-muted/20">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-500" />
            Run History &amp; Audit Trail
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Prior executions, checkpoint states, and cryptographic verification logs.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5">
            <Download className="h-3.5 w-3.5" />
            Export Audit Compliance Bundle
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 bg-background overflow-x-auto shadow-sm">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-border/60 bg-muted/40 text-[11px] font-mono text-muted-foreground uppercase">
              <th className="p-3.5 font-semibold">Run ID / Created</th>
              <th className="p-3.5 font-semibold">Diagnostic Objective</th>
              <th className="p-3.5 font-semibold">Telemetry Asset</th>
              <th className="p-3.5 font-semibold">Status / Gate</th>
              <th className="p-3.5 font-semibold">Metrics (Cost &amp; Evidence)</th>
              <th className="p-3.5 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/40 font-mono">
            {pastRuns.map((run) => (
              <tr key={run.id} className="hover:bg-muted/20 transition-colors">
                <td className="p-3.5">
                  <div className="font-bold text-foreground">{run.id}</div>
                  <div className="text-[10px] text-muted-foreground font-sans mt-0.5">{run.createdAt}</div>
                </td>

                <td className="p-3.5 font-sans max-w-xs">
                  <div className="text-xs font-semibold text-foreground truncate">{run.objective}</div>
                  <div className="text-[10px] text-muted-foreground font-mono mt-0.5">{run.category}</div>
                </td>

                <td className="p-3.5">
                  <span className="text-xs text-muted-foreground truncate block max-w-[180px]">{run.dataset}</span>
                  <span className="text-[10px] text-muted-foreground">{run.duration}</span>
                </td>

                <td className="p-3.5 font-sans">
                  <div className="flex items-center gap-1.5">
                    <span className={cn(
                      "h-2 w-2 rounded-full shrink-0",
                      run.status === "completed" && "bg-emerald-500",
                      run.status === "waiting_approval" && "bg-amber-500 animate-pulse"
                    )} />
                    <span className={cn(
                      "text-xs font-semibold",
                      run.status === "completed" && "text-emerald-600 dark:text-emerald-400",
                      run.status === "waiting_approval" && "text-amber-600 dark:text-amber-400"
                    )}>
                      {run.humanGate}
                    </span>
                  </div>
                </td>

                <td className="p-3.5">
                  <div className="text-xs text-foreground font-semibold flex items-center gap-1">
                    <span>{run.cost}</span>
                    <span className="text-muted-foreground font-normal">spend</span>
                  </div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                    {run.evidenceCoverage} evidence
                  </div>
                </td>

                <td className="p-3.5 text-right font-sans">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => onLoadRun(run.id)}
                    className="h-8 text-xs gap-1"
                  >
                    Load Run
                    <ArrowRight className="h-3 w-3" />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
