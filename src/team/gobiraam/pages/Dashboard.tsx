import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Target,
  Layers,
  Bot,
  ShieldCheck,
  FileText,
  History,
  Settings as SettingsIcon,
  Database,
  RefreshCw,
  ArrowRight
} from "lucide-react";
import type { DashboardOverviewResponse } from "@shared/contracts";
import { DashboardHeader } from "@/team/gobiraam/components/DashboardHeader";
import { ObjectiveIntake } from "@/team/gobiraam/components/ObjectiveIntake";
import { TaskGraphView } from "@/team/gobiraam/components/TaskGraphView";
import { AgentFleetConsole } from "@/team/gobiraam/components/AgentFleetConsole";
import { EvidenceLedger } from "@/team/ashmiga/components/EvidenceLedger";
import { ExecutiveReportView } from "@/team/ashmiga/components/ExecutiveReportView";
import { DataConnectorsView } from "@/team/sarukan/components/DataConnectorsView";
import { RunHistoryView } from "@/team/ashmiga/components/RunHistoryView";
import { SettingsView, DEFAULT_SETTINGS, SystemSettingsState } from "@/team/sarukan/components/SettingsView";
import { AgentCopilotDrawer } from "@/team/ashmiga/components/AgentCopilotDrawer";
import { ApprovalGatesModal } from "@/team/gobiraam/components/ApprovalGatesModal";
import { STARTUP_SCENARIOS, StartupScenario } from "@/team/sarukan/services/StartupTelemetrySample";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi, ApiClientError } from "@/team/nivethith/services/apiClient";

type TabId = "intake" | "graph" | "fleet" | "evidence" | "report" | "connectors" | "history" | "settings";

