import { createApp } from "./app";
import { logEvent } from "./utils/logger";

async function bootstrap() {
  const { app, config, repo } = createApp();
  await repo.ensureStructure();

  const server = app.listen(config.port, () => {
    logEvent(
      "info",
      "devconcord_server_started",
      {
        port: config.port,
        apiBaseUrl: `http://localhost:${config.port}/api/v1`,
        storageDir: config.dataStorageDir,
        aiProviderConfigured: config.llm.isConfigured,
        aiProvider: config.llm.providerType,
        aiModel: config.llm.model,
        fallbackMode: config.llm.fallbackMode,
      },
      config.llm.apiKey
    );
  });

  const shutdown = (signal: string) => {
    logEvent("info", "devconcord_server_stopping", { signal });
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

bootstrap().catch((err) => {
  console.error("Failed to start DevConcord API server:", err);
  process.exit(1);
});
