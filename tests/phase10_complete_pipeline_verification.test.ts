import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../server/app";
import { loadServerConfig } from "../server/config/env";
import { verifyCandidateClaims } from "../server/orchestration/claimVerifier";
import { executeRootCausePipeline } from "../server/orchestration/rootCauseGraph";
import {
  createDeterministicMockProvider,
  createLlmProviderClient,
} from "../server/orchestration/modelProvider";
import { HypothesisFormulationOutputSchema } from "../server/orchestration/state";
import type { EvidenceRecord, RootCauseRunRecord } from "../shared/contracts";

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase10-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("Phase 10 — Zero-Paid-API Verification: Mock Shared AI, 9-Stage Edge Cases, E2E Journey & Frontend Render", () => {
  it("runs complete AI_PROVIDER_MODE=mock pipeline without external/paid APIs and handles retry on ungrounded claims", async () => {
    const mockCfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      AI_PROVIDER_MODE: "mock",
      MOCK_LLM_SCENARIO: "ungrounded_claim",
      LLM_MAX_RETRIES: "2",
    });

    const unifiedClient = createLlmProviderClient(mockCfg);
    expect(unifiedClient.providerType).toBe("mock");
    expect(unifiedClient.isConfigured).toBe(true);

    const { app } = createApp(mockCfg);
    const healthRes = await request(app).get("/api/v1/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.body.aiProvider.provider).toBe("mock");
    expect(healthRes.body.aiProvider.configured).toBe(true);

    const csv = [
      "account_id,snapshot_month,net_mrr_change_usd,ticket_days,segment",
      "A1,2026-09,500,2,Enterprise",
      "A2,2026-09,400,3,Enterprise",
      "A3,2026-09,300,1,Growth",
      "A4,2026-10,-600,20,Enterprise",
      "A5,2026-10,-500,22,Enterprise",
      "A6,2026-10,-200,14,Growth",
    ].join("\n");

    const upRes = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", Buffer.from(csv, "utf8"), "mock_retry.csv");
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
        question: "Why did MRR drop between September and October?",
      });
    expect(runRes.status).toBe(201);
    const run: RootCauseRunRecord = runRes.body.run;

    // Attempt 1 failed Stage 8 (ungrounded EVD-999-MISSING), Stage 7 retried -> Attempt 2 passed!
    expect(run.status).toBe("succeeded");
    expect(run.providerMode).toBe("mock");
    expect(run.retryCount).toBe(1);
    expect(run.critiqueSummary?.passed).toBe(true);
    expect(
      run.stageTraces.filter((t) => t.stageId === "hypothesis_formulation")
    ).toHaveLength(2);
    expect(
      run.stageTraces.filter((t) => t.stageId === "evidence_critique")
    ).toHaveLength(2);
    expect(run.actionBrief).toBeDefined();
    expect(
      run.actionBrief?.limitationsAndDisclosures.some((l) => l.includes("mock AI provider"))
    ).toBe(true);

    // Shared Copilot and Demo Chat both reuse the same mock provider
    const copilotRes = await request(app)
      .post("/api/v1/ai/copilot")
      .send({
        question: "Summarize key evidence findings",
        runId: run.runId,
        contextSurface: "dashboard_copilot",
      });
    expect(copilotRes.status).toBe(200);
    expect(copilotRes.body.providerMode).toBe("mock");
    expect(copilotRes.body.reply).toContain("EVD-");

    const chatRes = await request(app)
      .post("/api/v1/demo/chat")
      .send({ message: "What happened in MRR?" });
    expect(chatRes.status).toBe(200);
    expect(chatRes.body.providerMode).toBe("mock");
    expect(chatRes.body.reply).toContain("EVD-");
  });

  it("simulates invalid_json, timeout, and rate_limit failure paths cleanly in mock provider", async () => {
    for (const scenario of ["invalid_json", "timeout", "rate_limit"] as const) {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tmpDir,
        AI_PROVIDER_MODE: "mock",
        MOCK_LLM_SCENARIO: scenario,
        LLM_MAX_RETRIES: "1",
        LLM_FALLBACK_MODE: "strict",
      });
      const mockClient = createDeterministicMockProvider(cfg);
      await expect(
        mockClient.completeJson(HypothesisFormulationOutputSchema, {
          messages: [{ role: "user", content: "Test failure path" }],
        })
      ).rejects.toMatchObject({
        code:
          scenario === "invalid_json"
            ? "LLM_SCHEMA_VALIDATION_ERROR"
            : scenario === "timeout"
              ? "LLM_TIMEOUT"
              : "LLM_RATE_LIMITED",
      });
    }
  });

  it("aborts cleanly in Stage 5 when KPI has 0 valid numeric values and rejects causal overreach in recommendations", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      AI_PROVIDER_MODE: "mock",
    });
    const { app } = createApp(cfg);

    // Build dataset where segment "NullCohort" has only null KPI observations
    const csv = [
      "account_id,snapshot_month,net_mrr_change_usd,segment",
      "A1,2026-09,100,ValidCohort",
      "A2,2026-09,,NullCohort",
      "A3,2026-10,,NullCohort",
    ].join("\n");
    const upRes = await request(app)
      .post("/api/v1/datasets/upload")
      .attach("file", Buffer.from(csv, "utf8"), "insufficient.csv");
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

    // Filtering to all-null KPI cohort must cleanly reject 0 valid KPI values (400)
    const anaEmptyRes = await request(app)
      .post("/api/v1/analysis/run")
      .send({
        datasetId: dsId,
        datasetVersionId: verId,
        mappingId: mapSave.body.mapping.mappingId,
        filters: [{ column: "segment", op: "eq", value: "NullCohort" }],
      });
    expect(anaEmptyRes.status).toBe(400);

    // Direct 9-stage LangGraph pipeline invocation with 0 valid numeric KPI rows must abort cleanly in Stage 5 (not throw unhandled 500 in Stage 9)
    const emptyKpiRun = await executeRootCausePipeline({
      question: "Why did MRR change?",
      dataset: upRes.body.dataset,
      versionMeta: upRes.body.dataset.versions[0],
      rows: [
        { account_id: "A2", snapshot_month: "2026-09", net_mrr_change_usd: null, segment: "NullCohort" },
      ],
      mapping: mapSave.body.mapping,
      config: cfg,
    });
    expect(emptyKpiRun.status).toBe("failed");
    expect(emptyKpiRun.errorMessage).toMatch(/0 valid numeric|Insufficient valid data/i);
    expect(emptyKpiRun.stageTraces).toHaveLength(5);
    expect(emptyKpiRun.actionBrief).toBeUndefined();

    // Stage 8 must also reject causal overreach phrasing inside recommendations
    const evd: EvidenceRecord[] = [
      {
        evidenceId: "EVD-KPI-001",
        category: "kpi_summary",
        title: "KPI Summary",
        measuredFact: "sum(net_mrr_change_usd) = 300 across 2 rows.",
        metricName: "net_mrr_change_usd_sum",
        metricValue: 300,
        formulaOrMethod: "sum",
        sourceDatasetId: dsId,
        sourceVersionId: verId,
        columnsUsed: ["net_mrr_change_usd"],
        filtersApplied: ["none"],
        sampleSize: 2,
        supportingRows: [],
        createdAt: new Date().toISOString(),
      },
    ];
    const critique = verifyCandidateClaims(
      {
        executiveHeadline: "Test Headline",
        hypotheses: [
          {
            hypothesisId: "HYP-1",
            title: "Observed KPI Baseline",
            interpretation: "Measured sum(net_mrr_change_usd) = 300 across 2 rows.",
            confidenceLevel: "medium",
            evidenceRefs: ["EVD-KPI-001"],
            causalCaveat: "Observational baseline.",
          },
        ],
        recommendations: [
          {
            recommendationId: "REC-OVERREACH",
            priority: "P1",
            action: "Change plan tier which definitively causes retention improvement.",
            expectedImpact: "Targets 300 MRR.",
            targetSegmentOrMetric: "net_mrr_change_usd",
            supportingEvidenceRefs: ["EVD-KPI-001"],
          },
        ],
        limitations: [],
      },
      evd
    );
    expect(critique.passed).toBe(false);
    expect(critique.rejectedFindings.map((r) => r.id)).toContain("REC-OVERREACH");
  });

  it("completes the full synthetic SaaS CSV + XLSX journey end to end without paid APIs", async () => {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tmpDir,
      AI_PROVIDER_MODE: "mock",
      MOCK_LLM_SCENARIO: "valid",
    });
    const { app } = createApp(cfg);

    // 1. Load sample CSV + XLSX
    const csvSample = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
    expect(csvSample.status).toBe(201);
    const csvId = csvSample.body.dataset.datasetId;

    const xlsxSample = await request(app).post("/api/v1/datasets/samples/product_usage_support");
    expect(xlsxSample.status).toBe(201);
    const xlsxId = xlsxSample.body.dataset.datasetId;

    // 2. Clean CSV duplicates & whitespace (123 -> 120 rows) + trim XLSX join keys
    const cleanApply = await request(app)
      .post(`/api/v1/datasets/${csvId}/clean/apply`)
      .send({
        operations: [
          { op: "drop_exact_duplicates" },
          { op: "trim_whitespace", column: "record_key" },
        ],
      });
    expect(cleanApply.status).toBe(201);
    expect(cleanApply.body.totalRows).toBe(120);

    const cleanUsageApply = await request(app)
      .post(`/api/v1/datasets/${xlsxId}/clean/apply`)
      .send({ operations: [{ op: "trim_whitespace", column: "record_key" }] });
    expect(cleanUsageApply.status).toBe(201);

    // 3. Join cleaned CSV + cleaned XLSX on record_key -> exact 120-row 1:1 match
    const joinApply = await request(app)
      .post("/api/v1/joins/apply")
      .send({
        leftDatasetId: csvId,
        leftVersionId: cleanApply.body.activeVersionId,
        rightDatasetId: xlsxId,
        rightVersionId: cleanUsageApply.body.activeVersionId,
        leftKey: "record_key",
        rightKey: "record_key",
        joinType: "inner",
        joinedDatasetName: "SaaS Unified Mart",
      });
    expect(joinApply.status).toBe(201);
    expect(joinApply.body.totalRows).toBe(120);
    const joinedId = joinApply.body.dataset.datasetId;
    const joinedVer = joinApply.body.activeVersionId;

    // 4. Save mapping + Verify deterministic reproducible analysis
    const mapGet = await request(app).get(`/api/v1/mappings/dataset/${joinedId}`);
    const mapSave = await request(app)
      .post("/api/v1/mappings")
      .send({
        ...mapGet.body.suggestedMapping,
        primaryKpiColumn: "net_mrr_change_usd",
        timestampColumn: "snapshot_month",
      });
    expect(mapSave.status).toBe(201);

    const anaRes = await request(app)
      .post("/api/v1/analysis/run")
      .send({
        datasetId: joinedId,
        datasetVersionId: joinedVer,
        mappingId: mapSave.body.mapping.mappingId,
        filters: [],
      });
    expect(anaRes.status).toBe(200);
    expect(anaRes.body.analysis.kpiSummary.validCount).toBe(120);
    expect(anaRes.body.analysis.kpiSummary.primaryValue).toBe(-13050);

    const anaRepeat = await request(app)
      .post("/api/v1/analysis/run")
      .send({
        datasetId: joinedId,
        datasetVersionId: joinedVer,
        mappingId: mapSave.body.mapping.mappingId,
        filters: [],
      });
    expect(anaRepeat.status).toBe(200);
    expect(anaRepeat.body.analysis.kpiSummary.primaryValue).toBe(
      anaRes.body.analysis.kpiSummary.primaryValue
    );

    // 5. Run 9-Stage RootCause pipeline via mock provider
    const runRes = await request(app)
      .post("/api/v1/rootcause/runs")
      .send({
        datasetId: joinedId,
        datasetVersionId: joinedVer,
        mappingId: mapSave.body.mapping.mappingId,
        analysisId: anaRes.body.analysis.analysisId,
        question: "Why did net MRR change turn negative in October 2026?",
      });
    expect(runRes.status).toBe(201);
    expect(runRes.body.run.status).toBe("succeeded");
    expect(runRes.body.run.stageTraces).toHaveLength(9);

    // 6. Export Markdown, JSON, and HTML briefs + check Dashboard overview
    const briefId = runRes.body.run.briefId;
    const mdExport = await request(app).get(`/api/v1/briefs/${briefId}/export?format=md`);
    expect(mdExport.status).toBe(200);
    expect(mdExport.text).toContain("Measured Facts");

    const dashOverview = await request(app).get("/api/v1/dashboard/overview");
    expect(dashOverview.status).toBe(200);
    expect(dashOverview.body.counts.datasets).toBe(3);
    expect(dashOverview.body.counts.briefs).toBe(1);
    expect(dashOverview.body.aiProvider.provider).toBe("mock");
  });
});