export const Dashboard: React.FC = () => {
  const [currentScenario, setCurrentScenario] = useState<StartupScenario>(STARTUP_SCENARIOS[0]);
  const [activeTab, setActiveTab] = useState<TabId>("intake");
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [runStatus, setRunStatus] = useState<"idle" | "running" | "waiting_approval" | "completed">("idle");
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState<number>(0);
  const [isGateModalOpen, setIsGateModalOpen] = useState<boolean>(false);
  const [isCopilotOpen, setIsCopilotOpen] = useState<boolean>(false);
  const [settings, setSettings] = useState<SystemSettingsState>(DEFAULT_SETTINGS);

  const [operatorName] = useState<string>(() => {
    if (typeof window === "undefined") return "Operator";
    try {
      const raw = localStorage.getItem("devconcord_session");
      if (!raw) return "Operator";
      const parsed = JSON.parse(raw);
      return parsed?.display_name || parsed?.email || "Operator";
    } catch {
      return "Operator";
    }
  });

  const [liveOverview, setLiveOverview] = useState<DashboardOverviewResponse | null>(null);
  const [selectedLiveRunId, setSelectedLiveRunId] = useState<string | null>(null);
  const [overviewLoading, setOverviewLoading] = useState<boolean>(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const loadDashboardOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const overview = await workspaceApi.getDashboardOverview();
      setLiveOverview(overview);
      if (overview.runs.length > 0 && !selectedLiveRunId) {
        setSelectedLiveRunId(overview.runs[0].runId);
        setRunStatus("completed");
        setPendingApprovalsCount(0);
      }
    } catch (err) {
      setOverviewError(
        err instanceof ApiClientError
          ? err.message
          : "Backend API unreachable; showing local sample preview."
      );
    } finally {
      setOverviewLoading(false);
    }
  }, [selectedLiveRunId]);

  useEffect(() => {
    void loadDashboardOverview();
  }, [loadDashboardOverview]);

  const selectedLiveRun =
    liveOverview?.runs.find((r) => r.runId === selectedLiveRunId) || liveOverview?.runs[0] || null;
  const activeLiveBrief =
    (selectedLiveRun?.briefId
      ? liveOverview?.briefs.find((b) => b.briefId === selectedLiveRun.briefId)
      : undefined) ||
    liveOverview?.briefs[0] ||
    null;
  const activeLiveDataset =
    (selectedLiveRun
      ? liveOverview?.datasets.find((d) => d.datasetId === selectedLiveRun.datasetId)
      : undefined) ||
    liveOverview?.datasets[0] ||
    null;

  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("theme");
      if (saved) return saved === "dark";
      return window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    return false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add("dark");
      localStorage.setItem("theme", "dark");
    } else {
      root.classList.remove("dark");
      localStorage.setItem("theme", "light");
    }
  }, [isDark]);

  const toggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleLaunchWorkflow = () => {
    setIsExecuting(true);
    setRunStatus("running");
    setActiveTab("fleet");

    setTimeout(() => {
      setIsExecuting(false);
      if (settings.requireGateInfra) {
        setRunStatus("waiting_approval");
        setPendingApprovalsCount(1);
        setActiveTab("graph");
      } else {
        setRunStatus("completed");
        setPendingApprovalsCount(0);
        setActiveTab("report");
      }
    }, 2400);
  };

  const handleApproveGate = () => {
    setIsGateModalOpen(false);
    setPendingApprovalsCount(0);
    setRunStatus("completed");
    setActiveTab("report");
  };

  const handleRejectGate = () => {
    setIsGateModalOpen(false);
    setRunStatus("idle");
    setActiveTab("intake");
  };

  const handleLoadPastRun = (runId: string) => {
    if (liveOverview?.runs.some((r) => r.runId === runId)) {
      setSelectedLiveRunId(runId);
      setRunStatus("completed");
      setPendingApprovalsCount(0);
      setActiveTab("report");
      return;
    }
    const found = STARTUP_SCENARIOS.find((s) => s.id === "saas-churn") || STARTUP_SCENARIOS[0];
    setCurrentScenario(found);
    setRunStatus("completed");
    setPendingApprovalsCount(0);
    setActiveTab("report");
  };

  const navTabs: Array<{ id: TabId; label: string; icon: React.FC<{ className?: string }>; badge?: string }> = [
    { id: "intake", label: "Objective & Intake", icon: Target },
    { id: "graph", label: "Workflow DAG", icon: Layers, badge: runStatus === "waiting_approval" ? "Gate" : undefined },
    { id: "fleet", label: "Agent Fleet & Stream", icon: Bot },
    { id: "evidence", label: "Evidence Ledger", icon: ShieldCheck },
    { id: "report", label: "Executive Synthesis", icon: FileText, badge: runStatus === "completed" ? "Ready" : undefined },
    { id: "connectors", label: "Data Sources & Lake", icon: Database },
    { id: "history", label: "Run History", icon: History },
    { id: "settings", label: "Settings", icon: SettingsIcon }
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground font-primarylw transition-colors duration-300">
      <DashboardHeader
        isDark={isDark}
        toggleTheme={toggleTheme}
        activeScenarioId={currentScenario.id}
        onSelectScenario={(id) => {
          const sc = STARTUP_SCENARIOS.find((s) => s.id === id);
          if (sc) setCurrentScenario(sc);
        }}
        pendingApprovalsCount={pendingApprovalsCount}
        onOpenApprovals={() => setIsGateModalOpen(true)}
        onOpenSettings={() => setActiveTab("settings")}
        runStatus={runStatus}
        workspaceLabel={liveOverview ? "RootCause Studio & Overview" : "DevConcord Preview"}
        environmentBadge={liveOverview ? liveOverview.aiProvider.provider : "offline"}
        operatorName={operatorName}
      />

      <div className="border-b border-border/80 bg-background/50 backdrop-blur-sm sticky top-[57px] z-30 px-4 sm:px-8">
        <div className="flex items-center gap-1 sm:gap-2 overflow-x-auto py-2 no-scrollbar">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "flex items-center gap-2 px-3 sm:px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer relative",
                  isActive
                    ? "bg-foreground text-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                )}
              >
                <Icon className={cn("h-4 w-4", isActive ? "text-background" : "text-muted-foreground")} />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className={cn(
                    "text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold",
                    tab.badge === "Gate"
                      ? "bg-amber-500 text-black animate-pulse"
                      : "bg-emerald-500/20 text-emerald-400"
                  )}>
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-b border-border/60 bg-muted/20 px-4 sm:px-8 py-2">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 font-mono">
            {liveOverview ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 font-semibold">
                  Backend Synced
                </span>
                <span className="text-muted-foreground">
                  {liveOverview.counts.datasets} datasets · {liveOverview.counts.runs} runs · {liveOverview.counts.briefs} briefs · {liveOverview.counts.evidenceRecords} EVD records
                </span>
                <span className="hidden md:inline text-[11px] px-2 py-0.5 rounded bg-background border border-border text-muted-foreground">
                  AI: {liveOverview.aiProvider.configured ? `${liveOverview.aiProvider.provider} (${liveOverview.aiProvider.model})` : "deterministic_fallback"}
                </span>
              </>
            ) : (
              <span className="text-amber-600 dark:text-amber-400">
                {overviewLoading
                  ? "Syncing backend telemetry (/api/v1/dashboard/overview)..."
                  : overviewError || "Backend offline — displaying local sample scenario preview."}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadDashboardOverview()}
              disabled={overviewLoading}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-border bg-background hover:bg-muted text-[11px] font-medium cursor-pointer"
            >
              <RefreshCw className={cn("h-3 w-3", overviewLoading && "animate-spin")} />
              Refresh
            </button>
            <Link
              to="/workspace"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-foreground text-background text-[11px] font-semibold hover:opacity-90"
            >
              Open RootCause Studio
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6">
        {activeTab === "intake" && (
          <ObjectiveIntake
            currentScenario={currentScenario}
            onSelectScenario={(sc) => setCurrentScenario(sc)}
            onLaunchWorkflow={handleLaunchWorkflow}
            isExecuting={isExecuting}
            onOpenSettings={() => setActiveTab("settings")}
            settings={settings}
          />
        )}

        {activeTab === "graph" && (
          <TaskGraphView
            scenario={currentScenario}
            onOpenGate={() => setIsGateModalOpen(true)}
          />
        )}

        {activeTab === "fleet" && (
          <AgentFleetConsole scenario={currentScenario} />
        )}

        {activeTab === "evidence" && (
          <EvidenceLedger scenario={currentScenario} liveRun={selectedLiveRun} />
        )}

        {activeTab === "report" && (
          <ExecutiveReportView scenario={currentScenario} liveBrief={activeLiveBrief} />
        )}

        {activeTab === "connectors" && (
          <DataConnectorsView
            liveDatasets={liveOverview?.datasets}
            storage={liveOverview?.storage}
            aiProvider={liveOverview?.aiProvider}
            onRefreshDashboard={loadDashboardOverview}
          />
        )}

        {activeTab === "history" && (
          <RunHistoryView
            onLoadRun={handleLoadPastRun}
            liveRuns={liveOverview?.runs}
            datasets={liveOverview?.datasets}
            selectedRunId={selectedLiveRun?.runId}
          />
        )}

        {activeTab === "settings" && (
          <SettingsView
            settings={settings}
            onSaveSettings={(newSettings) => setSettings(newSettings)}
          />
        )}
      </main>

      <button
        onClick={() => setIsCopilotOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex items-center gap-2 px-4 py-2.5 rounded-full bg-foreground text-background font-semibold text-xs shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer border border-border"
        title="Open DevConcord Shared AI Copilot"
      >
        <Bot className="h-4 w-4 text-emerald-400" />
        <span>Ask Copilot</span>
      </button>

      <AgentCopilotDrawer
        isOpen={isCopilotOpen}
        onClose={() => setIsCopilotOpen(false)}
        scenario={currentScenario}
        activeDatasetId={activeLiveDataset?.datasetId}
        activeDatasetName={activeLiveDataset?.name}
        activeRunId={selectedLiveRun?.runId}
        activeBriefId={activeLiveBrief?.briefId}
        aiProvider={liveOverview?.aiProvider}
      />

      <ApprovalGatesModal
        isOpen={isGateModalOpen}
        onClose={() => setIsGateModalOpen(false)}
        scenario={currentScenario}
        liveRun={selectedLiveRun}
        operatorName={operatorName}
        onApprove={handleApproveGate}
        onReject={handleRejectGate}
      />
    </div>
  );
};

export default Dashboard;
