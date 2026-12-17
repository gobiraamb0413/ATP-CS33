import React, { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  Zap,
  Upload,
  ShieldCheck,
  GitMerge,
  TrendingUp,
  Brain,
  FileText,
  Sun,
  Moon,
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import type {
  AnalysisFilter,
  AnalysisResult,
  CleaningOperationSpec,
  CleaningPreviewResponse,
  DatasetRecord,
  HealthResponse,
  JoinApplyRequest,
  JoinPreviewRequest,
  JoinValidationResult,
  PrimitiveCell,
  RootCauseRunRecord,
  SemanticFieldMapping,
  SemanticFieldMappingInput,
} from "@shared/contracts";
import { Switch } from "@/team/sarukan/components/ui/Switch";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi, ApiClientError } from "@/team/nivethith/services/apiClient";
import { DatasetIngestPanel } from "@/team/nivethith/components/workspace/DatasetIngestPanel";
import { DataQualityPanel } from "@/team/nivethith/components/workspace/DataQualityPanel";
import { MappingAndJoinPanel } from "@/team/nivethith/components/workspace/MappingAndJoinPanel";
import { DeterministicAnalysisPanel } from "@/team/nivethith/components/workspace/DeterministicAnalysisPanel";
import { RootCausePipelinePanel } from "@/team/nivethith/components/workspace/RootCausePipelinePanel";
import { BusinessActionBriefPanel } from "@/team/nivethith/components/workspace/BusinessActionBriefPanel";

export type WorkspaceStepId =
  | "ingest"
  | "quality"
  | "mapping_join"
  | "kpi_analysis"
  | "rootcause"
  | "brief";

