import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadServerConfig } from "../server/config/env";
import { createApp } from "../server/app";
import type { LlmProviderClient } from "../server/orchestration/modelProvider";

describe("Phase 6 — Business Action Brief & User-Facing Results", () => {
  let tempStorageDir: string;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase6-"));
  });

  afterAll(async () => {
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  async function seedFullRun(app: any, question: string = "Why did net_mrr_change_usd drop in 2026-10?") {
    const billing = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
    const usage = await request(app).post("/api/v1/datasets/samples/product_usage_support");
    const bId = billing.body.dataset.datasetId;
    const uId = usage.body.dataset.datasetId;

    const cb = await request(app)
      .post(`/api/v1/datasets/${bId}/clean/apply`)
      .send({
        operations: [
          { op: "drop_exact_duplicates" },
          { op: "trim_whitespace", column: "plan_tier" },
          { op: "normalize_case", column: "plan_tier", params: { caseMode: "title" } },
          { op: "impute_numeric_median", column: "monthly_mrr_usd" },
        ],
      });
    const cu = await request(app)
      .post(`/api/v1/datasets/${uId}/clean/apply`)
      .send({
        operations: [
          { op: "trim_whitespace", column: "record_key" },
          { op: "impute_numeric_median", column: "nps_score" },
        ],
      });

    const joined = await request(app).post("/api/v1/joins/apply").send({
      leftDatasetId: bId,
      leftVersionId: cb.body.activeVersionId,
      rightDatasetId: uId,
      rightVersionId: cu.body.activeVersionId,
      leftKey: "record_key",
      rightKey: "record_key",
      joinType: "left",
    });

    const dsId = joined.body.dataset.datasetId;
    const verId = joined.body.activeVersionId;

    const mapped = await request(app).post("/api/v1/mappings").send({
      datasetId: dsId,
      datasetVersionId: verId,
      entityKeyColumn: "record_key",
      timestampColumn: "snapshot_month",
      primaryKpiColumn: "net_mrr_change_usd",
      kpiAggregation: "sum",
      segmentColumns: ["plan_tier", "region"],
      usageMetricColumns: ["seat_utilization_pct", "webhook_failure_count"],
      outcomeMetricColumns: ["max_ticket_open_days", "nps_score"],
    });

    const runRes = await request(app).post("/api/v1/rootcause/runs").send({
      datasetId: dsId,
      datasetVersionId: verId,
      mappingId: mapped.body.mapping.mappingId,
      question,
    });

    return {
      datasetId: dsId,
      versionId: verId,
      mappingId: mapped.body.mapping.mappingId,
      run: runRes.body.run,
      runStatus: runRes.status,
    };
  }

  it("retrieves persisted Business Action Brief separating measured facts, verified interpretations, recommendations, and limitations", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tempStorageDir,
      OPENROUTER_API_KEY: "",
    });
    const { app } = createApp(cfg);

    // Before any run exists, demo/report/pdf returns clean 404 NO_BRIEF_AVAILABLE
    const earlyPdf = await request(app).get("/api/v1/demo/report/pdf");
    expect(earlyPdf.status).toBe(404);
    expect(earlyPdf.body.error.code).toBe("NO_BRIEF_AVAILABLE");

    const { run } = await seedFullRun(app);
    const briefId = run.briefId;
    expect(briefId).toMatch(/^brf_/);

    const listRes = await request(app).get("/api/v1/briefs");
    expect(listRes.status).toBe(200);
    expect(listRes.body.briefs.some((b: any) => b.briefId === briefId)).toBe(true);

    const briefRes = await request(app).get(`/api/v1/briefs/${briefId}`);
    expect(briefRes.status).toBe(200);
    const { brief } = briefRes.body;

    expect(brief.businessQuestion).toContain("net_mrr_change_usd");
    expect(brief.datasetContext.isJoinedDataset).toBe(true);
    expect(brief.datasetContext.rowCount).toBe(120);

    // Every measured fact must trace to EVD-* and reference columns
    const validEvdIds = new Set(run.evidenceLedger.map((e: any) => e.evidenceId));
    expect(brief.measuredFacts.length).toBeGreaterThanOrEqual(4);
    for (const fact of brief.measuredFacts) {
      expect(fact.evidenceRefs.length).toBeGreaterThan(0);
      expect(fact.columnsReferenced.length).toBeGreaterThan(0);
      for (const ref of fact.evidenceRefs) {
        expect(validEvdIds.has(ref)).toBe(true);
      }
    }

    // Interpretations must carry causal caveats and valid evidence references
    expect(brief.aiInterpretations.length).toBeGreaterThanOrEqual(2);
    for (const interp of brief.aiInterpretations) {
      expect(interp.causalCaveat.length).toBeGreaterThan(10);
      for (const ref of interp.evidenceRefs) {
        expect(validEvdIds.has(ref)).toBe(true);
      }
    }

    // Limitations must explicitly disclose deterministic fallback & observational caveat
    expect(
      brief.limitationsAndDisclosures.some((l: string) => l.includes("deterministic-evidence mode"))
    ).toBe(true);
    expect(
      brief.limitationsAndDisclosures.some((l: string) => l.includes("observational associations"))
    ).toBe(true);
  });

  it("exports consistent Markdown, JSON audit bundle, and XSS-safe Printable HTML/PDF views", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tempStorageDir,
      OPENROUTER_API_KEY: "",
    });
    const { app } = createApp(cfg);
    // Inject HTML chars in question to verify HTML escaping in printable HTML export
    const { run } = await seedFullRun(app, "Investigate <script>alert(1)</script> Q4 MRR shift?");
    const briefId = run.briefId;

    // 1. Markdown Export
    const mdRes = await request(app).get(`/api/v1/briefs/${briefId}/export?format=md`);
    expect(mdRes.status).toBe(200);
    expect(mdRes.headers["content-type"]).toContain("text/markdown");
    expect(mdRes.headers["content-disposition"]).toContain(`devconcord-brief-${briefId}.md`);
    expect(mdRes.text).toContain("## 2. Measured Facts (Deterministic & Verified)");
    expect(mdRes.text).toContain("## 3. Interpretations & RootCause Findings");
    expect(mdRes.text).toContain("## 5. Limitations, Data Gaps & Disclosures");
    expect(mdRes.text).toContain(run.actionBrief.measuredFacts[0].factId);

    // 2. JSON Audit Export
    const jsonRes = await request(app).get(`/api/v1/briefs/${briefId}/export?format=json`);
    expect(jsonRes.status).toBe(200);
    expect(jsonRes.headers["content-type"]).toContain("application/json");
    const bundle = JSON.parse(jsonRes.text);
    expect(bundle.brief.briefId).toBe(briefId);
    expect(bundle.evidenceLedger.length).toBe(run.evidenceLedger.length);
    expect(bundle.stageTraces).toHaveLength(9);

    // 3. Printable HTML Export (with XSS escaping check)
    const htmlRes = await request(app).get(`/api/v1/briefs/${briefId}/export?format=html&inline=1`);
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers["content-type"]).toContain("text/html");
    expect(htmlRes.headers["content-disposition"]).toContain("inline");
    expect(htmlRes.text).not.toContain("<script>alert(1)</script>");
    expect(htmlRes.text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    // 4. Legacy demo report endpoint now serves latest real HTML brief
    const demoPdf = await request(app).get("/api/v1/demo/report/pdf");
    expect(demoPdf.status).toBe(200);
    expect(demoPdf.headers["content-type"]).toContain("text/html");

    // 5. Invalid format & missing brief errors
    const badFmt = await request(app).get(`/api/v1/briefs/${briefId}/export?format=docx`);
    expect(badFmt.status).toBe(400);
    expect(badFmt.body.error.code).toBe("INVALID_EXPORT_FORMAT");

    const missingBrief = await request(app).get("/api/v1/briefs/brf_does_not_exist");
    expect(missingBrief.status).toBe(404);
    expect(missingBrief.body.error.code).toBe("BRIEF_NOT_FOUND");
  });

  it("does not generate misleading briefs when a RootCause run fails", async () => {
    const failingClient: LlmProviderClient = {
      isConfigured: true,
      providerType: "openrouter",
      model: "openai/gpt-4o-mini",
      fallbackMode: "strict",
      async completeJson() {
        throw new Error("Strict LLM outage");
      },
    };
    const isolatedDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase6-fail-"));
    try {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: isolatedDir,
        OPENROUTER_API_KEY: "sk-or-v1-test-strict",
        LLM_FALLBACK_MODE: "strict",
      });
      const { app } = createApp(cfg, { llmClient: failingClient });
      const { run, runStatus } = await seedFullRun(app);

      expect(runStatus).toBe(422);
      expect(run.status).toBe("failed");
      expect(run.briefId).toBeUndefined();
      expect(run.actionBrief).toBeUndefined();

      const briefsRes = await request(app).get("/api/v1/briefs");
      expect(briefsRes.status).toBe(200);
      expect(briefsRes.body.briefs).toHaveLength(0);
    } finally {
      await fs.rm(isolatedDir, { recursive: true, force: true });
    }
  });
});
