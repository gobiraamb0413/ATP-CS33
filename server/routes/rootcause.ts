import crypto from "crypto";
import { Router } from "express";
import { RootCauseRunRequestSchema } from "../../shared/contracts";
import type { ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";
import { AppError } from "../utils/errors";
import { runDeterministicKpiAnalysis } from "../engine/kpiAnalyzer";
import type { LlmProviderClient } from "../orchestration/modelProvider";
import { executeRootCausePipeline } from "../orchestration/rootCauseGraph";

export function createRootCauseRouter(
  config: ServerConfig,
  repo: FileRepository,
  overrideLlmClient?: LlmProviderClient
): Router {
  const router = Router();
  const activeAbortControllers = new Map<string, AbortController>();

  // List RootCause runs
  router.get("/rootcause/runs", async (_req, res, next) => {
    try {
      const runs = await repo.listRuns();
      res.json({ runs });
    } catch (err) {
      next(err);
    }
  });

  // Fetch a single RootCause run by ID
  router.get("/rootcause/runs/:runId", async (req, res, next) => {
    try {
      const run = await repo.getRun(req.params.runId);
      if (!run) {
        throw new AppError("RUN_NOT_FOUND", `RootCause run '${req.params.runId}' not found.`, 404);
      }
      res.json({ run });
    } catch (err) {
      next(err);
    }
  });

  // Cancel an in-flight RootCause run
  router.post("/rootcause/runs/:runId/cancel", async (req, res, next) => {
    try {
      const runId = req.params.runId;
      const controller = activeAbortControllers.get(runId);
      if (controller) {
        controller.abort();
        res.json({ runId, status: "cancellation_requested" });
        return;
      }

      const existing = await repo.getRun(runId);
      if (!existing) {
        throw new AppError("RUN_NOT_FOUND", `RootCause run '${runId}' not found.`, 404);
      }
      throw new AppError(
        "RUN_ALREADY_FINISHED",
        `Run '${runId}' already finished with status '${existing.status}' and cannot be cancelled.`,
        409
      );
    } catch (err) {
      next(err);
    }
  });

  // Execute the 9-Stage, 6-Agent LangGraph RootCause pipeline
  router.post("/rootcause/runs", async (req, res, next) => {
    const runId = `run_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
    const controller = new AbortController();
    activeAbortControllers.set(runId, controller);

    try {
      const input = RootCauseRunRequestSchema.parse(req.body);

      const dataset = await repo.getDataset(input.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${input.datasetId}' not found.`, 404);
      }

      const versionMeta = dataset.versions.find((v) => v.versionId === input.datasetVersionId);
      if (!versionMeta) {
        throw new AppError(
          "VERSION_NOT_FOUND",
          `Version '${input.datasetVersionId}' does not exist on dataset '${dataset.name}'.`,
          404
        );
      }

      const mapping = await repo.getMapping(input.mappingId);
      if (!mapping) {
        throw new AppError("MAPPING_NOT_FOUND", `Mapping '${input.mappingId}' not found.`, 404);
      }
      if (mapping.datasetId !== dataset.datasetId || mapping.datasetVersionId !== versionMeta.versionId) {
        throw new AppError(
          "MAPPING_VERSION_MISMATCH",
          `Mapping '${mapping.mappingId}' belongs to a different dataset or version.`,
          400
        );
      }

      const storedRows = await repo.getVersionRows(versionMeta.versionId);
      if (!storedRows) {
        throw new AppError("VERSION_DATA_MISSING", "Stored dataset rows were not found.", 404);
      }

      let analysis = input.analysisId ? await repo.getAnalysis(input.analysisId) : null;
      if (
        !analysis ||
        analysis.datasetVersionId !== versionMeta.versionId ||
        analysis.mappingId !== mapping.mappingId
      ) {
        analysis = runDeterministicKpiAnalysis({
          dataset,
          versionMeta,
          rows: storedRows.rows,
          mapping,
          filters: [],
        });
        await repo.saveAnalysis(analysis);
      }

      await repo.saveRun({
        runId,
        question: input.question,
        datasetId: dataset.datasetId,
        datasetVersionId: versionMeta.versionId,
        mappingId: mapping.mappingId,
        analysisId: analysis.analysisId,
        status: "running",
        providerMode: config.llm.providerType === "unconfigured" ? "deterministic_fallback" : config.llm.providerType,
        modelUsed: config.llm.isConfigured ? config.llm.model : "deterministic-evidence-synthesizer",
        retryCount: 0,
        startedAt: new Date().toISOString(),
        stageTraces: [],
        evidenceLedger: analysis.evidenceRecords,
      });

      const runRecord = await executeRootCausePipeline({
        runId,
        question: input.question,
        dataset,
        versionMeta,
        rows: storedRows.rows,
        mapping,
        precomputedAnalysis: analysis,
        config,
        llmClient: overrideLlmClient,
        signal: controller.signal,
      });

      if (runRecord.actionBrief) {
        await repo.saveBrief(runRecord.actionBrief);
      }
      await repo.saveRun(runRecord);

      const httpStatus =
        runRecord.status === "failed"
          ? 422
          : runRecord.status === "cancelled"
            ? 409
            : 201;
      res.status(httpStatus).json({ run: runRecord });
    } catch (err) {
      next(err);
    } finally {
      activeAbortControllers.delete(runId);
    }
  });

  return router;
}