export const Workspace: React.FC = () => {
  const [activeStep, setActiveStep] = useState<WorkspaceStepId>("ingest");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [activeDataset, setActiveDataset] = useState<DatasetRecord | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<Record<string, PrimitiveCell>[]>([]);
  const [totalRows, setTotalRows] = useState<number>(0);
  const [cleaningPreview, setCleaningPreview] = useState<CleaningPreviewResponse | null>(null);

  // Phase 4 state: mappings, join preview, and deterministic analysis
  const [activeMapping, setActiveMapping] = useState<SemanticFieldMapping | null>(null);
  const [suggestedMapping, setSuggestedMapping] = useState<SemanticFieldMappingInput | null>(null);
  const [joinPreview, setJoinPreview] = useState<JoinValidationResult | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [rootCauseRun, setRootCauseRun] = useState<RootCauseRunRecord | null>(null);
  const [pastRuns, setPastRuns] = useState<RootCauseRunRecord[]>([]);

  const [isBusy, setIsBusy] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<{
    code: string;
    message: string;
    requestId?: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [operatorSession] = useState<{ display_name?: string; email?: string } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem("devconcord_session");
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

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

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof ApiClientError) {
      setErrorBanner({
        code: err.code,
        message: err.message,
        requestId: err.requestId,
      });
    } else {
      setErrorBanner({
        code: "CLIENT_ERROR",
        message: err instanceof Error ? err.message : "Unexpected error occurred.",
      });
    }
  }, []);

  const syncMappingsAndAnalyses = useCallback(async (datasetId: string, versionId: string) => {
    try {
      const [mapRes, anaRes] = await Promise.all([
        workspaceApi.getMappingsForDataset(datasetId, versionId),
        workspaceApi.listAnalysesForDataset(datasetId),
      ]);
      setSuggestedMapping(mapRes.suggestedMapping);
      const matchingMap =
        mapRes.mappings.find((m) => m.datasetVersionId === versionId) || null;
      setActiveMapping(matchingMap);

      const matchingAna =
        anaRes.analyses.find((a) => a.datasetVersionId === versionId) || null;
      setAnalysisResult(matchingAna);
    } catch {
      // Non-fatal background sync
    }
  }, []);

  const refreshDatasetsList = useCallback(async () => {
    const listRes = await workspaceApi.listDatasets();
    setDatasets(listRes.datasets);
    return listRes.datasets;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [h, list, runsRes] = await Promise.all([
          workspaceApi.getHealth(),
          workspaceApi.listDatasets(),
          workspaceApi.listRootCauseRuns().catch(() => ({ runs: [] as RootCauseRunRecord[] })),
        ]);
        if (!active) return;
        setHealth(h);
        setDatasets(list.datasets);
        setPastRuns(runsRes.runs);
        if (runsRes.runs.length > 0) {
          setRootCauseRun(runsRes.runs[0]);
        }
        if (list.datasets.length > 0) {
          const detail = await workspaceApi.getDataset(list.datasets[0].datasetId);
          if (!active) return;
          setActiveDataset(detail.dataset);
          setSelectedVersionId(detail.activeVersionId);
          setPreviewRows(detail.previewRows);
          setTotalRows(detail.totalRows);
          await syncMappingsAndAnalyses(detail.dataset.datasetId, detail.activeVersionId);
        }
      } catch (err) {
        if (active) handleApiError(err);
      }
    })();
    return () => {
      active = false;
    };
  }, [handleApiError, syncMappingsAndAnalyses]);

  const showTransientNotice = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => {
      setStatusNotice((curr) => (curr === msg ? null : curr));
    }, 4000);
  };

  const applyDatasetSelection = async (payload: {
    dataset: DatasetRecord;
    activeVersionId: string;
    previewRows: Record<string, PrimitiveCell>[];
    totalRows: number;
  }) => {
    setActiveDataset(payload.dataset);
    setSelectedVersionId(payload.activeVersionId);
    setPreviewRows(payload.previewRows);
    setTotalRows(payload.totalRows);
    setCleaningPreview(null);
    setJoinPreview(null);
    await refreshDatasetsList();
    await syncMappingsAndAnalyses(payload.dataset.datasetId, payload.activeVersionId);
  };

  const handleUploadFile = async (file: File, customName?: string, sheetName?: string) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const payload = await workspaceApi.uploadDataset(file, { name: customName, sheetName });
      await applyDatasetSelection(payload);
      showTransientNotice(
        `Uploaded & profiled '${payload.dataset.name}' (${payload.totalRows.toLocaleString()} rows).`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleLoadSample = async (
    sampleKey: "saas_accounts_billing" | "product_usage_support"
  ) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const payload = await workspaceApi.loadSampleDataset(sampleKey);
      await applyDatasetSelection(payload);
      showTransientNotice(
        `Ingested sample dataset '${payload.dataset.name}' (${payload.totalRows.toLocaleString()} rows).`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectDataset = async (datasetId: string, versionId?: string) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const payload = await workspaceApi.getDataset(datasetId, versionId);
      setActiveDataset(payload.dataset);
      setSelectedVersionId(payload.activeVersionId);
      setPreviewRows(payload.previewRows);
      setTotalRows(payload.totalRows);
      setCleaningPreview(null);
      setJoinPreview(null);
      await syncMappingsAndAnalyses(payload.dataset.datasetId, payload.activeVersionId);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSelectSheet = async (datasetId: string, sheetName: string) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const payload = await workspaceApi.selectWorksheet(datasetId, sheetName);
      await applyDatasetSelection(payload);
      showTransientNotice(`Loaded worksheet '${sheetName}' (${payload.totalRows} rows).`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handlePreviewCleaning = async (ops: CleaningOperationSpec[]) => {
    if (!activeDataset) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const preview = await workspaceApi.previewCleaning(
        activeDataset.datasetId,
        ops,
        selectedVersionId || activeDataset.activeVersionId
      );
      setCleaningPreview(preview);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleApplyCleaning = async (ops: CleaningOperationSpec[]) => {
    if (!activeDataset) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const payload = await workspaceApi.applyCleaning(
        activeDataset.datasetId,
        ops,
        selectedVersionId || activeDataset.activeVersionId
      );
      await applyDatasetSelection(payload);
      showTransientNotice(
        `Applied corrections and committed Version v${payload.dataset.activeVersionNumber}.`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handlePreviewJoin = async (req: JoinPreviewRequest) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await workspaceApi.previewJoin(req);
      setJoinPreview(res);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleApplyJoin = async (req: JoinApplyRequest) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const payload = await workspaceApi.applyJoin(req);
      await applyDatasetSelection(payload);
      showTransientNotice(
        `Linked dataset '${payload.dataset.name}' materialized (${payload.totalRows} rows).`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleSaveMapping = async (input: SemanticFieldMappingInput) => {
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await workspaceApi.saveMapping(input);
      setActiveMapping(res.mapping);
      showTransientNotice(`Validated & saved field mapping (${res.mapping.mappingId}).`);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunAnalysis = async (filters: AnalysisFilter[]) => {
    if (!activeDataset || !activeMapping) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await workspaceApi.runAnalysis({
        datasetId: activeDataset.datasetId,
        datasetVersionId: selectedVersionId || activeDataset.activeVersionId,
        mappingId: activeMapping.mappingId,
        filters,
      });
      setAnalysisResult(res.analysis);
      showTransientNotice(
        `Deterministic KPI analysis complete (${res.analysis.evidenceRecords.length} Evidence Records generated).`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const handleRunRootCause = async (question: string) => {
    if (!activeDataset || !activeMapping) return;
    setIsBusy(true);
    setErrorBanner(null);
    try {
      const res = await workspaceApi.runRootCause({
        datasetId: activeDataset.datasetId,
        datasetVersionId: selectedVersionId || activeDataset.activeVersionId,
        mappingId: activeMapping.mappingId,
        analysisId: analysisResult?.analysisId,
        question,
      });
      setRootCauseRun(res.run);
      setPastRuns((prev) => [res.run, ...prev.filter((r) => r.runId !== res.run.runId)]);
      showTransientNotice(
        `9-Stage RootCause completed with status '${res.run.status}' (${res.run.stageTraces.length} stages logged).`
      );
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsBusy(false);
    }
  };

  const steps: Array<{
    id: WorkspaceStepId;
    label: string;
    icon: React.FC<{ className?: string }>;
    badge?: string;
  }> = [
    { id: "ingest", label: "1. Ingest & Preview", icon: Upload },
    {
      id: "quality",
      label: "2. Profile & Quality",
      icon: ShieldCheck,
      badge: activeDataset
        ? String(
            activeDataset.versions.find(
              (v) => v.versionId === (selectedVersionId || activeDataset.activeVersionId)
            )?.profile.qualityIssues.length ?? 0
          )
        : undefined,
    },
    {
      id: "mapping_join",
      label: "3. Map & Link Datasets",
      icon: GitMerge,
      badge: activeMapping ? "Mapped" : undefined,
    },
    {
      id: "kpi_analysis",
      label: "4. Deterministic KPIs",
      icon: TrendingUp,
      badge: analysisResult ? `${analysisResult.evidenceRecords.length} EVD` : undefined,
    },
    {
      id: "rootcause",
      label: "5. 9-Stage RootCause",
      icon: Brain,
      badge: rootCauseRun ? `${rootCauseRun.stageTraces.length}/9` : undefined,
    },
    {
      id: "brief",
      label: "6. Business Action Brief",
      icon: FileText,
      badge: rootCauseRun?.actionBrief ? "Ready" : undefined,
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-background text-foreground font-primarylw">
      {/* Top Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur-md px-4 sm:px-8 py-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-foreground flex items-center justify-center shadow-sm">
              <Zap className="w-4 h-4 text-background" />
            </div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-base tracking-tight text-foreground">
                Dev<span className="text-muted-foreground font-normal ml-0.5">Concord</span>
              </span>
              <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
                RootCause Studio
              </span>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-3">
          {health ? (
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              API Online ·{" "}
              {health.aiProvider.configured
                ? `${health.aiProvider.provider} (${health.aiProvider.model})`
                : "Deterministic Mode"}
            </span>
          ) : (
            <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">
              Checking API…
            </span>
          )}

          <Link
            to="/dashboard"
            className="text-xs font-medium text-muted-foreground hover:text-foreground px-2.5 py-1.5 rounded-lg hover:bg-muted transition-colors"
          >
            Team Dashboard
          </Link>

          {operatorSession ? (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-muted border border-border text-[11px] font-mono text-foreground">
              {operatorSession.display_name || operatorSession.email || "Operator"}
            </span>
          ) : (
            <Link
              to="/auth"
              className="text-xs font-semibold text-foreground border border-border px-3 py-1.5 rounded-lg hover:bg-muted transition-colors"
            >
              Sign in
            </Link>
          )}

          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-muted/50 border border-border">
            <Moon className={cn("h-3.5 w-3.5", isDark ? "text-foreground" : "text-muted-foreground")} />
            <Switch checked={isDark} onCheckedChange={setIsDark} size="sm" />
            <Sun className={cn("h-3.5 w-3.5", !isDark ? "text-foreground" : "text-muted-foreground")} />
          </div>
        </div>
      </header>

      {/* Workflow Step Navigation */}
      <div className="border-b border-border bg-background/60 backdrop-blur-sm sticky top-[57px] z-30 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex items-center gap-1.5 overflow-x-auto py-2.5">
          {steps.map((step) => {
            const Icon = step.icon;
            const active = activeStep === step.id;
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setActiveStep(step.id)}
                className={cn(
                  "flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer",
                  active
                    ? "bg-foreground text-background shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{step.label}</span>
                {step.badge !== undefined && (
                  <span
                    className={cn(
                      "text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold",
                      active
                        ? "bg-background/20 text-background"
                        : "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    )}
                  >
                    {step.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-6 space-y-4">
        {errorBanner && (
          <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 flex items-start justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold font-mono">[{errorBanner.code}]</div>
                <p className="mt-0.5 leading-relaxed">{errorBanner.message}</p>
                {errorBanner.requestId && (
                  <span className="text-[10px] font-mono opacity-75 block mt-1">
                    Request ID: {errorBanner.requestId}
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="p-1 rounded hover:bg-rose-500/20 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {statusNotice && (
          <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            <span>{statusNotice}</span>
          </div>
        )}

        {activeStep === "ingest" && (
          <DatasetIngestPanel
            datasets={datasets}
            activeDataset={activeDataset}
            selectedVersionId={selectedVersionId}
            previewRows={previewRows}
            totalRows={totalRows}
            isBusy={isBusy}
            onUploadFile={handleUploadFile}
            onLoadSample={handleLoadSample}
            onSelectDataset={handleSelectDataset}
            onSelectSheet={handleSelectSheet}
            onProceedToQuality={() => setActiveStep("quality")}
          />
        )}

        {activeStep === "quality" && (
          activeDataset ? (
            <DataQualityPanel
              dataset={activeDataset}
              selectedVersionId={selectedVersionId || activeDataset.activeVersionId}
              cleaningPreview={cleaningPreview}
              isBusy={isBusy}
              onPreviewCleaning={handlePreviewCleaning}
              onApplyCleaning={handleApplyCleaning}
              onClearPreview={() => setCleaningPreview(null)}
            />
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">No Dataset Selected</p>
              <p className="text-xs text-muted-foreground">
                Upload a CSV or XLSX dataset in Step 1 first to inspect column profiles and apply quality corrections.
              </p>
            </div>
          )
        )}

        {activeStep === "mapping_join" && (
          activeDataset ? (
            <MappingAndJoinPanel
              datasets={datasets}
              activeDataset={activeDataset}
              selectedVersionId={selectedVersionId || activeDataset.activeVersionId}
              activeMapping={activeMapping}
              suggestedMapping={suggestedMapping}
              joinPreview={joinPreview}
              isBusy={isBusy}
              onLoadSample={handleLoadSample}
              onPreviewJoin={handlePreviewJoin}
              onApplyJoin={handleApplyJoin}
              onClearJoinPreview={() => setJoinPreview(null)}
              onSaveMapping={handleSaveMapping}
              onProceedToAnalysis={() => setActiveStep("kpi_analysis")}
            />
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">No Dataset Selected</p>
              <p className="text-xs text-muted-foreground">
                Ingest at least one dataset in Step 1 before configuring mappings or joins.
              </p>
            </div>
          )
        )}

        {activeStep === "kpi_analysis" && (
          activeDataset ? (
            <DeterministicAnalysisPanel
              dataset={activeDataset}
              selectedVersionId={selectedVersionId || activeDataset.activeVersionId}
              activeMapping={activeMapping}
              analysisResult={analysisResult}
              isBusy={isBusy}
              onRunAnalysis={handleRunAnalysis}
              onGoToMapping={() => setActiveStep("mapping_join")}
              onProceedToRootCause={() => setActiveStep("rootcause")}
            />
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">No Dataset Selected</p>
              <p className="text-xs text-muted-foreground">
                Ingest and map a dataset in Steps 1–3 first.
              </p>
            </div>
          )
        )}

        {activeStep === "rootcause" && (
          activeDataset ? (
            <RootCausePipelinePanel
              health={health}
              dataset={activeDataset}
              selectedVersionId={selectedVersionId || activeDataset.activeVersionId}
              activeMapping={activeMapping}
              analysisResult={analysisResult}
              rootCauseRun={rootCauseRun}
              isBusy={isBusy}
              onRunRootCause={handleRunRootCause}
              onGoToMapping={() => setActiveStep("mapping_join")}
              onProceedToBrief={() => setActiveStep("brief")}
            />
          ) : (
            <div className="rounded-2xl border border-border bg-card p-8 text-center space-y-2">
              <p className="text-sm font-semibold text-foreground">No Dataset Selected</p>
              <p className="text-xs text-muted-foreground">
                Ingest and map a dataset in Steps 1–3 before running the 9-stage RootCause pipeline.
              </p>
            </div>
          )
        )}

        {activeStep === "brief" && (
          <BusinessActionBriefPanel
            rootCauseRun={rootCauseRun}
            pastRuns={pastRuns}
            onSelectRun={(run) => setRootCauseRun(run)}
            onGoToRootCause={() => setActiveStep("rootcause")}
          />
        )}
      </main>
    </div>
  );
};

export default Workspace;
