import { Router } from "express";
import { AnalysisRunRequestSchema } from "../../shared/contracts";
import type { FileRepository } from "../storage/repository";
import { AppError } from "../utils/errors";
import { runDeterministicKpiAnalysis } from "../engine/kpiAnalyzer";

export function createAnalysisRouter(repo: FileRepository): Router {
  const router = Router();

  // List deterministic KPI analysis runs for a dataset
  router.get("/analysis/dataset/:datasetId", async (req, res, next) => {
    try {
      const dataset = await repo.getDataset(req.params.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${req.params.datasetId}' not found.`, 404);
      }
      const analyses = await repo.listAnalysesForDataset(dataset.datasetId);
      res.json({ analyses });
    } catch (err) {
      next(err);
    }
  });

  // Retrieve a single deterministic analysis result by ID
  router.get("/analysis/:analysisId", async (req, res, next) => {
    try {
      const analysis = await repo.getAnalysis(req.params.analysisId);
      if (!analysis) {
        throw new AppError("ANALYSIS_NOT_FOUND", `Analysis '${req.params.analysisId}' not found.`, 404);
      }
      res.json({ analysis });
    } catch (err) {
      next(err);
    }
  });

  // Execute reproducible deterministic KPI, variance, segment, and driver calculations
  router.post("/analysis/run", async (req, res, next) => {
    try {
      const input = AnalysisRunRequestSchema.parse(req.body);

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
        throw new AppError("MAPPING_NOT_FOUND", `Field mapping '${input.mappingId}' not found.`, 404);
      }
      if (mapping.datasetId !== dataset.datasetId || mapping.datasetVersionId !== versionMeta.versionId) {
        throw new AppError(
          "MAPPING_VERSION_MISMATCH",
          `Mapping '${mapping.mappingId}' belongs to a different dataset or version. Save an updated mapping for v${versionMeta.versionNumber}.`,
          400
        );
      }

      const storedRows = await repo.getVersionRows(versionMeta.versionId);
      if (!storedRows) {
        throw new AppError("VERSION_DATA_MISSING", "Stored dataset rows were not found.", 404);
      }

      const analysis = runDeterministicKpiAnalysis({
        dataset,
        versionMeta,
        rows: storedRows.rows,
        mapping,
        filters: input.filters,
      });

      await repo.saveAnalysis(analysis);
      res.json({ analysis });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
