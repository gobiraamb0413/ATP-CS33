import { Router } from "express";
import multer from "multer";
import type { FileRepository } from "../storage/repository";
import type { ServerConfig } from "../config/env";
import { AppError } from "../utils/errors";
import { ingestBufferIntoRepository } from "./datasets";
import { renderBriefAsPrintableHtml } from "../orchestration/briefGenerator";

/**
 * Backwards-compatible endpoints for legacy calls from `src/team/sarukan/services/api.ts`
 * (`Hero.tsx` and `ChatWidget.tsx`). Returns truthful workspace state rather than fabricated
 * ML model accuracy numbers.
 */
export function createDemoCompatRouter(config: ServerConfig, repo: FileRepository): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: config.maxUploadBytes, files: 1 },
  });

  router.post("/demo/upload", upload.single("file"), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError("MISSING_UPLOAD_FILE", "No file attached.", 400);
      }
      const displayName = typeof req.body?.name === "string" ? req.body.name : undefined;
      const ingested = await ingestBufferIntoRepository(repo, config, {
        buffer: req.file.buffer,
        originalFileName: req.file.originalname,
        displayName,
        sourceType: "upload",
      });
      res.status(201).json({
        dataset_id: ingested.dataset.datasetId,
        version_id: ingested.activeVersionId,
        job_id: `job_${ingested.activeVersionId}`,
        status: "succeeded",
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/demo/bootstrap", async (_req, res, next) => {
    try {
      const datasets = await repo.listDatasets();
      const latest = datasets[0] || null;
      const latestVersion = latest
        ? latest.versions.find((v) => v.versionId === latest.activeVersionId) || latest.versions[0]
        : null;

      res.json({
        user_id: "operator_local",
        project_id: "devconcord_atp_cs33",
        workspace_id: "ws_rootcause_studio",
        dataset_version: latestVersion
          ? {
              id: latestVersion.versionId,
              status: "ready",
              version_number: latestVersion.versionNumber,
            }
          : null,
        metadata: latestVersion
          ? {
              row_count: latestVersion.rowCount,
              column_count: latestVersion.columnCount,
              semantic_summary: `Active dataset '${latest.name}' (v${latestVersion.versionNumber}) with quality score ${latestVersion.profile.qualityScore}%`,
              quality: {
                qualityScore: latestVersion.profile.qualityScore,
                issueCount: latestVersion.profile.qualityIssues.length,
              },
              eda: {
                exactDuplicateRowCount: latestVersion.profile.exactDuplicateRowCount,
                completenessPct: latestVersion.profile.overallCompletenessPct,
              },
              target_candidates: [],
            }
          : null,
        model_count: 0,
        models: [],
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/demo/chat", async (req, res) => {
    const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    const datasets = await repo.listDatasets();
    const runs = await repo.listRuns();
    const providerLabel = config.llm.isConfigured
      ? `${config.llm.providerType} (${config.llm.model})`
      : `deterministic evidence mode (configure OPENROUTER_API_KEY in .env for live LLM synthesis)`;

    res.json({
      reply:
        `DevConcord Backend Online · Routing: **${providerLabel}**.\n\n` +
        `• Loaded Datasets: **${datasets.length}**\n` +
        `• Completed/Recorded RootCause Runs: **${runs.length}**\n\n` +
        (message
          ? `To investigate *"${message.slice(0, 120)}"* against real uploaded CSV/XLSX data with verifiable evidence citations, open the **RootCause Workspace (/workspace)**.`
          : `Open the **RootCause Workspace (/workspace)** to upload CSV/XLSX files, profile & clean quality defects, link datasets, and run the 9-stage RootCause diagnostics pipeline.`),
    });
  });

  router.get("/demo/report/pdf", async (_req, res, next) => {
    try {
      const briefs = await repo.listBriefs();
      if (briefs.length === 0) {
        throw new AppError(
          "NO_BRIEF_AVAILABLE",
          "No Business Action Brief has been generated yet. Run a diagnostic analysis in /workspace first.",
          404
        );
      }
      const html = renderBriefAsPrintableHtml(briefs[0]);
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.send(html);
    } catch (err) {
      next(err);
    }
  });

  router.get("/jobs/:jobId", (req, res) => {
    res.status(404).json({
      error: {
        code: "JOB_NOT_FOUND",
        message: `No background job found with id '${req.params.jobId}'.`,
        requestId: req.requestId || "req_unknown",
      },
    });
  });

  return router;
}
