import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  CleanPreviewRequestSchema,
  CleaningAuditEntry,
  DatasetRecord,
  DatasetVersionMetadata,
} from "../../shared/contracts";
import type { ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";
import { AppError } from "../utils/errors";
import { parseTabularBuffer } from "../engine/parser";
import { profileDataset } from "../engine/profiler";
import { executeCleaningPipeline } from "../engine/cleaner";

const SAMPLE_CATALOG: Record<
  string,
  { fileName: string; displayName: string }
> = {
  saas_accounts_billing: {
    fileName: "saas_accounts_billing.csv",
    displayName: "SaaS Accounts & Billing (Q3–Q4 Sample CSV)",
  },
  product_usage_support: {
    fileName: "product_usage_support.xlsx",
    displayName: "Product Usage & Support Telemetry (Multi-Sheet Sample XLSX)",
  },
};

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export async function ingestBufferIntoRepository(
  repo: FileRepository,
  config: ServerConfig,
  params: {
    buffer: Buffer;
    originalFileName: string;
    displayName?: string;
    sheetName?: string;
    sourceType: "upload" | "sample";
  }
) {
  const parsed = await parseTabularBuffer(params.buffer, {
    originalFileName: params.originalFileName,
    sheetName: params.sheetName,
    maxRows: config.maxDatasetRows,
  });

  const profile = profileDataset(parsed.columnNames, parsed.rows);
  const now = new Date().toISOString();
  const datasetId = makeShortId("ds");
  const versionId = makeShortId("ver");

  const versionMeta: DatasetVersionMetadata = {
    versionId,
    datasetId,
    versionNumber: 1,
    createdAt: now,
    rowCount: parsed.rows.length,
    columnCount: parsed.columnNames.length,
    columnNames: parsed.columnNames,
    sheetName: parsed.selectedSheet,
    cleaningNotes: "Initial raw ingestion (v1)",
    profile,
  };

  const cleanDisplayName =
    params.displayName?.trim() ||
    path.basename(params.originalFileName, path.extname(params.originalFileName));

  const datasetRecord: DatasetRecord = {
    datasetId,
    name: cleanDisplayName,
    sourceType: params.sourceType,
    originalFileName: params.originalFileName,
    fileFormat: parsed.fileFormat,
    availableSheets: parsed.availableSheets,
    activeVersionId: versionId,
    activeVersionNumber: 1,
    versions: [versionMeta],
    cleaningHistory: [],
    createdAt: now,
    updatedAt: now,
  };

  await repo.saveVersionRows({
    versionId,
    datasetId,
    versionNumber: 1,
    columnNames: parsed.columnNames,
    rows: parsed.rows,
  });
  await repo.saveRawUpload(datasetId, parsed.fileFormat, params.buffer);
  await repo.saveDataset(datasetRecord);

  return {
    dataset: datasetRecord,
    activeVersionId: versionId,
    previewRows: parsed.rows.slice(0, 50),
    totalRows: parsed.rows.length,
  };
}

export function createDatasetsRouter(config: ServerConfig, repo: FileRepository): Router {
  const router = Router();
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.maxUploadBytes,
      files: 1,
    },
  });

  // List all datasets
  router.get("/datasets", async (_req, res, next) => {
    try {
      const datasets = await repo.listDatasets();
      res.json({ datasets });
    } catch (err) {
      next(err);
    }
  });

  // Upload a CSV or XLSX dataset
  router.post("/datasets/upload", upload.single("file"), async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(
          "MISSING_UPLOAD_FILE",
          "No file attached. Provide a .csv or .xlsx file in the 'file' form field.",
          400
        );
      }

      const displayName = typeof req.body?.name === "string" ? req.body.name : undefined;
      const sheetName = typeof req.body?.sheetName === "string" ? req.body.sheetName : undefined;

      const payload = await ingestBufferIntoRepository(repo, config, {
        buffer: req.file.buffer,
        originalFileName: req.file.originalname,
        displayName,
        sheetName,
        sourceType: "upload",
      });

      res.status(201).json(payload);
    } catch (err) {
      next(err);
    }
  });

  // Load a bundled privacy-safe sample CSV or XLSX dataset through the real parser
  router.post("/datasets/samples/:sampleKey", async (req, res, next) => {
    try {
      const sampleKey = req.params.sampleKey;
      const entry = SAMPLE_CATALOG[sampleKey];
      if (!entry) {
        throw new AppError(
          "SAMPLE_NOT_FOUND",
          `Unknown sample key '${sampleKey}'. Valid samples: ${Object.keys(SAMPLE_CATALOG).join(", ")}.`,
          404
        );
      }

      const fixturePath = path.resolve(process.cwd(), "fixtures", entry.fileName);
      let buffer: Buffer;
      try {
        buffer = await fs.readFile(fixturePath);
      } catch {
        throw new AppError(
          "FIXTURE_MISSING",
          `Sample file '${entry.fileName}' is missing on disk. Run 'npm run fixtures:generate'.`,
          500
        );
      }

      const sheetName = typeof req.body?.sheetName === "string" ? req.body.sheetName : undefined;
      const payload = await ingestBufferIntoRepository(repo, config, {
        buffer,
        originalFileName: entry.fileName,
        displayName: entry.displayName,
        sheetName,
        sourceType: "sample",
      });

      res.status(201).json(payload);
    } catch (err) {
      next(err);
    }
  });

  // Fetch dataset details, version metadata, profile, quality issues, and paginated row preview
  router.get("/datasets/:datasetId", async (req, res, next) => {
    try {
      const dataset = await repo.getDataset(req.params.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${req.params.datasetId}' not found.`, 404);
      }

      const requestedVersionId =
        typeof req.query.versionId === "string" && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : dataset.activeVersionId;

      const versionExists = dataset.versions.some((v) => v.versionId === requestedVersionId);
      if (!versionExists) {
        throw new AppError(
          "VERSION_NOT_FOUND",
          `Version '${requestedVersionId}' does not belong to dataset '${dataset.datasetId}'.`,
          404
        );
      }

      const storedRows = await repo.getVersionRows(requestedVersionId);
      if (!storedRows) {
        throw new AppError("VERSION_DATA_MISSING", "Stored dataset rows were not found.", 404);
      }

      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
      const offset = Math.max(0, Number(req.query.offset) || 0);

      res.json({
        dataset,
        activeVersionId: requestedVersionId,
        previewRows: storedRows.rows.slice(offset, offset + limit),
        totalRows: storedRows.rows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  // Switch active worksheet on a multi-sheet XLSX dataset
  router.post("/datasets/:datasetId/sheet", async (req, res, next) => {
    try {
      const body = z.object({ sheetName: z.string().min(1) }).parse(req.body);
      const dataset = await repo.getDataset(req.params.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${req.params.datasetId}' not found.`, 404);
      }
      if (dataset.fileFormat !== "xlsx") {
        throw new AppError("NOT_AN_XLSX_DATASET", "Worksheet selection is only supported on .xlsx datasets.", 400);
      }

      const rawBuffer = await repo.getRawUpload(dataset.datasetId, "xlsx");
      if (!rawBuffer) {
        throw new AppError("RAW_WORKBOOK_MISSING", "Original .xlsx workbook buffer is unavailable.", 404);
      }

      const parsed = await parseTabularBuffer(rawBuffer, {
        originalFileName: dataset.originalFileName,
        sheetName: body.sheetName,
        maxRows: config.maxDatasetRows,
      });

      const profile = profileDataset(parsed.columnNames, parsed.rows);
      const nextVersionNum = dataset.versions.length + 1;
      const versionId = makeShortId("ver");
      const now = new Date().toISOString();

      const newVersionMeta: DatasetVersionMetadata = {
        versionId,
        datasetId: dataset.datasetId,
        versionNumber: nextVersionNum,
        createdAt: now,
        rowCount: parsed.rows.length,
        columnCount: parsed.columnNames.length,
        columnNames: parsed.columnNames,
        sheetName: parsed.selectedSheet,
        cleaningNotes: `Loaded worksheet '${parsed.selectedSheet}'`,
        profile,
      };

      dataset.versions.push(newVersionMeta);
      dataset.activeVersionId = versionId;
      dataset.activeVersionNumber = nextVersionNum;
      dataset.updatedAt = now;

      await repo.saveVersionRows({
        versionId,
        datasetId: dataset.datasetId,
        versionNumber: nextVersionNum,
        columnNames: parsed.columnNames,
        rows: parsed.rows,
      });
      await repo.saveDataset(dataset);

      res.json({
        dataset,
        activeVersionId: versionId,
        previewRows: parsed.rows.slice(0, 50),
        totalRows: parsed.rows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  // Preview suggested cleaning operations without mutating dataset versions
  router.post("/datasets/:datasetId/clean/preview", async (req, res, next) => {
    try {
      const input = CleanPreviewRequestSchema.parse(req.body);
      const dataset = await repo.getDataset(req.params.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${req.params.datasetId}' not found.`, 404);
      }

      const targetVersionId = input.versionId || dataset.activeVersionId;
      const stored = await repo.getVersionRows(targetVersionId);
      if (!stored) {
        throw new AppError("VERSION_NOT_FOUND", `Dataset version '${targetVersionId}' not found.`, 404);
      }

      const execution = executeCleaningPipeline(stored.columnNames, stored.rows, input.operations);

      res.json({
        datasetId: dataset.datasetId,
        versionId: targetVersionId,
        rowsBefore: execution.rowsBefore,
        rowsAfter: execution.rowsAfter,
        rowsDropped: execution.rowsDropped,
        cellsModified: execution.cellsModified,
        projectedQualityScore: execution.updatedProfile.qualityScore,
        diffs: execution.diffs,
      });
    } catch (err) {
      next(err);
    }
  });

  // Apply selected cleaning operations and persist an immutable new dataset version + audit log
  router.post("/datasets/:datasetId/clean/apply", async (req, res, next) => {
    try {
      const input = CleanPreviewRequestSchema.parse(req.body);
      const dataset = await repo.getDataset(req.params.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${req.params.datasetId}' not found.`, 404);
      }

      const sourceVersionId = input.versionId || dataset.activeVersionId;
      const sourceVersionMeta = dataset.versions.find((v) => v.versionId === sourceVersionId);
      const stored = await repo.getVersionRows(sourceVersionId);
      if (!stored || !sourceVersionMeta) {
        throw new AppError("VERSION_NOT_FOUND", `Dataset version '${sourceVersionId}' not found.`, 404);
      }

      const execution = executeCleaningPipeline(stored.columnNames, stored.rows, input.operations);

      const nextVersionNumber = dataset.versions.length + 1;
      const newVersionId = makeShortId("ver");
      const now = new Date().toISOString();
      const summaryText = execution.operationSummaries.join("; ");

      const newVersionMeta: DatasetVersionMetadata = {
        versionId: newVersionId,
        datasetId: dataset.datasetId,
        versionNumber: nextVersionNumber,
        createdAt: now,
        rowCount: execution.cleanedRows.length,
        columnCount: stored.columnNames.length,
        columnNames: stored.columnNames,
        sheetName: sourceVersionMeta.sheetName,
        cleaningNotes: summaryText,
        profile: execution.updatedProfile,
      };

      const auditEntry: CleaningAuditEntry = {
        auditId: makeShortId("cln"),
        fromVersionNumber: sourceVersionMeta.versionNumber,
        toVersionNumber: nextVersionNumber,
        appliedAt: now,
        operations: input.operations,
        rowsBefore: execution.rowsBefore,
        rowsAfter: execution.rowsAfter,
        cellsModified: execution.cellsModified,
        summary: summaryText,
      };

      dataset.versions.push(newVersionMeta);
      dataset.cleaningHistory.push(auditEntry);
      dataset.activeVersionId = newVersionId;
      dataset.activeVersionNumber = nextVersionNumber;
      dataset.updatedAt = now;

      await repo.saveVersionRows({
        versionId: newVersionId,
        datasetId: dataset.datasetId,
        versionNumber: nextVersionNumber,
        columnNames: stored.columnNames,
        rows: execution.cleanedRows,
      });
      await repo.saveDataset(dataset);

      res.status(201).json({
        dataset,
        activeVersionId: newVersionId,
        previewRows: execution.cleanedRows.slice(0, 50),
        totalRows: execution.cleanedRows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
