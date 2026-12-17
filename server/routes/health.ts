import { Router } from "express";
import type { ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";
import type { HealthResponse } from "../../shared/contracts";

export function createHealthRouter(config: ServerConfig, repo: FileRepository): Router {
  const router = Router();

  router.get("/health", async (_req, res, next) => {
    try {
      const storageReady = await repo.checkHealth();
      const response: HealthResponse = {
        status: storageReady ? "ok" : "degraded",
        service: "devconcord-api",
        version: "1.0.0",
        timestamp: new Date().toISOString(),
        storage: {
          ready: storageReady,
          engine: "local-file-repository",
        },
        aiProvider: {
          configured: config.llm.isConfigured,
          provider: config.llm.providerType,
          model: config.llm.model,
          baseUrlHost: config.llm.baseUrlHost,
          fallbackMode: config.llm.fallbackMode,
        },
        limits: {
          maxUploadMb: config.maxUploadMb,
          maxDatasetRows: config.maxDatasetRows,
        },
      };

      res.status(storageReady ? 200 : 503).json(response);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
