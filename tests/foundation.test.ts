import fs from "fs/promises";
import os from "os";
import path from "path";
import ExcelJS from "exceljs";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadServerConfig, redactSecrets } from "../server/config/env";
import { FileRepository } from "../server/storage/repository";
import { createApp } from "../server/app";
import {
  ApiErrorEnvelopeSchema,
  HealthResponseSchema,
  OFFICIAL_AGENTS,
  OFFICIAL_ROOTCAUSE_STAGES,
} from "../shared/contracts";

describe("Phase 2 — Development Foundation & Safe Integration", () => {
  let tempStorageDir: string;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase2-"));
  });

  afterAll(async () => {
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  describe("Environment Configuration & Secret Protection", () => {
    it("treats empty or placeholder API keys as unconfigured and never exposes secrets", () => {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        PORT: "8000",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: "your_openrouter_api_key_here",
      });

      expect(cfg.llm.isConfigured).toBe(false);
      expect(cfg.llm.apiKey).toBeNull();
      expect(cfg.llm.providerType).toBe("unconfigured");
      expect(cfg.llm.fallbackMode).toBe("deterministic");
    });

    it("detects valid OpenRouter keys and redacts tokens from log/error strings", () => {
      const fakeSecret = "sk-or-v1-99887766554433221100abcdef";
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: fakeSecret,
        OPENROUTER_MODEL: "openai/gpt-4o-mini",
      });

      expect(cfg.llm.isConfigured).toBe(true);
      expect(cfg.llm.providerType).toBe("openrouter");
      expect(cfg.llm.baseUrlHost).toBe("openrouter.ai");

      const dirtyLog = `Upstream failure with header Authorization: Bearer ${fakeSecret} and raw=${fakeSecret}`;
      const cleaned = redactSecrets(dirtyLog, cfg.llm.apiKey);
      expect(cleaned).not.toContain(fakeSecret);
      expect(cleaned).toContain("[REDACTED");
    });

    it("supports keyless localhost OpenAI-compatible endpoints (e.g. local Ollama)", () => {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: "",
        OPENROUTER_BASE_URL: "http://localhost:11434/v1",
        OPENROUTER_MODEL: "llama3.2:latest",
      });

      expect(cfg.llm.isConfigured).toBe(true);
      expect(cfg.llm.providerType).toBe("openai_compatible");
    });
  });

  describe("Local FileRepository & Path-Traversal Guardrails", () => {
    it("passes storage health check and rejects unsafe identifiers", async () => {
      const repo = new FileRepository(tempStorageDir);
      const healthy = await repo.checkHealth();
      expect(healthy).toBe(true);

      await expect(repo.getDataset("../package")).rejects.toMatchObject({
        code: "INVALID_IDENTIFIER",
        statusCode: 400,
      });
      await expect(repo.getDataset("nested/path")).rejects.toMatchObject({
        code: "INVALID_IDENTIFIER",
        statusCode: 400,
      });
    });

    it("persists and retrieves dataset metadata atomically", async () => {
      const repo = new FileRepository(tempStorageDir);
      const now = new Date().toISOString();
      await repo.saveDataset({
        datasetId: "ds_test_001",
        name: "Synthetic Billing",
        sourceType: "sample",
        originalFileName: "saas_accounts_billing.csv",
        fileFormat: "csv",
        availableSheets: [],
        activeVersionId: "ver_test_001",
        activeVersionNumber: 1,
        versions: [
          {
            versionId: "ver_test_001",
            datasetId: "ds_test_001",
            versionNumber: 1,
            createdAt: now,
            rowCount: 10,
            columnCount: 3,
            columnNames: ["account_id", "mrr", "tier"],
            profile: {
              rowCount: 10,
              columnCount: 3,
              exactDuplicateRowCount: 0,
              totalNullCells: 0,
              overallCompletenessPct: 100,
              qualityScore: 100,
              columns: [],
              qualityIssues: [],
            },
          },
        ],
        cleaningHistory: [],
        createdAt: now,
        updatedAt: now,
      });

      const loaded = await repo.getDataset("ds_test_001");
      expect(loaded).not.toBeNull();
      expect(loaded?.name).toBe("Synthetic Billing");
    });
  });

  describe("REST API Health, Demo Compatibility & Error Envelope", () => {
    it("returns schema-valid health status without leaking configured API keys", async () => {
      const secret = "sk-or-v1-secret-must-never-leak-123456";
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: secret,
      });
      const { app } = createApp(cfg);

      const res = await request(app).get("/api/v1/health");
      expect(res.status).toBe(200);
      expect(res.headers["x-request-id"]).toMatch(/^req_/);

      const rawText = JSON.stringify(res.body);
      expect(rawText).not.toContain(secret);

      const parsed = HealthResponseSchema.parse(res.body);
      expect(parsed.status).toBe("ok");
      expect(parsed.aiProvider.configured).toBe(true);
      expect(parsed.aiProvider.provider).toBe("openrouter");
    });

    it("serves legacy /api/v1/demo/bootstrap and /api/v1/demo/chat truthfully", async () => {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: "",
      });
      const { app } = createApp(cfg);

      const bootRes = await request(app).get("/api/v1/demo/bootstrap");
      expect(bootRes.status).toBe(200);
      expect(bootRes.body.workspace_id).toBe("ws_rootcause_studio");

      const chatRes = await request(app)
        .post("/api/v1/demo/chat")
        .send({ message: "Check churn drivers" });
      expect(chatRes.status).toBe(200);
      expect(chatRes.body.reply).toContain("/workspace");
    });

    it("returns standard ApiErrorEnvelope on 404 and malformed JSON bodies", async () => {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
      });
      const { app } = createApp(cfg);

      const notFoundRes = await request(app).get("/api/v1/unknown-endpoint");
      expect(notFoundRes.status).toBe(404);
      const parsed404 = ApiErrorEnvelopeSchema.parse(notFoundRes.body);
      expect(parsed404.error.code).toBe("ENDPOINT_NOT_FOUND");

      const badJsonRes = await request(app)
        .post("/api/v1/demo/chat")
        .set("Content-Type", "application/json")
        .send("{bad_json:");
      expect(badJsonRes.status).toBe(400);
      const parsed400 = ApiErrorEnvelopeSchema.parse(badJsonRes.body);
      expect(parsed400.error.code).toBe("MALFORMED_JSON");
    });
  });

  describe("Shared RootCause Contracts & Privacy-Safe Sample Fixtures", () => {
    it("locks 6 specialized agents and 9 explicit RootCause stages in shared contracts", () => {
      expect(OFFICIAL_AGENTS).toHaveLength(6);
      expect(OFFICIAL_ROOTCAUSE_STAGES).toHaveLength(9);
      expect(OFFICIAL_ROOTCAUSE_STAGES.map((s) => s.stageNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    });

    it("verifies privacy-safe CSV and multi-sheet XLSX fixtures exist and parse cleanly", async () => {
      const csvPath = path.resolve(process.cwd(), "fixtures", "saas_accounts_billing.csv");
      const xlsxPath = path.resolve(process.cwd(), "fixtures", "product_usage_support.xlsx");

      const csvContent = await fs.readFile(csvPath, "utf8");
      const csvLines = csvContent.trim().split(/\r?\n/);
      expect(csvLines[0]).toContain("account_id,snapshot_month,company_name,plan_tier");
      expect(csvLines.length).toBe(124); // 1 header + 123 data rows (120 + 3 intentional duplicates)

      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.readFile(xlsxPath);
      const sheetNames = workbook.worksheets.map((ws) => ws.name);
      expect(sheetNames).toEqual(["Usage_And_Support", "Data_Dictionary"]);

      const usageSheet = workbook.getWorksheet("Usage_And_Support");
      expect(usageSheet?.rowCount).toBe(121); // 1 header + 120 data rows
    });
  });
});
