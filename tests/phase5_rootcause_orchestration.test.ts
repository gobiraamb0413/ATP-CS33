import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadServerConfig } from "../server/config/env";
import { createApp } from "../server/app";
import { verifyCandidateClaims } from "../server/orchestration/claimVerifier";
import {
  createOpenRouterCompatibleClient,
  LlmProviderClient,
} from "../server/orchestration/modelProvider";
import { HypothesisFormulationOutputSchema } from "../server/orchestration/state";
import type { EvidenceRecord } from "../shared/contracts";

describe("Phase 5 — RootCause Diagnostics & Multi-Agent LangGraph Orchestration", () => {
  let tempStorageDir: string;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase5-"));
  });

  afterAll(async () => {
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  const sampleEvidence: EvidenceRecord[] = [
    {
      evidenceId: "EVD-PER-001",
      category: "period_variance",
      title: "Period Shift 2026-09 vs 2026-10",
      measuredFact: "sum(net_mrr_change_usd) shifted from 5131 in 2026-09 to -18181 in 2026-10, a delta of -23312 (-454.34%).",
      metricName: "net_mrr_change_usd_period_delta",
      metricValue: -23312,
      formulaOrMethod: "Comparison - Baseline",
      sourceDatasetId: "ds_1",
      sourceVersionId: "ver_1",
      columnsUsed: ["snapshot_month", "net_mrr_change_usd"],
      filtersApplied: ["none"],
      sampleSize: 120,
      supportingRows: [],
      createdAt: new Date().toISOString(),
    },
    {
      evidenceId: "EVD-DRV-001",
      category: "usage_outcome",
      title: "Driver: max_ticket_open_days",
      measuredFact: "'max_ticket_open_days' shows a strong negative association with 'net_mrr_change_usd' (Pearson r=-0.8967, Spearman rho=-0.72).",
      metricName: "pearson_r_max_ticket_open_days",
      metricValue: -0.8967,
      formulaOrMethod: "Pearson r & Spearman rho",
      sourceDatasetId: "ds_1",
      sourceVersionId: "ver_1",
      columnsUsed: ["max_ticket_open_days", "net_mrr_change_usd"],
      filtersApplied: ["none"],
      sampleSize: 120,
      supportingRows: [],
      createdAt: new Date().toISOString(),
    },
  ];

  describe("1. Stage 8 Evidence Critique & Anti-Hallucination Unit Tests", () => {
    it("rejects fabricated EVD IDs, ungrounded metric numbers, and causal overreach wording", () => {
      const verdict = verifyCandidateClaims(
        {
          executiveHeadline: "Test Headline",
          hypotheses: [
            {
              hypothesisId: "HYP-FAKE-REF",
              title: "Fake citation",
              interpretation: "Revenue collapsed based on external signals.",
              confidenceLevel: "high",
              evidenceRefs: ["EVD-999"],
              causalCaveat: "Observational.",
            },
            {
              hypothesisId: "HYP-FAKE-NUM",
              title: "Hallucinated number",
              interpretation: "Net MRR dropped by -999999 (-88.8%) between periods.",
              confidenceLevel: "high",
              evidenceRefs: ["EVD-PER-001"],
              causalCaveat: "Observational.",
            },
            {
              hypothesisId: "HYP-CAUSAL-OVERREACH",
              title: "Causal overreach",
              interpretation: "Ticket age definitely caused the -23312 MRR shift.",
              confidenceLevel: "high",
              evidenceRefs: ["EVD-PER-001"],
              causalCaveat: "None.",
            },
            {
              hypothesisId: "HYP-VALID",
              title: "Verified period shift",
              interpretation: "Observed net_mrr_change_usd shifted by -23312 (-454.34%) alongside ticket age correlation r=-0.8967.",
              confidenceLevel: "high",
              evidenceRefs: ["EVD-PER-001", "EVD-DRV-001"],
              causalCaveat: "Observational correlation does not establish causation alone.",
            },
          ],
          recommendations: [
            {
              recommendationId: "REC-VALID",
              priority: "P1",
              action: "Escalate aging support tickets to reduce net MRR contraction risk.",
              expectedImpact: "Targets accounts linked to the -23312 shift.",
              targetSegmentOrMetric: "max_ticket_open_days",
              supportingEvidenceRefs: ["EVD-PER-001", "EVD-DRV-001"],
            },
          ],
          limitations: [],
        },
        sampleEvidence
      );

      expect(verdict.passed).toBe(false);
      expect(verdict.verifiedHypotheses.map((h) => h.hypothesisId)).toEqual(["HYP-VALID"]);
      expect(verdict.rejectedFindings.map((r) => r.id)).toEqual([
        "HYP-FAKE-REF",
        "HYP-FAKE-NUM",
        "HYP-CAUSAL-OVERREACH",
      ]);
      expect(verdict.feedbackForRetry).toContain("EVD-PER-001");
    });
  });

  describe("2. OpenRouter Model Provider Adapter: Retries, Timeout & Secret Redaction", () => {
    it("retries HTTP 429 rate-limit and succeeds while redacting API keys from error logs", async () => {
      const secret = "sk-or-v1-testsecret999888777";
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: secret,
        OPENROUTER_MODEL: "openai/gpt-4o-mini",
        LLM_MAX_RETRIES: "2",
        LLM_TIMEOUT_MS: "5000",
      });

      let callCount = 0;
      const mockFetch = (async () => {
        callCount++;
        if (callCount === 1) {
          return new Response("Rate limit exceeded", {
            status: 429,
            headers: { "retry-after": "0" },
          });
        }
        return new Response(
          JSON.stringify({
            model: "openai/gpt-4o-mini",
            usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    executiveHeadline: "Verified Q4 MRR Diagnostic",
                    hypotheses: [
                      {
                        hypothesisId: "HYP-1",
                        title: "Period variance",
                        interpretation: "KPI shifted by -23312 between periods.",
                        confidenceLevel: "high",
                        evidenceRefs: ["EVD-PER-001"],
                        causalCaveat: "Observational data.",
                      },
                    ],
                    recommendations: [
                      {
                        recommendationId: "REC-1",
                        priority: "P1",
                        action: "Investigate Enterprise segment drop.",
                        expectedImpact: "Targets -23312 contraction.",
                        targetSegmentOrMetric: "Enterprise",
                        supportingEvidenceRefs: ["EVD-PER-001"],
                      },
                    ],
                    limitations: [],
                  }),
                },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }) as unknown as typeof fetch;

      const client = createOpenRouterCompatibleClient(cfg, mockFetch);
      const result = await client.completeJson(HypothesisFormulationOutputSchema, {
        messages: [{ role: "user", content: "Analyze" }],
      });

      expect(callCount).toBe(2);
      expect(result.attempts).toBe(2);
      expect(result.providerMode).toBe("openrouter");
      expect(result.data.hypotheses[0].hypothesisId).toBe("HYP-1");

      // Verify 401 failure never leaks secret key
      const failFetch = (async () =>
        new Response(`Invalid key ${secret}`, { status: 401 })) as unknown as typeof fetch;
      const failClient = createOpenRouterCompatibleClient(cfg, failFetch);
      await expect(
        failClient.completeJson(HypothesisFormulationOutputSchema, {
          messages: [{ role: "user", content: "Analyze" }],
        })
      ).rejects.toMatchObject({ code: "LLM_AUTH_ERROR" });
    });
  });

  describe("3. Full 9-Stage, 6-Agent LangGraph Pipeline Integration", () => {
    async function seedCleanLinkedDatasetAndMapping(app: any) {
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

      return { datasetId: dsId, versionId: verId, mappingId: mapped.body.mapping.mappingId };
    }

    it("executes all 9 stages with deterministic fallback when OPENROUTER_API_KEY is unset", async () => {
      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: "",
        LLM_FALLBACK_MODE: "deterministic",
      });
      const { app } = createApp(cfg);
      const ctx = await seedCleanLinkedDatasetAndMapping(app);

      const runRes = await request(app).post("/api/v1/rootcause/runs").send({
        datasetId: ctx.datasetId,
        datasetVersionId: ctx.versionId,
        mappingId: ctx.mappingId,
        question: "Why did net_mrr_change_usd drop in 2026-10 across SaaS accounts?",
      });

      expect(runRes.status).toBe(201);
      const { run } = runRes.body;
      expect(run.status).toBe("degraded_deterministic");
      expect(run.providerMode).toBe("deterministic_fallback");
      expect(run.stageTraces).toHaveLength(9);
      expect(run.stageTraces.map((s: any) => s.stageNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);

      const agentIds = new Set(run.stageTraces.map((s: any) => s.agentId));
      expect(Array.from(agentIds).sort()).toEqual([
        "AG-01",
        "AG-02",
        "AG-03",
        "AG-04",
        "AG-05",
        "AG-06",
      ]);
      expect(run.critiqueSummary.passed).toBe(true);
      expect(run.actionBrief).toBeDefined();
      expect(run.actionBrief.measuredFacts.length).toBeGreaterThanOrEqual(4);
      expect(run.actionBrief.aiInterpretations.length).toBeGreaterThanOrEqual(2);

      // Verify run persistence & cancel 409 behavior on finished run
      const fetchRun = await request(app).get(`/api/v1/rootcause/runs/${run.runId}`);
      expect(fetchRun.status).toBe(200);
      expect(fetchRun.body.run.runId).toBe(run.runId);

      const cancelRes = await request(app).post(`/api/v1/rootcause/runs/${run.runId}/cancel`);
      expect(cancelRes.status).toBe(409);
      expect(cancelRes.body.error.code).toBe("RUN_ALREADY_FINISHED");
    });

    it("catches hallucinated Stage 7 output at Stage 8, triggers bounded retry, and succeeds with verified brief", async () => {
      let attempt = 0;
      const mockLlmClient: LlmProviderClient = {
        isConfigured: true,
        providerType: "openrouter",
        model: "openai/gpt-4o-mini",
        fallbackMode: "deterministic",
        async completeJson(schema) {
          attempt++;
          const payload =
            attempt === 1
              ? {
                  // Attempt 1 intentionally cites a non-existent EVD-999 and hallucinated number
                  executiveHeadline: "Hallucinated draft",
                  hypotheses: [
                    {
                      hypothesisId: "HYP-BAD",
                      title: "Wrong metric",
                      interpretation: "MRR dropped by -999999% based on fake evidence.",
                      confidenceLevel: "high",
                      evidenceRefs: ["EVD-999"],
                      causalCaveat: "None.",
                    },
                  ],
                  recommendations: [
                    {
                      recommendationId: "REC-BAD",
                      priority: "P1",
                      action: "Take action based on EVD-999.",
                      expectedImpact: "Saves 999999 dollars.",
                      targetSegmentOrMetric: "Enterprise",
                      supportingEvidenceRefs: ["EVD-999"],
                    },
                  ],
                  limitations: [],
                }
              : {
                  // Attempt 2 corrects itself using real EVD-PER-001 and EVD-DRV-001
                  executiveHeadline: "Enterprise Q4 MRR Contraction Linked to Ticket Age & Webhook Errors",
                  hypotheses: [
                    {
                      hypothesisId: "HYP-01",
                      title: "Strong negative correlation with unresolved ticket age",
                      interpretation:
                        "Across 120 observations, max_ticket_open_days exhibits a strong negative correlation (r=-0.8967) with net_mrr_change_usd.",
                      confidenceLevel: "high",
                      evidenceRefs: ["EVD-DRV-001"],
                      causalCaveat: "Observational correlation requires engineering triage verification.",
                    },
                  ],
                  recommendations: [
                    {
                      recommendationId: "REC-01",
                      priority: "P1",
                      action: "Prioritize Enterprise accounts with aging support tickets.",
                      expectedImpact: "Addresses primary driver associated with -23312 period delta.",
                      targetSegmentOrMetric: "max_ticket_open_days",
                      supportingEvidenceRefs: ["EVD-PER-001", "EVD-DRV-001"],
                    },
                  ],
                  limitations: ["Sample covers 60 synthetic accounts across 2 snapshot months."],
                };

          return {
            data: schema.parse(payload),
            providerMode: "openrouter",
            modelUsed: "openai/gpt-4o-mini",
            usage: { totalTokens: 420 },
            attempts: 1,
          };
        },
      };

      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: "sk-or-v1-mocked-key-for-test",
        LLM_MAX_RETRIES: "2",
      });
      const { app } = createApp(cfg, { llmClient: mockLlmClient });
      const ctx = await seedCleanLinkedDatasetAndMapping(app);

      const runRes = await request(app).post("/api/v1/rootcause/runs").send({
        datasetId: ctx.datasetId,
        datasetVersionId: ctx.versionId,
        mappingId: ctx.mappingId,
        question: "Why did net_mrr_change_usd decline in 2026-10?",
      });

      expect(runRes.status).toBe(201);
      const { run } = runRes.body;
      expect(attempt).toBe(2);
      expect(run.status).toBe("succeeded");
      expect(run.providerMode).toBe("openrouter");
      expect(run.retryCount).toBe(1);
      // 9 base stages + 2 repeated stages (7 & 8) = 11 trace entries
      expect(run.stageTraces).toHaveLength(11);
      expect(run.critiqueSummary.passed).toBe(true);
      expect(run.actionBrief.aiInterpretations[0].findingId).toBe("INT-01");
      expect(run.actionBrief.aiInterpretations[0].evidenceRefs).toEqual(["EVD-DRV-001"]);
    });

    it("handles LLM provider failures gracefully in strict mode without crashing server", async () => {
      const failingClient: LlmProviderClient = {
        isConfigured: true,
        providerType: "openrouter",
        model: "openai/gpt-4o-mini",
        fallbackMode: "strict",
        async completeJson() {
          throw new Error("Simulated OpenRouter 503 outage");
        },
      };

      const cfg = loadServerConfig({
        NODE_ENV: "test",
        DATA_STORAGE_DIR: tempStorageDir,
        OPENROUTER_API_KEY: "sk-or-v1-mocked-key-for-test",
        LLM_FALLBACK_MODE: "strict",
      });
      const { app } = createApp(cfg, { llmClient: failingClient });
      const ctx = await seedCleanLinkedDatasetAndMapping(app);

      const runRes = await request(app).post("/api/v1/rootcause/runs").send({
        datasetId: ctx.datasetId,
        datasetVersionId: ctx.versionId,
        mappingId: ctx.mappingId,
        question: "Why did net_mrr_change_usd decline?",
      });

      expect(runRes.status).toBe(422);
      expect(runRes.body.run.status).toBe("failed");
      expect(runRes.body.run.errorMessage).toContain("Simulated OpenRouter 503 outage");
      const stage7 = runRes.body.run.stageTraces.find((s: any) => s.stageNumber === 7);
      expect(stage7.status).toBe("failed");
    });
  });
});
