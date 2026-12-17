import express, { Express } from "express";
import cors from "cors";
import { loadServerConfig, ServerConfig } from "./config/env";
import { FileRepository } from "./storage/repository";
import {
  requestContextMiddleware,
  notFoundMiddleware,
  createErrorHandler,
} from "./middleware/errorHandler";
import { createHealthRouter } from "./routes/health";
import { createDatasetsRouter } from "./routes/datasets";
import { createMappingsAndJoinsRouter } from "./routes/mappingsAndJoins";
import { createAnalysisRouter } from "./routes/analysis";
import { createRootCauseRouter } from "./routes/rootcause";
import { createBriefsRouter } from "./routes/briefs";
import { createDemoCompatRouter } from "./routes/demoCompat";
import type { LlmProviderClient } from "./orchestration/modelProvider";

export interface AppContext {
  app: Express;
  config: ServerConfig;
  repo: FileRepository;
}

export interface CreateAppOptions {
  llmClient?: LlmProviderClient;
}

export function createApp(
  customConfig?: ServerConfig,
  options?: CreateAppOptions
): AppContext {
  const config = customConfig ?? loadServerConfig();
  const repo = new FileRepository(config.dataStorageDir);

  const app = express();
  app.disable("x-powered-by");

  app.use(
    cors({
      origin: true,
      credentials: true,
      exposedHeaders: ["X-Request-Id", "Content-Disposition"],
    })
  );
  app.use(requestContextMiddleware);
  app.use(express.json({ limit: "5mb" }));
  app.use(express.urlencoded({ extended: true }));

  // Mount v1 API routes
  app.use("/api/v1", createHealthRouter(config, repo));
  app.use("/api/v1", createDatasetsRouter(config, repo));
  app.use("/api/v1", createMappingsAndJoinsRouter(config, repo));
  app.use("/api/v1", createAnalysisRouter(repo));
  app.use("/api/v1", createRootCauseRouter(config, repo, options?.llmClient));
  app.use("/api/v1", createBriefsRouter(repo));
  app.use("/api/v1", createDemoCompatRouter(config, repo));

  // Structured 404 & Global Error Envelope
  app.use(notFoundMiddleware);
  app.use(createErrorHandler(config.llm.apiKey));

  return { app, config, repo };
}
