import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadServerConfig } from "../server/config/env";
import { createApp } from "../server/app";

describe("Phase 4 — Data Mapping, Linking, and Deterministic KPI Analysis", () => {
  let tempStorageDir: string;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase4-"));
  });

  afterAll(async () => {
    await fs.rm(tempStorageDir, { recursive: true, force: true });
  });

  function buildTestApp(overrides: Record<string, string> = {}) {
    const cfg = loadServerConfig({
      NODE_ENV: "test",
      DATA_STORAGE_DIR: tempStorageDir,
      MAX_UPLOAD_MB: "5",
      MAX_DATASET_ROWS: "5000",
      ...overrides,
    });
    return createApp(cfg).app;
  }

  describe("1. Semantic Field Mapping & Schema Compatibility Checks", () => {
    it("generates suggested mapping heuristics and validates compatible mappings", async () => {
      const app = buildTestApp();
      const sampleRes = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
      expect(sampleRes.status).toBe(201);
      const datasetId = sampleRes.body.dataset.datasetId;
      const versionId = sampleRes.body.activeVersionId;

      const suggestRes = await request(app).get(`/api/v1/mappings/dataset/${datasetId}`);
      expect(suggestRes.status).toBe(200);
      expect(suggestRes.body.suggestedMapping.primaryKpiColumn).toBe("net_mrr_change_usd");
      expect(suggestRes.body.suggestedMapping.timestampColumn).toBe("snapshot_month");
      expect(suggestRes.body.suggestedMapping.entityKeyColumn).toBe("record_key");

      const saveRes = await request(app)
        .post("/api/v1/mappings")
        .send({
          datasetId,
          datasetVersionId: versionId,
          entityKeyColumn: "record_key",
          timestampColumn: "snapshot_month",
          primaryKpiColumn: "net_mrr_change_usd",
          kpiAggregation: "sum",
          segmentColumns: ["plan_tier", "region"],
          usageMetricColumns: ["licensed_seats"],
          outcomeMetricColumns: ["churn_risk_flag"],
        });

      expect(saveRes.status).toBe(201);
      expect(saveRes.body.mapping.mappingId).toMatch(/^map_/);
      expect(saveRes.body.mapping.primaryKpiColumn).toBe("net_mrr_change_usd");
    });

    it("rejects incompatible KPI types, non-temporal timestamps, missing columns, and invalid driver types", async () => {
      const app = buildTestApp();
      const sampleRes = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
      const datasetId = sampleRes.body.dataset.datasetId;
      const versionId = sampleRes.body.activeVersionId;

      // Non-numeric string column as KPI
      const badKpi = await request(app).post("/api/v1/mappings").send({
        datasetId,
        datasetVersionId: versionId,
        primaryKpiColumn: "company_name",
        kpiAggregation: "sum",
      });
      expect(badKpi.status).toBe(400);
      expect(badKpi.body.error.code).toBe("INCOMPATIBLE_KPI_TYPE");

      // Non-temporal text column as timestamp
      const badTs = await request(app).post("/api/v1/mappings").send({
        datasetId,
        datasetVersionId: versionId,
        primaryKpiColumn: "net_mrr_change_usd",
        timestampColumn: "region",
        kpiAggregation: "sum",
      });
      expect(badTs.status).toBe(400);
      expect(badTs.body.error.code).toBe("INCOMPATIBLE_TIMESTAMP_TYPE");

      // Non-existent column
      const missingCol = await request(app).post("/api/v1/mappings").send({
        datasetId,
        datasetVersionId: versionId,
        primaryKpiColumn: "non_existent_metric",
        kpiAggregation: "sum",
      });
      expect(missingCol.status).toBe(400);
      expect(missingCol.body.error.code).toBe("MAPPING_COLUMN_NOT_FOUND");

      // Duplicate KPI as usage driver
      const dupDriver = await request(app).post("/api/v1/mappings").send({
        datasetId,
        datasetVersionId: versionId,
        primaryKpiColumn: "net_mrr_change_usd",
        usageMetricColumns: ["net_mrr_change_usd"],
      });
      expect(dupDriver.status).toBe(400);
      expect(dupDriver.body.error.code).toBe("DUPLICATE_KPI_AS_DRIVER");

      // String column as numeric outcome driver
      const badDriver = await request(app).post("/api/v1/mappings").send({
        datasetId,
        datasetVersionId: versionId,
        primaryKpiColumn: "net_mrr_change_usd",
        outcomeMetricColumns: ["plan_tier"],
      });
      expect(badDriver.status).toBe(400);
      expect(badDriver.body.error.code).toBe("INCOMPATIBLE_DRIVER_TYPE");
    });
  });

  describe("2. Dataset Linking / Joining: Validation, Cardinality, Preview & Materialization", () => {
    it("detects whitespace key mismatches, validates 1:1 join after cleaning, previews, and materializes linked dataset", async () => {
      const app = buildTestApp();
      const billingRes = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
      const usageRes = await request(app).post("/api/v1/datasets/samples/product_usage_support");
      expect(billingRes.status).toBe(201);
      expect(usageRes.status).toBe(201);

      const billingId = billingRes.body.dataset.datasetId;
      const usageId = usageRes.body.dataset.datasetId;

      // Before cleaning: billing has duplicate rows and usage XLSX has 2 trailing-space keys
      const rawPreview = await request(app).post("/api/v1/joins/preview").send({
        leftDatasetId: billingId,
        rightDatasetId: usageId,
        leftKey: "record_key",
        rightKey: "record_key",
        joinType: "left",
      });
      expect(rawPreview.status).toBe(200);
      expect(rawPreview.body.cardinality).toBe("N:1");
      expect(rawPreview.body.warnings.some((w: string) => w.includes("trimming whitespace"))).toBe(true);

      // Clean both datasets
      const cleanedBilling = await request(app)
        .post(`/api/v1/datasets/${billingId}/clean/apply`)
        .send({
          operations: [
            { op: "drop_exact_duplicates" },
            { op: "trim_whitespace", column: "plan_tier" },
            { op: "normalize_case", column: "plan_tier", params: { caseMode: "title" } },
            { op: "impute_numeric_median", column: "monthly_mrr_usd" },
          ],
        });
      expect(cleanedBilling.status).toBe(201);

      const cleanedUsage = await request(app)
        .post(`/api/v1/datasets/${usageId}/clean/apply`)
        .send({
          operations: [
            { op: "trim_whitespace", column: "record_key" },
            { op: "impute_numeric_median", column: "nps_score" },
          ],
        });
      expect(cleanedUsage.status).toBe(201);

      // Preview clean 1:1 join
      const cleanPreview = await request(app).post("/api/v1/joins/preview").send({
        leftDatasetId: billingId,
        leftVersionId: cleanedBilling.body.activeVersionId,
        rightDatasetId: usageId,
        rightVersionId: cleanedUsage.body.activeVersionId,
        leftKey: "record_key",
        rightKey: "record_key",
        joinType: "left",
      });
      expect(cleanPreview.status).toBe(200);
      expect(cleanPreview.body.compatible).toBe(true);
      expect(cleanPreview.body.cardinality).toBe("1:1");
      expect(cleanPreview.body.leftMatchPct).toBe(100);
      expect(cleanPreview.body.estimatedOutputRows).toBe(120);
      expect(cleanPreview.body.previewColumns).toContain("account_id_right");
      expect(cleanPreview.body.previewColumns).toContain("seat_utilization_pct");

      // Apply join -> materializes linked dataset
      const applyJoin = await request(app).post("/api/v1/joins/apply").send({
        leftDatasetId: billingId,
        leftVersionId: cleanedBilling.body.activeVersionId,
        rightDatasetId: usageId,
        rightVersionId: cleanedUsage.body.activeVersionId,
        leftKey: "record_key",
        rightKey: "record_key",
        joinType: "left",
        joinedDatasetName: "Linked SaaS Billing + Product Usage",
      });
      expect(applyJoin.status).toBe(201);
      expect(applyJoin.body.dataset.sourceType).toBe("joined");
      expect(applyJoin.body.dataset.joinLineage.cardinality).toBe("1:1");
      expect(applyJoin.body.dataset.joinLineage.leftMatchPct).toBe(100);
      expect(applyJoin.body.totalRows).toBe(120);
    });

    it("detects M:N duplicate keys, incompatible types, 0% overlap, and rejects self-joins cleanly", async () => {
      const app = buildTestApp();
      const leftCsv = "k_str,k_num,val\nA,1,10\nA,2,20\n,3,30\n";
      const rightCsv = "k_str,k_num,extra\nA,100,x\nA,200,y\nB,300,z\n";
      const disjointCsv = "k_str,other\nZ99,1\n";

      const lUp = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from(leftCsv, "utf8"), "left.csv");
      const rUp = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from(rightCsv, "utf8"), "right.csv");
      const dUp = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from(disjointCsv, "utf8"), "disjoint.csv");

      const lId = lUp.body.dataset.datasetId;
      const rId = rUp.body.dataset.datasetId;
      const dId = dUp.body.dataset.datasetId;

      // M:N + null key warning
      const mnPreview = await request(app).post("/api/v1/joins/preview").send({
        leftDatasetId: lId,
        rightDatasetId: rId,
        leftKey: "k_str",
        rightKey: "k_str",
        joinType: "inner",
      });
      expect(mnPreview.status).toBe(200);
      expect(mnPreview.body.cardinality).toBe("M:N");
      expect(mnPreview.body.leftNullKeys).toBe(1);
      expect(mnPreview.body.estimatedOutputRows).toBe(4);
      expect(mnPreview.body.warnings.some((w: string) => w.includes("Many-to-Many"))).toBe(true);

      // Incompatible key types (string vs number)
      const typeMismatch = await request(app).post("/api/v1/joins/preview").send({
        leftDatasetId: lId,
        rightDatasetId: rId,
        leftKey: "k_str",
        rightKey: "k_num",
      });
      expect(typeMismatch.status).toBe(200);
      expect(typeMismatch.body.compatible).toBe(false);
      expect(typeMismatch.body.errors[0]).toContain("Incompatible join key types");

      // 0% key overlap -> rejected on apply
      const zeroOverlap = await request(app).post("/api/v1/joins/apply").send({
        leftDatasetId: lId,
        rightDatasetId: dId,
        leftKey: "k_str",
        rightKey: "k_str",
      });
      expect(zeroOverlap.status).toBe(400);
      expect(zeroOverlap.body.error.code).toBe("INVALID_JOIN_CONFIG");

      // Self-join rejected
      const selfJoin = await request(app).post("/api/v1/joins/preview").send({
        leftDatasetId: lId,
        rightDatasetId: lId,
        leftKey: "k_str",
        rightKey: "k_str",
      });
      expect(selfJoin.status).toBe(400);
      expect(selfJoin.body.error.code).toBe("SELF_JOIN_NOT_SUPPORTED");
    });
  });

  describe("3. Deterministic KPI, Period Variance, Segment Contribution & Driver Calculations", () => {
    it("produces 100% reproducible KPIs, period variance, segment deltas, and usage/outcome drivers with EvidenceRecords", async () => {
      const app = buildTestApp();
      const billingRes = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
      const usageRes = await request(app).post("/api/v1/datasets/samples/product_usage_support");
      const billingId = billingRes.body.dataset.datasetId;
      const usageId = usageRes.body.dataset.datasetId;

      const cb = await request(app)
        .post(`/api/v1/datasets/${billingId}/clean/apply`)
        .send({
          operations: [
            { op: "drop_exact_duplicates" },
            { op: "trim_whitespace", column: "plan_tier" },
            { op: "normalize_case", column: "plan_tier", params: { caseMode: "title" } },
            { op: "impute_numeric_median", column: "monthly_mrr_usd" },
          ],
        });
      const cu = await request(app)
        .post(`/api/v1/datasets/${usageId}/clean/apply`)
        .send({
          operations: [
            { op: "trim_whitespace", column: "record_key" },
            { op: "impute_numeric_median", column: "nps_score" },
          ],
        });

      const joined = await request(app).post("/api/v1/joins/apply").send({
        leftDatasetId: billingId,
        leftVersionId: cb.body.activeVersionId,
        rightDatasetId: usageId,
        rightVersionId: cu.body.activeVersionId,
        leftKey: "record_key",
        rightKey: "record_key",
        joinType: "left",
      });
      expect(joined.status).toBe(201);

      const linkedId = joined.body.dataset.datasetId;
      const linkedVerId = joined.body.activeVersionId;

      const mapRes = await request(app)
        .post("/api/v1/mappings")
        .send({
          datasetId: linkedId,
          datasetVersionId: linkedVerId,
          entityKeyColumn: "record_key",
          timestampColumn: "snapshot_month",
          primaryKpiColumn: "net_mrr_change_usd",
          kpiAggregation: "sum",
          segmentColumns: ["plan_tier", "region"],
          usageMetricColumns: ["seat_utilization_pct", "webhook_failure_count", "weekly_api_calls"],
          outcomeMetricColumns: ["max_ticket_open_days", "nps_score", "churn_risk_flag"],
        });
      expect(mapRes.status).toBe(201);
      const mappingId = mapRes.body.mapping.mappingId;

      // Run analysis twice to verify deterministic reproducibility
      const run1 = await request(app).post("/api/v1/analysis/run").send({
        datasetId: linkedId,
        datasetVersionId: linkedVerId,
        mappingId,
      });
      const run2 = await request(app).post("/api/v1/analysis/run").send({
        datasetId: linkedId,
        datasetVersionId: linkedVerId,
        mappingId,
      });

      expect(run1.status).toBe(200);
      expect(run2.status).toBe(200);

      const a1 = run1.body.analysis;
      const a2 = run2.body.analysis;
      expect(a1.kpiSummary).toEqual(a2.kpiSummary);
      expect(a1.periodComparison).toEqual(a2.periodComparison);
      expect(a1.segmentBreakdowns).toEqual(a2.segmentBreakdowns);
      expect(a1.driverAttributions).toEqual(a2.driverAttributions);

      // Verify Q4 contraction in synthetic data
      expect(a1.periodComparison.available).toBe(true);
      expect(a1.periodComparison.baselineLabel).toBe("2026-09");
      expect(a1.periodComparison.comparisonLabel).toBe("2026-10");
      expect(a1.periodComparison.absoluteDelta).toBeLessThan(0);

      // Enterprise tier should explain the negative shift
      const entSeg = a1.segmentBreakdowns.find(
        (s: any) => s.segmentColumn === "plan_tier" && s.segmentValue === "Enterprise"
      );
      expect(entSeg).toBeDefined();
      expect(entSeg.periodDelta).toBeLessThan(0);

      // Driver attribution should identify webhook_failure_count (negative) and seat_utilization_pct (positive)
      const webhookDrv = a1.driverAttributions.find(
        (d: any) => d.driverColumn === "webhook_failure_count"
      );
      expect(webhookDrv.status).toBe("computed");
      expect(webhookDrv.pearsonR).toBeLessThan(-0.5);
      expect(webhookDrv.direction).toBe("negative");

      const utilDrv = a1.driverAttributions.find(
        (d: any) => d.driverColumn === "seat_utilization_pct"
      );
      expect(utilDrv.status).toBe("computed");
      expect(utilDrv.pearsonR).toBeGreaterThan(0.5);

      // EvidenceRecords should cover profiling, cleaning, join, KPI, period, segments, and drivers
      const evdIds = a1.evidenceRecords.map((e: any) => e.evidenceId);
      expect(evdIds).toContain("EVD-PROF-001");
      expect(evdIds).toContain("EVD-JOIN-001");
      expect(evdIds).toContain("EVD-KPI-001");
      expect(evdIds).toContain("EVD-PER-001");
      expect(evdIds.some((id: string) => id.startsWith("EVD-SEG-"))).toBe(true);
      expect(evdIds.some((id: string) => id.startsWith("EVD-DRV-"))).toBe(true);

      // Verify filtered analysis narrows sample size & records filter predicate
      const filteredRun = await request(app).post("/api/v1/analysis/run").send({
        datasetId: linkedId,
        datasetVersionId: linkedVerId,
        mappingId,
        filters: [{ column: "plan_tier", op: "eq", value: "Enterprise" }],
      });
      expect(filteredRun.status).toBe(200);
      expect(filteredRun.body.analysis.kpiSummary.validCount).toBe(44); // 22 Enterprise accounts * 2 months
      const kpiEvd = filteredRun.body.analysis.evidenceRecords.find(
        (e: any) => e.evidenceId === "EVD-KPI-001"
      );
      expect(kpiEvd.filtersApplied).toEqual(["plan_tier eq 'Enterprise'"]);
    });

    it("handles insufficient data, zero-variance drivers, missing timestamps, and empty filter matches without fabricating results", async () => {
      const app = buildTestApp();
      const tinyCsv = [
        "id,kpi_val,const_driver,sparse_driver",
        "1,10,5,1",
        "2,20,5,2",
        "3,30,5,",
        "4,40,5,",
      ].join("\n");

      const up = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from(tinyCsv, "utf8"), "tiny.csv");
      const dsId = up.body.dataset.datasetId;
      const verId = up.body.activeVersionId;

      const mapRes = await request(app).post("/api/v1/mappings").send({
        datasetId: dsId,
        datasetVersionId: verId,
        primaryKpiColumn: "kpi_val",
        kpiAggregation: "mean",
        usageMetricColumns: ["const_driver", "sparse_driver"],
      });
      expect(mapRes.status).toBe(201);
      const mappingId = mapRes.body.mapping.mappingId;

      const anaRes = await request(app).post("/api/v1/analysis/run").send({
        datasetId: dsId,
        datasetVersionId: verId,
        mappingId,
      });
      expect(anaRes.status).toBe(200);
      const ana = anaRes.body.analysis;

      expect(ana.kpiSummary.mean).toBe(25);
      expect(ana.periodComparison.available).toBe(false);
      expect(ana.periodComparison.reasonIfUnavailable).toContain("No timestamp");

      // Both drivers must cleanly report insufficient_data rather than NaN
      for (const drv of ana.driverAttributions) {
        expect(drv.status).toBe("insufficient_data");
        expect(drv.pearsonR).toBeUndefined();
      }

      // Filter matching 0 rows must return 400 EMPTY_FILTERED_DATASET
      const emptyFilterRes = await request(app).post("/api/v1/analysis/run").send({
        datasetId: dsId,
        datasetVersionId: verId,
        mappingId,
        filters: [{ column: "kpi_val", op: "gt", value: 9999 }],
      });
      expect(emptyFilterRes.status).toBe(400);
      expect(emptyFilterRes.body.error.code).toBe("EMPTY_FILTERED_DATASET");
    });
  });
});
