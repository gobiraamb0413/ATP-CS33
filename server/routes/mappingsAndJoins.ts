import crypto from "crypto";
import { Router } from "express";
import {
  DatasetRecord,
  DatasetVersionMetadata,
  JoinApplyRequestSchema,
  JoinPreviewRequestSchema,
  SemanticFieldMappingInputSchema,
} from "../../shared/contracts";
import type { ServerConfig } from "../config/env";
import type { FileRepository } from "../storage/repository";
import { AppError } from "../utils/errors";
import {
  evaluateAndExecuteJoin,
  suggestFieldMapping,
  validateAndBuildMapping,
} from "../engine/joiner";
import { profileDataset } from "../engine/profiler";

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export function createMappingsAndJoinsRouter(
  config: ServerConfig,
  repo: FileRepository
): Router {
  const router = Router();

  // Fetch saved mappings + deterministic suggested mapping for a dataset version
  router.get("/mappings/dataset/:datasetId", async (req, res, next) => {
    try {
      const dataset = await repo.getDataset(req.params.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${req.params.datasetId}' not found.`, 404);
      }

      const targetVersionId =
        typeof req.query.versionId === "string" && req.query.versionId.trim()
          ? req.query.versionId.trim()
          : dataset.activeVersionId;

      const versionMeta = dataset.versions.find((v) => v.versionId === targetVersionId);
      if (!versionMeta) {
        throw new AppError("VERSION_NOT_FOUND", `Version '${targetVersionId}' not found.`, 404);
      }

      const mappings = await repo.listMappingsForDataset(dataset.datasetId);
      const suggestedMapping = suggestFieldMapping(versionMeta);

      res.json({
        mappings,
        suggestedMapping: {
          datasetId: dataset.datasetId,
          datasetVersionId: versionMeta.versionId,
          ...suggestedMapping,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // Validate and persist a semantic field mapping
  router.post("/mappings", async (req, res, next) => {
    try {
      const input = SemanticFieldMappingInputSchema.parse(req.body);
      const dataset = await repo.getDataset(input.datasetId);
      if (!dataset) {
        throw new AppError("DATASET_NOT_FOUND", `Dataset '${input.datasetId}' not found.`, 404);
      }

      const versionMeta = dataset.versions.find((v) => v.versionId === input.datasetVersionId);
      if (!versionMeta) {
        throw new AppError(
          "VERSION_NOT_FOUND",
          `Version '${input.datasetVersionId}' does not exist on dataset '${dataset.name}'.`,
          404
        );
      }

      const mapping = validateAndBuildMapping(input, versionMeta);
      await repo.saveMapping(mapping);

      res.status(201).json({ mapping });
    } catch (err) {
      next(err);
    }
  });

  async function resolveJoinInputs(input: {
    leftDatasetId: string;
    leftVersionId?: string;
    rightDatasetId: string;
    rightVersionId?: string;
  }) {
    const leftDataset = await repo.getDataset(input.leftDatasetId);
    if (!leftDataset) {
      throw new AppError("LEFT_DATASET_NOT_FOUND", `Left dataset '${input.leftDatasetId}' not found.`, 404);
    }
    const rightDataset = await repo.getDataset(input.rightDatasetId);
    if (!rightDataset) {
      throw new AppError("RIGHT_DATASET_NOT_FOUND", `Right dataset '${input.rightDatasetId}' not found.`, 404);
    }

    const leftVersionId = input.leftVersionId || leftDataset.activeVersionId;
    const rightVersionId = input.rightVersionId || rightDataset.activeVersionId;

    const leftMeta = leftDataset.versions.find((v) => v.versionId === leftVersionId);
    if (!leftMeta) {
      throw new AppError("LEFT_VERSION_NOT_FOUND", `Left dataset version '${leftVersionId}' not found.`, 404);
    }
    const rightMeta = rightDataset.versions.find((v) => v.versionId === rightVersionId);
    if (!rightMeta) {
      throw new AppError("RIGHT_VERSION_NOT_FOUND", `Right dataset version '${rightVersionId}' not found.`, 404);
    }

    const leftStored = await repo.getVersionRows(leftVersionId);
    const rightStored = await repo.getVersionRows(rightVersionId);
    if (!leftStored || !rightStored) {
      throw new AppError("VERSION_DATA_MISSING", "Stored dataset rows for join were not found.", 404);
    }

    return {
      leftDataset,
      rightDataset,
      leftMeta,
      rightMeta,
      leftStored,
      rightStored,
      leftVersionId,
      rightVersionId,
    };
  }

  // Dry-run join validation, cardinality inspection, and row preview
  router.post("/joins/preview", async (req, res, next) => {
    try {
      const input = JoinPreviewRequestSchema.parse(req.body);
      const ctx = await resolveJoinInputs(input);

      const evaluated = evaluateAndExecuteJoin(
        {
          leftColumnNames: ctx.leftStored.columnNames,
          leftRows: ctx.leftStored.rows,
          leftProfileColumns: ctx.leftMeta.profile.columns,
          rightColumnNames: ctx.rightStored.columnNames,
          rightRows: ctx.rightStored.rows,
          rightProfileColumns: ctx.rightMeta.profile.columns,
          request: {
            ...input,
            leftVersionId: ctx.leftVersionId,
            rightVersionId: ctx.rightVersionId,
          },
          maxOutputRows: config.maxDatasetRows,
        },
        false
      );

      res.json(evaluated.validation);
    } catch (err) {
      next(err);
    }
  });

  // Execute compatible join and materialize a new first-class profiled DatasetRecord
  router.post("/joins/apply", async (req, res, next) => {
    try {
      const input = JoinApplyRequestSchema.parse(req.body);
      const ctx = await resolveJoinInputs(input);

      const evaluated = evaluateAndExecuteJoin(
        {
          leftColumnNames: ctx.leftStored.columnNames,
          leftRows: ctx.leftStored.rows,
          leftProfileColumns: ctx.leftMeta.profile.columns,
          rightColumnNames: ctx.rightStored.columnNames,
          rightRows: ctx.rightStored.rows,
          rightProfileColumns: ctx.rightMeta.profile.columns,
          request: {
            ...input,
            leftVersionId: ctx.leftVersionId,
            rightVersionId: ctx.rightVersionId,
          },
          maxOutputRows: config.maxDatasetRows,
        },
        true
      );

      if (!evaluated.validation.compatible) {
        throw new AppError(
          "INVALID_JOIN_CONFIG",
          evaluated.validation.errors.join(" ") || "Join configuration failed compatibility validation.",
          400,
          { validation: evaluated.validation }
        );
      }

      if (evaluated.rows.length === 0) {
        throw new AppError(
          "EMPTY_JOIN_RESULT",
          "Join produced 0 rows. Verify join keys or use a LEFT join.",
          400
        );
      }

      const profile = profileDataset(evaluated.columnNames, evaluated.rows);
      const now = new Date().toISOString();
      const datasetId = makeShortId("ds");
      const versionId = makeShortId("ver");

      const displayName =
        input.joinedDatasetName?.trim() ||
        `${ctx.leftDataset.name} + ${ctx.rightDataset.name} (${input.joinType.toUpperCase()})`;

      const versionMeta: DatasetVersionMetadata = {
        versionId,
        datasetId,
        versionNumber: 1,
        createdAt: now,
        rowCount: evaluated.rows.length,
        columnCount: evaluated.columnNames.length,
        columnNames: evaluated.columnNames,
        cleaningNotes: `Linked ${ctx.leftDataset.name} (v${ctx.leftMeta.versionNumber}) ${input.joinType.toUpperCase()} JOIN ${ctx.rightDataset.name} (v${ctx.rightMeta.versionNumber}) on ${input.leftKey} = ${input.rightKey} [${evaluated.validation.cardinality}]`,
        profile,
      };

      const joinedRecord: DatasetRecord = {
        datasetId,
        name: displayName,
        sourceType: "joined",
        originalFileName: `${ctx.leftDataset.originalFileName}+${ctx.rightDataset.originalFileName}`,
        fileFormat: "joined",
        availableSheets: [],
        activeVersionId: versionId,
        activeVersionNumber: 1,
        versions: [versionMeta],
        cleaningHistory: [],
        joinLineage: {
          leftDatasetId: ctx.leftDataset.datasetId,
          leftVersionId: ctx.leftVersionId,
          rightDatasetId: ctx.rightDataset.datasetId,
          rightVersionId: ctx.rightVersionId,
          leftKey: input.leftKey,
          rightKey: input.rightKey,
          joinType: input.joinType,
          cardinality: evaluated.validation.cardinality,
          leftMatchPct: evaluated.validation.leftMatchPct,
        },
        createdAt: now,
        updatedAt: now,
      };

      await repo.saveVersionRows({
        versionId,
        datasetId,
        versionNumber: 1,
        columnNames: evaluated.columnNames,
        rows: evaluated.rows,
      });
      await repo.saveDataset(joinedRecord);

      res.status(201).json({
        dataset: joinedRecord,
        activeVersionId: versionId,
        previewRows: evaluated.rows.slice(0, 50),
        totalRows: evaluated.rows.length,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
