import { Router } from "express";
import type { DashboardOverviewResponse } from "../../shared/contracts";
import type { ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";

export function createDashboardRouter(config: ServerConfig, repo: FileRepository): Router {
  const router = Router();

  router.get("/dashboard/overview", async (_req, res, next) => {
    try {
      const [storageReady, datasets, runs, briefs] = await Promise.all([
        repo.checkHealth(),
        repo.listDatasets(),
        repo.listRuns(),
        repo.listBriefs(),
      ]);

      const totalEvidenceRecords = runs.reduce(
        (acc, run) => acc + (run.evidenceLedger?.length || 0),
        0
      );

      const payload: DashboardOverviewResponse = {
        generatedAt: new Date().toISOString(),
        aiProvider: {
          configured: config.llm.isConfigured,
          provider: config.llm.providerType,
          model: config.llm.model,
          baseUrlHost: config.llm.baseUrlHost,
          fallbackMode: config.llm.fallbackMode,
        },
        storage: {
          ready: storageReady,
          engine: "local-file-repository",
        },
        counts: {
          datasets: datasets.length,
          runs: runs.length,
          briefs: briefs.length,
          evidenceRecords: totalEvidenceRecords,
        },
        datasets,
        runs,
        briefs,
      };

      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
