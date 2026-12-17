import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app";
import { loadServerConfig } from "../server/config/env";
import {
  createOpenRouterCompatibleClient,
  LlmProviderClient,
} from "../server/orchestration/modelProvider";
import { z } from "zod";

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase9-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("Shared AI Integration, Backend Hardening, Cancellation & Clean Code Quality", () => {
  it("exposes shared AI status, grounded Copilot deterministic fallback, and OpenRouter completeText", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      OPENROUTER_API_KEY: "",
      LLM_FALLBACK_MODE: "deterministic",
    });
    const { app } = createApp(cfg);

    const statusRes = await request(app).get("/api/v1/ai/status");
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.configured).toBe(false);
    expect(statusRes.body.fallbackMode).toBe("deterministic");

    // Empty repository grounded reply should guide user to /workspace without fabricating metrics
    const emptyCopilot = await request(app)
      .post("/api/v1/ai/copilot")
      .send({ question: "Why did churn spike?" });
    expect(emptyCopilot.status).toBe(200);
    expect(emptyCopilot.body.providerMode).toBe("deterministic_fallback");
    expect(emptyCopilot.body.reply).toContain("/workspace");
    expect(emptyCopilot.body.reply).not.toContain("0.941");
    expect(emptyCopilot.body.reply).not.toContain("run-8492");
    expect(emptyCopilot.body.groundedIn.datasetCount).toBe(0);

    // Now test mocked live OpenRouter client for completeText (with HTTP 429 retry + OpenRouter headers)
    const secret = "sk-or-v1-sharedtestkey1234567890";
    const liveCfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      OPENROUTER_API_KEY: secret,
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
      LLM_MAX_RETRIES: "1",
      LLM_TIMEOUT_MS: "5000",
    });

    let calls = 0;
    const client = createOpenRouterCompatibleClient(liveCfg, (async (_url: any, init: any) => {
      calls++;
      expect(init.headers["Authorization"]).toBe(`Bearer ${secret}`);
      expect(init.headers["X-Title"]).toBe("DevConcord");
      if (calls === 1) {
        return new Response("Rate limited", { status: 429, headers: { "retry-after": "0" } });
      }
      return new Response(
        JSON.stringify({
          model: "openai/gpt-4o-mini",
          choices: [{ message: { content: "Grounded summary citing EVD-KPI-001." } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch);

    const textRes = await client.completeText!({
      messages: [{ role: "user", content: "Summarize EVD-KPI-001" }],
    });
    expect(calls).toBe(2);
    expect(textRes.providerMode).toBe("openrouter");
    expect(textRes.data).toContain("EVD-KPI-001");

    // Verify /api/v1/ai/copilot + /api/v1/demo/chat share the same injected LlmProviderClient
    const { app: sharedApp } = createApp(liveCfg, { llmClient: client });
    const copilotLive = await request(sharedApp)
      .post("/api/v1/ai/copilot")
      .send({ question: "Summarize latest brief", contextSurface: "dashboard_copilot" });
    expect(copilotLive.status).toBe(200);
    expect(copilotLive.body.providerMode).toBe("openrouter");
    expect(copilotLive.body.reply).toContain("EVD-KPI-001");

    const chatCompat = await request(sharedApp)
      .post("/api/v1/demo/chat")
      .send({ message: "Status check" });
    expect(chatCompat.status).toBe(200);
    expect(chatCompat.body.providerMode).toBe("openrouter");
    expect(chatCompat.body.reply).toContain("EVD-KPI-001");
  });

  it("returns strict 503 on Copilot when unconfigured in strict mode", async () => {
    const strictCfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      LLM_FALLBACK_MODE: "strict",
    });
    const { app } = createApp(strictCfg);

    const res = await request(app)
      .post("/api/v1/ai/copilot")
      .send({ question: "What happened?" });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe("LLM_NOT_CONFIGURED");
  });

  it("returns real /dashboard/overview state, security headers, 413 oversized upload & /cancel behaviour", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      MAX_UPLOAD_MB: "1",
    });
    const { app } = createApp(cfg);

    // Check HTTP security headers + dashboard overview initial state
    const overviewEmpty = await request(app).get("/api/v1/dashboard/overview");
    expect(overviewEmpty.status).toBe(200);
    expect(overviewEmpty.headers["x-content-type-options"]).toBe("nosniff");
    expect(overviewEmpty.headers["x-frame-options"]).toBe("DENY");
    expect(overviewEmpty.headers["x-powered-by"]).toBeUndefined();
    expect(overviewEmpty.body.counts).toEqual({
      datasets: 0,
      runs: 0,
      briefs: 0,
      evidenceRecords: 0,
    });

    // Check Multer 413 FILE_TOO_LARGE handling (> 1 MB)
    const oversizedBuf = Buffer.alloc(1.2 * 1024 * 1024, "a");
    const bigUpload = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", oversizedBuf, "too_big.csv");
    expect(bigUpload.status).toBe(413);
    expect(bigUpload.body.error.code).toBe("FILE_TOO_LARGE");

    // Upload real CSV, create mapping, run RootCause, verify dashboard/overview & /cancel 404/409
    const csv = [
      "account_id,snapshot_month,net_mrr_change_usd,ticket_days",
      "A1,2026-09,500,2",
      "A2,2026-09,300,3",
      "A3,2026-09,200,1",
      "A4,2026-10,-400,18",
      "A5,2026-10,-600,22",
      "A6,2026-10,-300,15",
    ].join("\n");

    const upRes = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", Buffer.from(csv, "utf8"), "saas_test.csv");
    expect(upRes.status).toBe(201);
    const dsId = upRes.body.dataset.datasetId;
    const verId = upRes.body.activeVersionId;

    const mapGet = await request(app).get(`/api/v1/mappings/dataset/${dsId}`);
    const mapSave = await request(app)
      .post("/api/v1/mappings")
      .send({
        ...mapGet.body.suggestedMapping,
        primaryKpiColumn: "net_mrr_change_usd",
        timestampColumn: "snapshot_month",
      });
    expect(mapSave.status).toBe(201);

    const runRes = await request(app)
      .post("/api/v1/rootcause/runs")
      .send({
        datasetId: dsId,
        datasetVersionId: verId,
        mappingId: mapSave.body.mapping.mappingId,
        question: "Why did MRR decline in October?",
      });
    expect(runRes.status).toBe(201);
    const runId = runRes.body.run.runId;

    const overviewPopulated = await request(app).get("/api/v1/dashboard/overview");
    expect(overviewPopulated.status).toBe(200);
    expect(overviewPopulated.body.counts.datasets).toBe(1);
    expect(overviewPopulated.body.counts.runs).toBe(1);
    expect(overviewPopulated.body.counts.briefs).toBe(1);
    expect(overviewPopulated.body.counts.evidenceRecords).toBeGreaterThan(0);

    // Non-existent run cancellation -> 404
    const cancelMissing = await request(app).post("/api/v1/rootcause/runs/run_nonexistent_123/cancel");
    expect(cancelMissing.status).toBe(404);
    expect(cancelMissing.body.error.code).toBe("RUN_NOT_FOUND");

    // Already finished run cancellation -> 409 RUN_ALREADY_FINISHED
    const cancelFinished = await request(app).post(`/api/v1/rootcause/runs/${runId}/cancel`);
    expect(cancelFinished.status).toBe(409);
    expect(cancelFinished.body.error.code).toBe("RUN_ALREADY_FINISHED");
  });

  it("handles active in-flight cancellation via POST /rootcause/runs/:runId/cancel", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      OPENROUTER_API_KEY: "sk-or-v1-mockcanceltest999999",
    });

    let llmStartedResolve: (() => void) | null = null;
    const llmStartedPromise = new Promise<void>((resolve) => {
      llmStartedResolve = resolve;
    });

    const slowCancellingClient: LlmProviderClient = {
      isConfigured: true,
      providerType: "openrouter",
      model: "mock-slow-model",
      fallbackMode: "strict",
      async completeJson<T>(_schema: z.ZodType<T>, opts: { signal?: AbortSignal }) {
        llmStartedResolve?.();
        await new Promise((_resolve, reject) => {
          opts.signal?.addEventListener(
            "abort",
            () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
            { once: true }
          );
        });
        throw new Error("unreachable");
      },
    };

    const { app } = createApp(cfg, { llmClient: slowCancellingClient });
    const server = app.listen(0);
    const address = server.address() as any;
    const baseUrl = `http://127.0.0.1:${address.port}/api/v1`;

    try {
      const csv = [
        "account_id,snapshot_month,net_mrr_change_usd",
        "A1,2026-09,100",
        "A2,2026-10,-200",
      ].join("\n");

      const form = new FormData();
      form.append("file", new Blob([csv], { type: "text/csv" }), "cancel.csv");
      const upJson = await (await fetch(`${baseUrl}/datasets/upload`, { method: "POST", body: form })).json() as any;
      const dsId = upJson.dataset.datasetId;
      const mapGetJson = await (await fetch(`${baseUrl}/mappings/dataset/${dsId}`)).json() as any;
      const mapSaveJson = await (
        await fetch(`${baseUrl}/mappings`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...mapGetJson.suggestedMapping,
            primaryKpiColumn: "net_mrr_change_usd",
            timestampColumn: "snapshot_month",
          }),
        })
      ).json() as any;

      const runPromise = fetch(`${baseUrl}/rootcause/runs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          datasetId: dsId,
          datasetVersionId: upJson.activeVersionId,
          mappingId: mapSaveJson.mapping.mappingId,
          question: "Test live cancellation of slow LLM stage",
        }),
      });

      await llmStartedPromise;
      const listJson = await (await fetch(`${baseUrl}/rootcause/runs`)).json() as any;
      const activeRun = listJson.runs.find((r: any) => r.status === "running");
      expect(activeRun).toBeDefined();

      const cancelRes = await fetch(`${baseUrl}/rootcause/runs/${activeRun.runId}/cancel`, {
        method: "POST",
      });
      expect(cancelRes.status).toBe(200);
      const cancelJson = await cancelRes.json() as any;
      expect(cancelJson.status).toBe("cancellation_requested");

      const runHttpRes = await runPromise;
      expect(runHttpRes.status).toBe(409);
      const finishedRunJson = await runHttpRes.json() as any;
      expect(finishedRunJson.run.status).toBe("cancelled");
    } finally {
      server.close();
    }
  });

  it("enforces commercial product branding and absence of orphaned dead root duplicates", async () => {
    const rootDir = process.cwd();
    const filesToCheck = [
      "src/team/nivethith/components/Footer.tsx",
      "src/team/nivethith/components/Blog.tsx",
      "src/team/nivethith/components/Testimonials.tsx",
      "server/config/env.ts",
      "server/routes/demoCompat.ts",
      ".env.example",
    ];

    for (const rel of filesToCheck) {
      const content = await fs.readFile(path.join(rootDir, rel), "utf8");
      const contentWithoutRepoUrl = content.replace(/https:\/\/github\.com\/[^\s"']+/g, "");
      expect(contentWithoutRepoUrl).not.toMatch(/\bATP\b|CS-33|\bSDGP\b|\(M[1-5]\)/);
    }

    const chatWidget = await fs.readFile(
      path.join(rootDir, "src/team/sarukan/components/ChatWidget.tsx"),
      "utf8"
    );
    expect(chatWidget).not.toContain("0.941");
    expect(chatWidget).not.toContain("run-8492");
    expect(chatWidget).not.toContain("pgvector");

    // Ensure unreferenced root duplicates were cleaned up
    await expect(fs.access(path.join(rootDir, "pages"))).rejects.toThrow();
    await expect(fs.access(path.join(rootDir, "components"))).rejects.toThrow();
    await expect(fs.access(path.join(rootDir, "services"))).rejects.toThrow();
  });
});
