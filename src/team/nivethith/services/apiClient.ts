import type {
  ApiErrorEnvelope,
  HealthResponse,
  DatasetRecord,
  CleaningOperationSpec,
  CleaningPreviewResponse,
  SemanticFieldMapping,
  SemanticFieldMappingInput,
  JoinPreviewRequest,
  JoinApplyRequest,
  JoinValidationResult,
  AnalysisRunRequest,
  AnalysisResult,
  RootCauseRunRequest,
  RootCauseRunRecord,
  BusinessActionBrief,
  PrimitiveCell,
  AiCopilotRequest,
  AiCopilotResponse,
  DashboardOverviewResponse,
} from "@shared/contracts";

const DEFAULT_API_BASE_URL =
  (typeof window !== "undefined" && (window as any).__DEVCONCORD_API_URL__) ||
  (import.meta as any).env?.VITE_API_URL ||
  "/api/v1";

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly requestId: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    code: string = "NETWORK_ERROR",
    statusCode: number = 0,
    requestId: string = "client_err",
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.statusCode = statusCode;
    this.requestId = requestId;
    this.details = details;
  }
}

async function requestJson<T>(
  path: string,
  options: RequestInit & { timeoutMs?: number } = {}
): Promise<T> {
  const { timeoutMs = 45000, headers, ...fetchInit } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const isFormData = typeof FormData !== "undefined" && fetchInit.body instanceof FormData;
  const mergedHeaders: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(headers as Record<string, string> | undefined),
  };

  try {
    const res = await fetch(`${DEFAULT_API_BASE_URL}${path}`, {
      ...fetchInit,
      headers: mergedHeaders,
      signal: fetchInit.signal || controller.signal,
    });

    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as ApiErrorEnvelope | null;
      if (body && body.error) {
        throw new ApiClientError(
          body.error.message,
          body.error.code,
          res.status,
          body.error.requestId,
          body.error.details
        );
      }
      throw new ApiClientError(
        `Request failed with HTTP ${res.status}`,
        "HTTP_ERROR",
        res.status
      );
    }

    return (await res.json()) as T;
  } catch (err: any) {
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (err?.name === "AbortError") {
      throw new ApiClientError(
        "Request timed out while waiting for the DevConcord API server.",
        "REQUEST_TIMEOUT",
        408
      );
    }
    throw new ApiClientError(
      "Cannot reach the DevConcord API server. Ensure the backend is running on port 8000 (`npm run dev:full`).",
      "BACKEND_UNREACHABLE",
      0
    );
  } finally {
    clearTimeout(timer);
  }
}

export interface DatasetDetailPayload {
  dataset: DatasetRecord;
  activeVersionId: string;
  previewRows: Record<string, PrimitiveCell>[];
  totalRows: number;
}

