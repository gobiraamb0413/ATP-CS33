import { Router } from "express";
import { AiCopilotRequestSchema } from "../../shared/contracts";
import type { ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";
import type { LlmProviderClient } from "../orchestration/modelProvider";
import { answerGroundedCopilotQuery } from "../orchestration/sharedAiService";

export function createAiRouter(
  config: ServerConfig,
  repo: FileRepository,
  overrideLlmClient?: LlmProviderClient
): Router {
  const router = Router();

  router.get("/ai/status", (_req, res) => {
    res.json({
      configured: overrideLlmClient ? overrideLlmClient.isConfigured : config.llm.isConfigured,
      provider: overrideLlmClient ? overrideLlmClient.providerType : config.llm.providerType,
      model: overrideLlmClient ? overrideLlmClient.model : config.llm.model,
      baseUrlHost: config.llm.baseUrlHost,
      fallbackMode: overrideLlmClient ? overrideLlmClient.fallbackMode : config.llm.fallbackMode,
      timeoutMs: config.llm.timeoutMs,
      maxRetries: config.llm.maxRetries,
    });
  });

  router.post("/ai/copilot", async (req, res, next) => {
    try {
      const input = AiCopilotRequestSchema.parse(req.body);
      const response = await answerGroundedCopilotQuery({
        config,
        repo,
        input,
        llmClient: overrideLlmClient,
      });
      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
