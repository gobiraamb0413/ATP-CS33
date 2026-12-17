import type {
  AiCopilotRequest,
  AiCopilotResponse,
  BusinessActionBrief,
  DatasetRecord,
  RootCauseRunRecord,
} from "../../shared/contracts";
import { redactSecrets, ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";
import { AppError } from "../utils/errors";
import {
  createLlmProviderClient,
  LlmProviderClient,
} from "./modelProvider";

export interface GroundedCopilotContext {
  datasets: DatasetRecord[];
  runs: RootCauseRunRecord[];
  briefs: BusinessActionBrief[];
  activeDataset?: DatasetRecord;
  activeRun?: RootCauseRunRecord;
  activeBrief?: BusinessActionBrief;
}

async function resolveGroundedContext(
  repo: FileRepository,
  input: AiCopilotRequest
): Promise<GroundedCopilotContext> {
  const [datasets, runs, briefs] = await Promise.all([
    repo.listDatasets(),
    repo.listRuns(),
    repo.listBriefs(),
  ]);

  const activeBrief =
    (input.briefId ? briefs.find((b) => b.briefId === input.briefId) : undefined) ||
    briefs[0];

  const activeRun =
    (input.runId ? runs.find((r) => r.runId === input.runId) : undefined) ||
    (activeBrief ? runs.find((r) => r.runId === activeBrief.runId) : undefined) ||
    runs[0];

  const activeDataset =
    (input.datasetId ? datasets.find((d) => d.datasetId === input.datasetId) : undefined) ||
    (activeRun ? datasets.find((d) => d.datasetId === activeRun.datasetId) : undefined) ||
    datasets[0];

  return {
    datasets,
    runs,
    briefs,
    activeDataset,
    activeRun,
    activeBrief,
  };
}

function buildDeterministicGroundedReply(
  question: string,
  ctx: GroundedCopilotContext
): string {
  const lines: string[] = [];

  if (ctx.datasets.length === 0) {
    return (
      `DevConcord Workspace Status (Deterministic Grounding Mode)\n\n` +
      `No datasets are currently loaded in backend storage.\n` +
      `To answer "${question}" with verifiable statistics and EVD-* citations:\n` +
      `1. Open /workspace and upload a CSV or XLSX file (or load a sample dataset).\n` +
      `2. Review data quality profiling, save semantic field mappings, and run Deterministic KPI Analysis.\n` +
      `3. Execute the 9-Stage RootCause Pipeline to produce a grounded Business Action Brief.`
    );
  }

  if (ctx.activeBrief && ctx.activeRun) {
    lines.push(
      `Grounded Brief Summary (${ctx.activeBrief.datasetContext.datasetName} · v${ctx.activeBrief.datasetContext.versionNumber})`
    );
    lines.push(`Question Investigated: ${ctx.activeBrief.businessQuestion}`);
    lines.push(`Headline: ${ctx.activeBrief.executiveHeadline}`);

    if (ctx.activeBrief.measuredFacts.length > 0) {
      lines.push("\nVerified Measured Facts:");
      for (const fact of ctx.activeBrief.measuredFacts.slice(0, 3)) {
        lines.push(`- ${fact.factId} [${fact.evidenceRefs.join(", ")}]: ${fact.statement}`);
      }
    }

    if (ctx.activeBrief.recommendations.length > 0) {
      lines.push("\nVerified Recommendations:");
      for (const rec of ctx.activeBrief.recommendations.slice(0, 3)) {
        lines.push(
          `- [${rec.priority}] ${rec.action} (Evidence: ${rec.supportingEvidenceRefs.join(", ")})`
        );
      }
    }
    return lines.join("\n");
  }

  const ds = ctx.activeDataset!;
  const activeVer =
    ds.versions.find((v) => v.versionId === ds.activeVersionId) || ds.versions[0];
  lines.push(`Loaded Dataset: ${ds.name} (v${activeVer?.versionNumber ?? 1})`);
  if (activeVer) {
    lines.push(
      `- Shape: ${activeVer.rowCount.toLocaleString()} rows x ${activeVer.columnCount} columns`
    );
    lines.push(`- Quality Score: ${activeVer.profile.qualityScore}%`);
    lines.push(`- Active Quality Issues: ${activeVer.profile.qualityIssues.length}`);
  }
  lines.push(
    `\nNo Business Action Brief has been generated for this dataset yet. Complete mapping and run the 9-Stage RootCause Pipeline in /workspace to answer "${question}" with cited evidence.`
  );
  return lines.join("\n");
}

function buildLlmSystemContextPrompt(ctx: GroundedCopilotContext): string {
  const parts: string[] = [
    "You are the DevConcord Shared AI Copilot.",
    "STRICT ANTI-HALLUCINATION RULES:",
    "1. Answer ONLY using facts explicitly provided in the Workspace Context below.",
    "2. Never invent metrics, ROC-AUC scores, row counts, database hostnames, or table names.",
    "3. When citing statistics or findings, cite exact EVD-* IDs if present in context.",
    "4. If the workspace context lacks uploaded data or an executed RootCause brief, state clearly what step to run next in /workspace.",
    "",
    `Workspace Summary: ${ctx.datasets.length} dataset(s), ${ctx.runs.length} RootCause run(s), ${ctx.briefs.length} brief(s).`,
  ];

  if (ctx.activeDataset) {
    const ver =
      ctx.activeDataset.versions.find(
        (v) => v.versionId === ctx.activeDataset!.activeVersionId
      ) || ctx.activeDataset.versions[0];
    parts.push(
      `Active Dataset: ${ctx.activeDataset.name} (rows=${ver?.rowCount ?? 0}, cols=${
        ver?.columnCount ?? 0
      }, qualityScore=${ver?.profile.qualityScore ?? "n/a"}%)`
    );
  }

  if (ctx.activeBrief) {
    parts.push(`Active Brief (${ctx.activeBrief.briefId}): ${ctx.activeBrief.executiveHeadline}`);
    parts.push(
      "Measured Facts:\n" +
        ctx.activeBrief.measuredFacts
          .map((f) => `- ${f.factId} [${f.evidenceRefs.join(", ")}]: ${f.statement}`)
          .join("\n")
    );
    parts.push(
      "Verified Recommendations:\n" +
        ctx.activeBrief.recommendations
          .map(
            (r) =>
              `- [${r.priority}] ${r.action} (Evidence: ${r.supportingEvidenceRefs.join(", ")})`
          )
          .join("\n")
    );
  } else if (ctx.activeRun) {
    parts.push(
      `Latest Run (${ctx.activeRun.runId}): status=${ctx.activeRun.status}, question="${ctx.activeRun.question}"`
    );
  }

  if (ctx.activeRun && ctx.activeRun.evidenceLedger.length > 0) {
    parts.push(
      "Evidence Ledger:\n" +
        ctx.activeRun.evidenceLedger
          .slice(0, 12)
          .map((e) => `- ${e.evidenceId}: ${e.measuredFact}`)
          .join("\n")
    );
  }

  return parts.join("\n");
}

/**
 * Shared application-wide AI Copilot service backed by `createOpenRouterCompatibleClient`.
 * Used consistently by `POST /api/v1/ai/copilot` (Dashboard Copilot) and
 * `POST /api/v1/demo/chat` (Landing ChatWidget), sharing provider config,
 * retries, timeouts, secret redaction, and deterministic evidence fallback.
 */
export async function answerGroundedCopilotQuery(params: {
  config: ServerConfig;
  repo: FileRepository;
  input: AiCopilotRequest;
  llmClient?: LlmProviderClient;
}): Promise<AiCopilotResponse> {
  const ctx = await resolveGroundedContext(params.repo, params.input);
  const client = params.llmClient ?? createLlmProviderClient(params.config);
  const evidenceIds = (ctx.activeRun?.evidenceLedger || []).map((e) => e.evidenceId);

  const groundedMeta: AiCopilotResponse["groundedIn"] = {
    datasetCount: ctx.datasets.length,
    runCount: ctx.runs.length,
    briefCount: ctx.briefs.length,
    activeDatasetName: ctx.activeDataset?.name,
    activeRunId: ctx.activeRun?.runId,
    activeBriefId: ctx.activeBrief?.briefId,
    evidenceIds,
  };

  if (!client.isConfigured || client.providerType === "unconfigured" || !client.completeText) {
    if (client.fallbackMode === "strict") {
      throw new AppError(
        "LLM_NOT_CONFIGURED",
        "No LLM provider API key is configured on the server (set OPENROUTER_API_KEY in .env).",
        503
      );
    }

    return {
      reply: buildDeterministicGroundedReply(params.input.question, ctx),
      providerMode: "deterministic_fallback",
      modelUsed: "deterministic-grounded-context",
      groundedIn: groundedMeta,
      generatedAt: new Date().toISOString(),
    };
  }

  try {
    const completion = await client.completeText({
      messages: [
        { role: "system", content: buildLlmSystemContextPrompt(ctx) },
        { role: "user", content: params.input.question },
      ],
      temperature: 0.2,
      maxTokens: 700,
    });

    return {
      reply: completion.data,
      providerMode: completion.providerMode,
      modelUsed: completion.modelUsed,
      groundedIn: groundedMeta,
      generatedAt: new Date().toISOString(),
    };
  } catch (err: any) {
    if (err instanceof AppError && err.code === "RUN_CANCELLED") {
      throw err;
    }
    if (client.fallbackMode === "strict") {
      throw err;
    }

    const safeReason = redactSecrets(err?.message || "Provider error", params.config.llm.apiKey);
    return {
      reply:
        `${buildDeterministicGroundedReply(params.input.question, ctx)}\n\n` +
        `(Note: Cloud LLM provider fell back to deterministic workspace summary due to: ${safeReason})`,
      providerMode: "deterministic_fallback",
      modelUsed: `fallback(${client.model})`,
      groundedIn: groundedMeta,
      generatedAt: new Date().toISOString(),
    };
  }
}