export const workspaceApi = {
  baseUrl: DEFAULT_API_BASE_URL,

  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>("/health", { timeoutMs: 8000 });
  },

  listDatasets(): Promise<{ datasets: DatasetRecord[] }> {
    return requestJson<{ datasets: DatasetRecord[] }>("/datasets");
  },

  loadSampleDataset(sampleKey: "saas_accounts_billing" | "product_usage_support"): Promise<DatasetDetailPayload> {
    return requestJson<DatasetDetailPayload>(`/datasets/samples/${sampleKey}`, {
      method: "POST",
    });
  },

  uploadDataset(file: File, options?: { name?: string; sheetName?: string }): Promise<DatasetDetailPayload> {
    const form = new FormData();
    form.append("file", file);
    if (options?.name) form.append("name", options.name);
    if (options?.sheetName) form.append("sheetName", options.sheetName);
    return requestJson<DatasetDetailPayload>("/datasets/upload", {
      method: "POST",
      body: form,
    });
  },

  getDataset(datasetId: string, versionId?: string, limit: number = 50): Promise<DatasetDetailPayload> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (versionId) params.set("versionId", versionId);
    return requestJson<DatasetDetailPayload>(`/datasets/${encodeURIComponent(datasetId)}?${params.toString()}`);
  },

  selectWorksheet(datasetId: string, sheetName: string): Promise<DatasetDetailPayload> {
    return requestJson<DatasetDetailPayload>(`/datasets/${encodeURIComponent(datasetId)}/sheet`, {
      method: "POST",
      body: JSON.stringify({ sheetName }),
    });
  },

  previewCleaning(
    datasetId: string,
    operations: CleaningOperationSpec[],
    versionId?: string
  ): Promise<CleaningPreviewResponse> {
    return requestJson<CleaningPreviewResponse>(`/datasets/${encodeURIComponent(datasetId)}/clean/preview`, {
      method: "POST",
      body: JSON.stringify({ versionId, operations }),
    });
  },

  applyCleaning(
    datasetId: string,
    operations: CleaningOperationSpec[],
    versionId?: string
  ): Promise<DatasetDetailPayload> {
    return requestJson<DatasetDetailPayload>(`/datasets/${encodeURIComponent(datasetId)}/clean/apply`, {
      method: "POST",
      body: JSON.stringify({ versionId, operations }),
    });
  },

  saveMapping(input: SemanticFieldMappingInput): Promise<{ mapping: SemanticFieldMapping }> {
    return requestJson<{ mapping: SemanticFieldMapping }>("/mappings", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  getMappingsForDataset(
    datasetId: string,
    versionId?: string
  ): Promise<{
    mappings: SemanticFieldMapping[];
    suggestedMapping: SemanticFieldMappingInput;
  }> {
    const qs = versionId ? `?versionId=${encodeURIComponent(versionId)}` : "";
    return requestJson(`/mappings/dataset/${encodeURIComponent(datasetId)}${qs}`);
  },

  previewJoin(input: JoinPreviewRequest): Promise<JoinValidationResult> {
    return requestJson<JoinValidationResult>("/joins/preview", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  applyJoin(input: JoinApplyRequest): Promise<DatasetDetailPayload> {
    return requestJson<DatasetDetailPayload>("/joins/apply", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  runAnalysis(input: AnalysisRunRequest): Promise<{ analysis: AnalysisResult }> {
    return requestJson<{ analysis: AnalysisResult }>("/analysis/run", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  listAnalysesForDataset(datasetId: string): Promise<{ analyses: AnalysisResult[] }> {
    return requestJson<{ analyses: AnalysisResult[] }>(
      `/analysis/dataset/${encodeURIComponent(datasetId)}`
    );
  },

  runRootCause(input: RootCauseRunRequest): Promise<{ run: RootCauseRunRecord }> {
    return requestJson<{ run: RootCauseRunRecord }>("/rootcause/runs", {
      method: "POST",
      body: JSON.stringify(input),
      timeoutMs: 90000,
    });
  },

  getRootCauseRun(runId: string): Promise<{ run: RootCauseRunRecord }> {
    return requestJson<{ run: RootCauseRunRecord }>(`/rootcause/runs/${encodeURIComponent(runId)}`);
  },

  listRootCauseRuns(): Promise<{ runs: RootCauseRunRecord[] }> {
    return requestJson<{ runs: RootCauseRunRecord[] }>("/rootcause/runs");
  },

  cancelRootCauseRun(runId: string): Promise<{ runId: string; status: string }> {
    return requestJson<{ runId: string; status: string }>(
      `/rootcause/runs/${encodeURIComponent(runId)}/cancel`,
      { method: "POST" }
    );
  },

  getBrief(briefId: string): Promise<{ brief: BusinessActionBrief }> {
    return requestJson<{ brief: BusinessActionBrief }>(`/briefs/${encodeURIComponent(briefId)}`);
  },

  listBriefs(): Promise<{ briefs: BusinessActionBrief[] }> {
    return requestJson<{ briefs: BusinessActionBrief[] }>("/briefs");
  },

  async fetchBriefExportText(briefId: string, format: "md" | "json" | "html"): Promise<string> {
    const res = await fetch(
      `${DEFAULT_API_BASE_URL}/briefs/${encodeURIComponent(briefId)}/export?format=${format}`
    );
    if (!res.ok) {
      throw new ApiClientError(`Failed to export brief (${res.status})`, "EXPORT_ERROR", res.status);
    }
    return res.text();
  },

  getBriefExportUrl(briefId: string, format: "md" | "json" | "html", inline: boolean = false): string {
    return `${DEFAULT_API_BASE_URL}/briefs/${encodeURIComponent(briefId)}/export?format=${format}${
      inline ? "&inline=1" : ""
    }`;
  },

  getDashboardOverview(): Promise<DashboardOverviewResponse> {
    return requestJson<DashboardOverviewResponse>("/dashboard/overview", {
      timeoutMs: 12000,
    });
  },

  askAiCopilot(input: AiCopilotRequest): Promise<AiCopilotResponse> {
    return requestJson<AiCopilotResponse>("/ai/copilot", {
      method: "POST",
      body: JSON.stringify(input),
      timeoutMs: 45000,
    });
  },
};
