import fs from "fs/promises";
import os from "os";
import path from "path";
import request from "supertest";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { loadServerConfig } from "../server/config/env";
import { createApp } from "../server/app";

describe("Phase 3 — Data Ingestion, Profiling, and Controlled Quality Workflow", () => {
  let tempStorageDir: string;

  beforeAll(async () => {
    tempStorageDir = await fs.mkdtemp(path.join(os.tmpdir(), "devconcord-phase3-"));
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

  describe("1. Valid CSV & Multi-Sheet XLSX Upload, Profiling & Quality Detection", () => {
    it("uploads valid CSV, computes deterministic column stats, and detects exact quality defects", async () => {
      const app = buildTestApp();
      const csvPath = path.resolve(process.cwd(), "fixtures", "saas_accounts_billing.csv");

      const res = await request(app)
        .post("/api/v1/datasets/upload")
        .field("name", "Billing Q3-Q4 Upload")
        .attach("file", csvPath);

      expect(res.status).toBe(201);
      const { dataset, previewRows, totalRows } = res.body;
      expect(dataset.name).toBe("Billing Q3-Q4 Upload");
      expect(dataset.fileFormat).toBe("csv");
      expect(totalRows).toBe(123);
      expect(previewRows).toHaveLength(50);

      const v1 = dataset.versions[0];
      expect(v1.versionNumber).toBe(1);
      expect(v1.columnCount).toBe(10);
      expect(v1.profile.exactDuplicateRowCount).toBe(3);

      const mrrCol = v1.profile.columns.find((c: any) => c.name === "monthly_mrr_usd");
      expect(mrrCol.inferredType).toBe("number");
      expect(mrrCol.nullCount).toBe(5);
      expect(mrrCol.numericStats.median).toBeGreaterThan(0);

      const seatsCol = v1.profile.columns.find((c: any) => c.name === "licensed_seats");
      expect(seatsCol.numericStats.max).toBe(9999);
      expect(seatsCol.numericStats.iqrOutlierCount).toBeGreaterThanOrEqual(2);

      const issueTypes = v1.profile.qualityIssues.map((i: any) => i.type);
      expect(issueTypes).toContain("duplicate_rows");
      expect(issueTypes).toContain("missing_values");
      expect(issueTypes).toContain("whitespace_or_casing");
      expect(issueTypes).toContain("numeric_outliers");
    });

    it("uploads multi-sheet XLSX workbook, discovers sheets, and supports worksheet switching", async () => {
      const app = buildTestApp();
      const xlsxPath = path.resolve(process.cwd(), "fixtures", "product_usage_support.xlsx");

      const res = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", xlsxPath);

      expect(res.status).toBe(201);
      const { dataset, totalRows } = res.body;
      expect(dataset.fileFormat).toBe("xlsx");
      expect(dataset.availableSheets).toEqual(["Usage_And_Support", "Data_Dictionary"]);
      expect(totalRows).toBe(120);
      expect(dataset.versions[0].sheetName).toBe("Usage_And_Support");

      const npsCol = dataset.versions[0].profile.columns.find((c: any) => c.name === "nps_score");
      expect(npsCol.nullCount).toBe(4);

      // Switch to second worksheet ("Data_Dictionary")
      const switchRes = await request(app)
        .post(`/api/v1/datasets/${dataset.datasetId}/sheet`)
        .send({ sheetName: "Data_Dictionary" });

      expect(switchRes.status).toBe(200);
      expect(switchRes.body.totalRows).toBe(4);
      expect(switchRes.body.dataset.activeVersionNumber).toBe(2);
      const v2 = switchRes.body.dataset.versions[1];
      expect(v2.sheetName).toBe("Data_Dictionary");
      expect(v2.columnNames).toEqual(["column_name", "description"]);

      // Invalid worksheet name produces 400 SHEET_NOT_FOUND
      const badSheetRes = await request(app)
        .post(`/api/v1/datasets/${dataset.datasetId}/sheet`)
        .send({ sheetName: "NonExistentTab" });
      expect(badSheetRes.status).toBe(400);
      expect(badSheetRes.body.error.code).toBe("SHEET_NOT_FOUND");
    });
  });

  describe("2. Controlled Data Corrections: Dry-Run Preview vs. Versioned Apply & Lineage", () => {
    it("previews corrections without mutating v1, then applies corrections into v2 with full audit history", async () => {
      const app = buildTestApp();
      const sampleRes = await request(app).post("/api/v1/datasets/samples/saas_accounts_billing");
      expect(sampleRes.status).toBe(201);

      const datasetId = sampleRes.body.dataset.datasetId;
      const v1Id = sampleRes.body.activeVersionId;
      const v1Score = sampleRes.body.dataset.versions[0].profile.qualityScore;

      const operations = [
        { op: "drop_exact_duplicates" },
        { op: "trim_whitespace", column: "plan_tier" },
        { op: "normalize_case", column: "plan_tier", params: { caseMode: "title" } },
        { op: "impute_numeric_median", column: "monthly_mrr_usd" },
        { op: "clip_iqr_outliers", column: "licensed_seats" },
      ];

      // Step A: Dry-run preview
      const previewRes = await request(app)
        .post(`/api/v1/datasets/${datasetId}/clean/preview`)
        .send({ versionId: v1Id, operations });

      expect(previewRes.status).toBe(200);
      expect(previewRes.body.rowsBefore).toBe(123);
      expect(previewRes.body.rowsAfter).toBe(120);
      expect(previewRes.body.rowsDropped).toBe(3);
      expect(previewRes.body.cellsModified).toBeGreaterThanOrEqual(11);
      expect(previewRes.body.projectedQualityScore).toBeGreaterThan(v1Score);
      expect(previewRes.body.diffs.length).toBeGreaterThan(0);

      // Verify v1 was NOT mutated by preview
      const checkUnchanged = await request(app).get(`/api/v1/datasets/${datasetId}`);
      expect(checkUnchanged.body.dataset.activeVersionNumber).toBe(1);
      expect(checkUnchanged.body.totalRows).toBe(123);
      expect(checkUnchanged.body.dataset.cleaningHistory).toHaveLength(0);

      // Step B: Apply corrections -> commits v2
      const applyRes = await request(app)
        .post(`/api/v1/datasets/${datasetId}/clean/apply`)
        .send({ versionId: v1Id, operations });

      expect(applyRes.status).toBe(201);
      const updatedDataset = applyRes.body.dataset;
      expect(updatedDataset.activeVersionNumber).toBe(2);
      expect(applyRes.body.totalRows).toBe(120);
      expect(updatedDataset.cleaningHistory).toHaveLength(1);
      expect(updatedDataset.cleaningHistory[0].fromVersionNumber).toBe(1);
      expect(updatedDataset.cleaningHistory[0].toVersionNumber).toBe(2);
      expect(updatedDataset.cleaningHistory[0].summary).toContain("Removed 3 exact duplicate row(s)");

      const v2Meta = updatedDataset.versions.find((v: any) => v.versionNumber === 2);
      expect(v2Meta.profile.exactDuplicateRowCount).toBe(0);
      const v2Mrr = v2Meta.profile.columns.find((c: any) => c.name === "monthly_mrr_usd");
      expect(v2Mrr.nullCount).toBe(0);
      const v2Tier = v2Meta.profile.columns.find((c: any) => c.name === "plan_tier");
      expect(v2Tier.uniqueCount).toBe(3);
      const v2Seats = v2Meta.profile.columns.find((c: any) => c.name === "licensed_seats");
      expect(v2Seats.numericStats.max).toBeLessThan(9999);

      // Verify original v1 remains intact and inspectable
      const fetchV1 = await request(app).get(
        `/api/v1/datasets/${datasetId}?versionId=${encodeURIComponent(v1Id)}`
      );
      expect(fetchV1.status).toBe(200);
      expect(fetchV1.body.totalRows).toBe(123);
    });

    it("handles mixed-type numeric coercion and categorical mode imputation accurately", async () => {
      const app = buildTestApp();
      const mixedCsv = [
        "id,revenue,segment",
        "1,$1200.50,Core",
        "2,2400,Core",
        "3,$3,600.00,",
        "4,not_a_number,Enterprise",
        "5,1800,Core",
      ].join("\n");

      const upRes = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from(mixedCsv, "utf8"), "mixed_revenue.csv");

      expect(upRes.status).toBe(201);
      const dsId = upRes.body.dataset.datasetId;
      const revCol = upRes.body.dataset.versions[0].profile.columns.find(
        (c: any) => c.name === "revenue"
      );
      expect(revCol.inferredType).toBe("mixed");

      const cleanRes = await request(app)
        .post(`/api/v1/datasets/${dsId}/clean/apply`)
        .send({
          operations: [
            { op: "coerce_numeric", column: "revenue" },
            { op: "impute_numeric_mean", column: "revenue" },
            { op: "impute_categorical_mode", column: "segment" },
          ],
        });

      expect(cleanRes.status).toBe(201);
      const v2 = cleanRes.body.dataset.versions[1];
      const cleanedRev = v2.profile.columns.find((c: any) => c.name === "revenue");
      expect(cleanedRev.inferredType).toBe("number");
      expect(cleanedRev.nullCount).toBe(0);

      const cleanedSeg = v2.profile.columns.find((c: any) => c.name === "segment");
      expect(cleanedSeg.nullCount).toBe(0);
    });
  });

  describe("3. Malformed, Empty, Invalid, and Oversized Dataset Failure Handling", () => {
    it("rejects missing file attachment with 400 MISSING_UPLOAD_FILE", async () => {
      const app = buildTestApp();
      const res = await request(app).post("/api/v1/datasets/upload");
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("MISSING_UPLOAD_FILE");
    });

    it("rejects unsupported file extensions (.pdf / .json) with 400 INVALID_FILE_FORMAT", async () => {
      const app = buildTestApp();
      const res = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from("%PDF-1.5 fake pdf", "utf8"), "report.pdf");

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_FILE_FORMAT");
    });

    it("rejects 0-byte empty CSV and header-only CSV with clear 400 error codes", async () => {
      const app = buildTestApp();

      const emptyRes = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.alloc(0), "empty.csv");
      expect(emptyRes.status).toBe(400);
      expect(emptyRes.body.error.code).toBe("EMPTY_FILE");

      const headerOnlyRes = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from("col_a,col_b,col_c\n", "utf8"), "headers_only.csv");
      expect(headerOnlyRes.status).toBe(400);
      expect(headerOnlyRes.body.error.code).toBe("EMPTY_DATASET_ROWS");
    });

    it("rejects binary null-byte payload disguised as .csv with 400 INVALID_FILE_ENCODING", async () => {
      const app = buildTestApp();
      const binaryBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00, 0x1a, 0x0a]);
      const res = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", binaryBuf, "disguised_image.csv");

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_FILE_ENCODING");
    });

    it("rejects corrupted .xlsx file with 400 MALFORMED_XLSX", async () => {
      const app = buildTestApp();
      const corruptXlsx = Buffer.from("not a valid zip or ooxml excel workbook", "utf8");
      const res = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", corruptXlsx, "broken.xlsx");

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("MALFORMED_XLSX");
    });

    it("enforces row count limit (413 DATASET_TOO_LARGE) and upload byte size limit (413 FILE_TOO_LARGE)", async () => {
      const smallRowLimitApp = buildTestApp({ MAX_DATASET_ROWS: "100" });
      const csvPath = path.resolve(process.cwd(), "fixtures", "saas_accounts_billing.csv");

      const rowLimitRes = await request(smallRowLimitApp)
        .post("/api/v1/datasets/upload")
        .attach("file", csvPath);
      expect(rowLimitRes.status).toBe(413);
      expect(rowLimitRes.body.error.code).toBe("DATASET_TOO_LARGE");

      const smallByteApp = buildTestApp({ MAX_UPLOAD_MB: "1" });
      const bigBuf = Buffer.alloc(1024 * 1024 + 512, "a");
      const byteLimitRes = await request(smallByteApp)
        .post("/api/v1/datasets/upload")
        .attach("file", bigBuf, "oversized.csv");
      expect(byteLimitRes.status).toBe(413);
      expect(byteLimitRes.body.error.code).toBe("FILE_TOO_LARGE");
    });

    it("rejects cleaning operations targeting unknown columns or emptying 100% of rows", async () => {
      const app = buildTestApp();
      const csv = "id,opt_val\n1,\n2,\n";
      const up = await request(app)
        .post("/api/v1/datasets/upload")
        .attach("file", Buffer.from(csv, "utf8"), "sparse.csv");
      const dsId = up.body.dataset.datasetId;

      const unknownColRes = await request(app)
        .post(`/api/v1/datasets/${dsId}/clean/preview`)
        .send({ operations: [{ op: "trim_whitespace", column: "non_existent" }] });
      expect(unknownColRes.status).toBe(400);
      expect(unknownColRes.body.error.code).toBe("COLUMN_NOT_FOUND");

      const wipeAllRes = await request(app)
        .post(`/api/v1/datasets/${dsId}/clean/apply`)
        .send({ operations: [{ op: "drop_rows_with_null", column: "opt_val" }] });
      expect(wipeAllRes.status).toBe(400);
      expect(wipeAllRes.body.error.code).toBe("CLEANING_EMPTIES_DATASET");
    });
  });
});
