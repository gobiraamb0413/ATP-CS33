import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  OFFICIAL_AGENTS,
  OFFICIAL_ROOTCAUSE_STAGES,
} from "../shared/contracts";
import { createApp } from "../server/app";
import { loadServerConfig, redactSecrets } from "../server/config/env";
import { renderBriefAsPrintableHtml } from "../server/orchestration/briefGenerator";
import { FileRepository } from "../server/storage/repository";

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase8-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("Phase 8 — Security, Secret Handling & Regression Suite", () => {
  it("blocks path traversal and unsafe identifiers across repository & HTTP routes", async () => {
    const config = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
    });
    const { app } = createApp(config);
    const repo = new FileRepository(tmpDir);

    await expect(repo.getDataset("../etc/passwd")).rejects.toMatchObject({
      code: "INVALID_IDENTIFIER",
      statusCode: 400,
    });
    await expect(repo.getBrief("..\\..\\secret")).rejects.toMatchObject({
      code: "INVALID_IDENTIFIER",
      statusCode: 400,
    });

    const badIds = ["..%2f..%2fpackage.json", "bad.id.with.dots", "x"];
    for (const id of badIds) {
      const dsRes = await request(app).get(`/api/v1/datasets/${id}`);
      expect(dsRes.status).toBe(400);
      expect(dsRes.body.error.code).toBe("INVALID_IDENTIFIER");

      const mapRes = await request(app).get(`/api/v1/mappings/dataset/${id}`);
      expect(mapRes.status).toBe(400);
      expect(mapRes.body.error.code).toBe("INVALID_IDENTIFIER");

      const anaRes = await request(app).get(`/api/v1/analysis/${id}`);
      expect(anaRes.status).toBe(400);
      expect(anaRes.body.error.code).toBe("INVALID_IDENTIFIER");

      const runRes = await request(app).get(`/api/v1/rootcause/runs/${id}`);
      expect(runRes.status).toBe(400);
      expect(runRes.body.error.code).toBe("INVALID_IDENTIFIER");

      const briefRes = await request(app).get(`/api/v1/briefs/${id}/export?format=md`);
      expect(briefRes.status).toBe(400);
      expect(briefRes.body.error.code).toBe("INVALID_IDENTIFIER");
    }
  });

  it("never leaks API keys in config, redaction, health endpoint, or error responses", async () => {
    const fakeSecret = "sk-or-v1-testsecret9876543210abcdef";

    const placeholderCfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      OPENROUTER_API_KEY: "your_openrouter_api_key_here",
    });
    expect(placeholderCfg.llm.isConfigured).toBe(false);
    expect(placeholderCfg.llm.apiKey).toBeNull();
    expect(placeholderCfg.llm.providerType).toBe("unconfigured");

    const configuredCfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      OPENROUTER_API_KEY: fakeSecret,
      OPENROUTER_MODEL: "openai/gpt-4o-mini",
    });
    expect(configuredCfg.llm.isConfigured).toBe(true);

    const redacted = redactSecrets(
      `Authorization: Bearer ${fakeSecret} failed with ${fakeSecret}`,
      fakeSecret
    );
    expect(redacted).not.toContain(fakeSecret);
    expect(redacted).toContain("[REDACTED_OPENROUTER_KEY]");

    const { app } = createApp(configuredCfg);
    const health = await request(app).get("/api/v1/health");
    expect(health.status).toBe(200);
    expect(health.headers["x-powered-by"]).toBeUndefined();
    expect(JSON.stringify(health.body)).not.toContain(fakeSecret);
    expect(health.body.aiProvider.configured).toBe(true);
    expect(health.body.aiProvider.provider).toBe("openrouter");
  });

  it("escapes HTML payloads cleanly in printable Business Action Brief exports", () => {
    const xssPayload = `<script>alert("xss")</script><img src=x onerror=alert(1)>`;
    const html = renderBriefAsPrintableHtml({
      briefId: "brief_xss_test_01",
      runId: "run_xss_test_01",
      generatedAt: new Date().toISOString(),
      providerMode: "deterministic_fallback",
      modelUsed: "deterministic-evidence-only",
      businessQuestion: `Why did MRR drop? ${xssPayload}`,
      datasetContext: {
        datasetName: `Accounts ${xssPayload}`,
        datasetId: "ds_xss_test_01",
        versionId: "ver_xss_test_01",
        versionNumber: 1,
        rowCount: 10,
        columnCount: 4,
        isJoinedDataset: false,
        appliedCleaningSteps: 0,
      },
      executiveHeadline: `Headline ${xssPayload}`,
      measuredFacts: [
        {
          factId: "FACT-01",
          statement: `Measured value ${xssPayload}`,
          metricSummary: "sum = -100",
          evidenceRefs: ["EVD-001"],
          columnsReferenced: ["net_mrr_change_usd"],
        },
      ],
      aiInterpretations: [
        {
          findingId: "F-01",
          title: `Title ${xssPayload}`,
          interpretation: `Interpretation ${xssPayload}`,
          confidenceLevel: "medium",
          evidenceRefs: ["EVD-001"],
          causalCaveat: `Caveat ${xssPayload}`,
        },
      ],
      recommendations: [
        {
          recommendationId: "REC-01",
          priority: "P1",
          action: `Action ${xssPayload}`,
          expectedImpact: "Reduce churn",
          targetSegmentOrMetric: "Enterprise",
          supportingEvidenceRefs: ["EVD-001"],
        },
      ],
      limitationsAndDisclosures: [`Caveat ${xssPayload}`],
    });

    expect(html).not.toContain(`<script>alert("xss")</script>`);
    expect(html).not.toContain(`<img src=x onerror=alert(1)>`);
    expect(html).toContain("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
  });

  it("rejects malformed/unsupported uploads and strict missing-key runs cleanly without crashing", async () => {
    const strictCfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      LLM_FALLBACK_MODE: "strict",
    });
    const { app } = createApp(strictCfg);

    const csv = [
      "account_id,month,net_mrr_change_usd,plan_tier",
      "A1,2026-09,100,Pro",
      "A2,2026-10,-250,Starter",
    ].join("\n");

    // Reject unsupported extension
    const badExt = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", Buffer.from(csv, "utf8"), "payload.exe");
    expect(badExt.status).toBe(400);
    expect(badExt.body.error.code).toBe("INVALID_FILE_FORMAT");

    // Reject empty file
    const emptyRes = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", Buffer.from("", "utf8"), "empty.csv");
    expect(emptyRes.status).toBe(400);
    expect(emptyRes.body.error.code).toBe("EMPTY_FILE");

    // Reject invalid JSON body on mapping endpoint cleanly
    const badMap = await request(app)
      .post("/api/v1/mappings")
      .send({ datasetId: "x" });
    expect(badMap.status).toBe(400);
    expect(badMap.body.error.code).toBe("VALIDATION_ERROR");

    // Strict mode run fails safely when no OPENROUTER_API_KEY is configured
    const up = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", Buffer.from(csv, "utf8"), "accounts.csv");
    expect(up.status).toBe(201);

    const mapGet = await request(app).get(
      `/api/v1/mappings/dataset/${up.body.dataset.datasetId}`
    );
    const mapSave = await request(app)
      .post("/api/v1/mappings")
      .send(mapGet.body.suggestedMapping);
    expect(mapSave.status).toBe(201);

    const runRes = await request(app)
      .post("/api/v1/rootcause/runs")
      .send({
        datasetId: up.body.dataset.datasetId,
        datasetVersionId: up.body.dataset.activeVersionId,
        mappingId: mapSave.body.mapping.mappingId,
        question: "Why did MRR change?",
      });
    expect(runRes.status).toBe(422);
    expect(runRes.body.run.status).toBe("failed");
    expect(runRes.body.run.errorMessage).toMatch(/strict|configured|api key/i);
  });

  it("preserves architecture invariants, routes, and zero client-side secret exposure", async () => {
    expect(OFFICIAL_AGENTS).toHaveLength(6);
    expect(OFFICIAL_AGENTS.map((a) => a.id)).toEqual([
      "AG-01",
      "AG-02",
      "AG-03",
      "AG-04",
      "AG-05",
      "AG-06",
    ]);
    expect(OFFICIAL_ROOTCAUSE_STAGES).toHaveLength(9);

    const rootDir = process.cwd();
    const appTsx = await fs.readFile(path.join(rootDir, "src", "App.tsx"), "utf8");
    expect(appTsx).toContain('path="/"');
    expect(appTsx).toContain('path="/workspace"');
    expect(appTsx).toContain('path="/auth"');
    expect(appTsx).toContain('path="/dashboard"');
    expect(appTsx).toContain('path="/panel"');
    expect(appTsx).toContain('path="*"');

    // Ensure frontend code under src/team/nivethith never references server OPENROUTER_API_KEY
    const apiClient = await fs.readFile(
      path.join(rootDir, "src", "team", "nivethith", "services", "apiClient.ts"),
      "utf8"
    );
    expect(apiClient).not.toContain("OPENROUTER_API_KEY");
    expect(apiClient).not.toContain("sk-or-v1-");
  });
});
