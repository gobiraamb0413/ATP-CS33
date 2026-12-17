import crypto from "crypto";
import type {
  ColumnProfile,
  DatasetVersionMetadata,
  JoinPreviewRequest,
  JoinValidationResult,
  PrimitiveCell,
  SemanticFieldMapping,
  SemanticFieldMappingInput,
} from "../../shared/contracts";
import { AppError } from "../utils/errors";

function roundTo(val: number, decimals: number = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/**
 * Deterministically suggests an initial semantic field mapping based on column names and inferred types.
 */
export function suggestFieldMapping(
  versionMeta: DatasetVersionMetadata
): Omit<SemanticFieldMappingInput, "datasetId" | "datasetVersionId"> {
  const cols = versionMeta.profile.columns;
  const numCols = cols.filter((c) => c.inferredType === "number");
  const strOrDateCols = cols.filter(
    (c) => c.inferredType === "string" || c.inferredType === "date"
  );

  // Entity key heuristic
  const entityCol =
    cols.find((c) => /^(record_key|account_id|customer_id|user_id|entity_id|id)$/i.test(c.name)) ||
    cols.find((c) => /(_key|_id)$/i.test(c.name));

  // Timestamp heuristic
  const timeCol =
    cols.find((c) => c.inferredType === "date") ||
    strOrDateCols.find((c) => /(month|date|time|period|quarter|week|year)/i.test(c.name));

  // Primary KPI heuristic (prefer net_mrr_change/kpi/delta before generic mrr/arr/revenue/latency)
  const kpiCol =
    numCols.find((c) => /(net_mrr_change|kpi|delta)/i.test(c.name)) ||
    numCols.find((c) => /(mrr|arr|revenue|profit|sales|latency)/i.test(c.name)) ||
    numCols.find((c) => c.name !== entityCol?.name) ||
    cols[0];

  // Segment dimensions heuristic (categorical strings with 2..25 distinct values)
  const segmentColumns = cols
    .filter(
      (c) =>
        c.name !== entityCol?.name &&
        c.name !== timeCol?.name &&
        c.name !== kpiCol?.name &&
        (c.inferredType === "string" || c.inferredType === "boolean") &&
        c.uniqueCount >= 2 &&
        c.uniqueCount <= 25
    )
    .slice(0, 3)
    .map((c) => c.name);

  // Usage vs Customer Outcome heuristics among remaining numeric columns
  const usageMetricColumns: string[] = [];
  const outcomeMetricColumns: string[] = [];

  for (const numCol of numCols) {
    if (numCol.name === kpiCol?.name || numCol.name === entityCol?.name) continue;
    if (/(churn|nps|csat|retention|ticket|outcome|cancel|downgrade)/i.test(numCol.name)) {
      outcomeMetricColumns.push(numCol.name);
    } else if (/(seat|utilization|api|usage|active|webhook|failure|session|event|call)/i.test(numCol.name)) {
      usageMetricColumns.push(numCol.name);
    }
  }

  return {
    entityKeyColumn: entityCol?.name,
    timestampColumn: timeCol?.name,
    primaryKpiColumn: kpiCol?.name || "",
    kpiAggregation: kpiCol && /(rate|pct|ratio|flag)/i.test(kpiCol.name) ? "mean" : "sum",
    segmentColumns,
    usageMetricColumns,
    outcomeMetricColumns,
  };
}

/**
 * Validates a semantic field mapping against the dataset version's actual schema and column profiles.
 */
export function validateAndBuildMapping(
  input: SemanticFieldMappingInput,
  versionMeta: DatasetVersionMetadata
): SemanticFieldMapping {
  const colMap = new Map<string, ColumnProfile>(
    versionMeta.profile.columns.map((c) => [c.name, c])
  );
  const warnings: string[] = [];

  const requireColumn = (colName: string, roleLabel: string): ColumnProfile => {
    const found = colMap.get(colName);
    if (!found) {
      throw new AppError(
        "MAPPING_COLUMN_NOT_FOUND",
        `${roleLabel} column '${colName}' does not exist in dataset version v${versionMeta.versionNumber}.`,
        400,
        { column: colName, role: roleLabel }
      );
    }
    return found;
  };

  // 1. Primary KPI validation
  const kpiCol = requireColumn(input.primaryKpiColumn, "Primary KPI");
  if (kpiCol.inferredType !== "number" && !(kpiCol.inferredType === "boolean" && input.kpiAggregation === "rate")) {
    throw new AppError(
      "INCOMPATIBLE_KPI_TYPE",
      `Primary KPI column '${kpiCol.name}' has inferred type '${kpiCol.inferredType}', which is incompatible with quantitative KPI aggregation ('${input.kpiAggregation}'). Clean or coerce the column to numeric first.`,
      400,
      { column: kpiCol.name, inferredType: kpiCol.inferredType }
    );
  }
  if (kpiCol.nonNullCount === 0) {
    throw new AppError(
      "EMPTY_KPI_COLUMN",
      `Primary KPI column '${kpiCol.name}' contains zero non-null values.`,
      400,
      { column: kpiCol.name }
    );
  }
  if (kpiCol.nullPct > 0) {
    warnings.push(
      `Primary KPI '${kpiCol.name}' has ${kpiCol.nullCount} missing value(s) (${kpiCol.nullPct}%), which will be excluded from aggregations.`
    );
  }
  if (
    input.kpiAggregation === "rate" &&
    kpiCol.numericStats &&
    (kpiCol.numericStats.min < 0 || kpiCol.numericStats.max > 1)
  ) {
    warnings.push(
      `KPI '${kpiCol.name}' is configured with 'rate' aggregation, while observed values range from ${kpiCol.numericStats.min} to ${kpiCol.numericStats.max}. 'rate' computes the arithmetic mean across valid observations.`
    );
  }

  // 2. Optional Entity Key validation
  if (input.entityKeyColumn) {
    const entityCol = requireColumn(input.entityKeyColumn, "Entity Key");
    if (entityCol.nullCount > 0) {
      warnings.push(
        `Entity key '${entityCol.name}' contains ${entityCol.nullCount} null value(s).`
      );
    }
  }

  // 3. Optional Timestamp / Period validation
  if (input.timestampColumn) {
    const tsCol = requireColumn(input.timestampColumn, "Timestamp");
    if (tsCol.inferredType === "empty" || tsCol.inferredType === "boolean") {
      throw new AppError(
        "INCOMPATIBLE_TIMESTAMP_TYPE",
        `Timestamp column '${tsCol.name}' has inferred type '${tsCol.inferredType}' and cannot order time periods.`,
        400,
        { column: tsCol.name, inferredType: tsCol.inferredType }
      );
    }
    // Check if string column looks completely non-temporal (no digits at all in samples)
    if (
      tsCol.inferredType === "string" &&
      tsCol.sampleValues.length > 0 &&
      tsCol.sampleValues.every((s) => !/\d/.test(s))
    ) {
      throw new AppError(
        "INCOMPATIBLE_TIMESTAMP_TYPE",
        `Column '${tsCol.name}' contains non-temporal text values (e.g. '${tsCol.sampleValues[0]}') and cannot be mapped as a timestamp or period column.`,
        400,
        { column: tsCol.name, sampleValues: tsCol.sampleValues }
      );
    }
    if (tsCol.uniqueCount < 2) {
      warnings.push(
        `Timestamp column '${tsCol.name}' has only ${tsCol.uniqueCount} distinct period value; period-over-period variance comparison requires at least 2 periods.`
      );
    }
  }

  // 4. Segment columns validation
  for (const segName of input.segmentColumns) {
    const segCol = requireColumn(segName, "Segment Dimension");
    if (segCol.uniqueCount > 50) {
      warnings.push(
        `Segment column '${segCol.name}' has high cardinality (${segCol.uniqueCount} unique values); top segments by impact will be prioritized.`
      );
    }
  }

  // 5. Usage & Outcome driver columns validation
  const checkQuantitativeDriver = (colName: string, roleLabel: string) => {
    if (colName === input.primaryKpiColumn) {
      throw new AppError(
        "DUPLICATE_KPI_AS_DRIVER",
        `Column '${colName}' cannot be mapped simultaneously as Primary KPI and ${roleLabel}.`,
        400,
        { column: colName }
      );
    }
    const dCol = requireColumn(colName, roleLabel);
    if (dCol.inferredType !== "number" && dCol.inferredType !== "boolean") {
      throw new AppError(
        "INCOMPATIBLE_DRIVER_TYPE",
        `${roleLabel} column '${dCol.name}' has inferred type '${dCol.inferredType}'. Quantitative usage/outcome driver analysis requires numeric or boolean columns.`,
        400,
        { column: dCol.name, inferredType: dCol.inferredType }
      );
    }
    if (dCol.nullPct >= 25) {
      warnings.push(
        `${roleLabel} '${dCol.name}' is missing ${dCol.nullPct}% of values, reducing paired correlation sample size.`
      );
    }
  };

  for (const uCol of input.usageMetricColumns) {
    checkQuantitativeDriver(uCol, "Product Usage Metric");
  }
  for (const oCol of input.outcomeMetricColumns) {
    checkQuantitativeDriver(oCol, "Customer Outcome Metric");
  }

  return {
    ...input,
    mappingId: makeShortId("map"),
    warnings,
    createdAt: new Date().toISOString(),
  };
}

export interface JoinDatasetsInput {
  leftColumnNames: string[];
  leftRows: Record<string, PrimitiveCell>[];
  leftProfileColumns: ColumnProfile[];
  rightColumnNames: string[];
  rightRows: Record<string, PrimitiveCell>[];
  rightProfileColumns: ColumnProfile[];
  request: JoinPreviewRequest;
  maxOutputRows: number;
}

export interface MaterializedJoinOutput {
  validation: JoinValidationResult;
  columnNames: string[];
  rows: Record<string, PrimitiveCell>[];
}

function areKeyTypesCompatible(leftType: string, rightType: string): boolean {
  if (leftType === "empty" || rightType === "empty") return false;
  if (leftType === rightType) return true;
  // Date strings (e.g. "2026-10") and regular strings are compatible join keys
  const stringLike = new Set(["string", "date"]);
  if (stringLike.has(leftType) && stringLike.has(rightType)) return true;
  return false;
}

/**
 * Validates join keys, checks missing/duplicate keys, determines exact cardinality (1:1, 1:N, N:1, M:N),
 * detects whitespace formatting mismatches, and computes preview or full joined rows deterministically.
 */
export function evaluateAndExecuteJoin(
  params: JoinDatasetsInput,
  materializeAllRows: boolean = false
): MaterializedJoinOutput {
  const {
    leftColumnNames,
    leftRows,
    leftProfileColumns,
    rightColumnNames,
    rightRows,
    rightProfileColumns,
    request,
    maxOutputRows,
  } = params;

  if (request.leftDatasetId === request.rightDatasetId && request.leftVersionId === request.rightVersionId) {
    throw new AppError(
      "SELF_JOIN_NOT_SUPPORTED",
      "Select two distinct datasets (or distinct dataset versions) to link.",
      400
    );
  }

  if (!leftColumnNames.includes(request.leftKey)) {
    throw new AppError(
      "JOIN_KEY_NOT_FOUND",
      `Left join key '${request.leftKey}' does not exist in left dataset.`,
      400,
      { side: "left", key: request.leftKey }
    );
  }

  if (!rightColumnNames.includes(request.rightKey)) {
    throw new AppError(
      "JOIN_KEY_NOT_FOUND",
      `Right join key '${request.rightKey}' does not exist in right dataset.`,
      400,
      { side: "right", key: request.rightKey }
    );
  }

  const leftColProf = leftProfileColumns.find((c) => c.name === request.leftKey);
  const rightColProf = rightProfileColumns.find((c) => c.name === request.rightKey);
  const leftType = leftColProf?.inferredType || "string";
  const rightType = rightColProf?.inferredType || "string";

  const errors: string[] = [];
  const warnings: string[] = [];

  if (!areKeyTypesCompatible(leftType, rightType)) {
    errors.push(
      `Incompatible join key types: left key '${request.leftKey}' is '${leftType}' while right key '${request.rightKey}' is '${rightType}'.`
    );
  }

  // Index keys on left and right
  let leftNullKeys = 0;
  const leftKeyCounts = new Map<string, number>();
  const leftTrimmedSet = new Set<string>();

  for (const row of leftRows) {
    const val = row[request.leftKey];
    if (val === null || val === undefined || val === "") {
      leftNullKeys++;
      continue;
    }
    const keyStr = String(val);
    leftKeyCounts.set(keyStr, (leftKeyCounts.get(keyStr) || 0) + 1);
    leftTrimmedSet.add(keyStr.trim().toLowerCase());
  }

  let rightNullKeys = 0;
  const rightIndex = new Map<string, Record<string, PrimitiveCell>[]>();
  const rightTrimmedSet = new Set<string>();

  for (const row of rightRows) {
    const val = row[request.rightKey];
    if (val === null || val === undefined || val === "") {
      rightNullKeys++;
      continue;
    }
    const keyStr = String(val);
    const list = rightIndex.get(keyStr);
    if (list) {
      list.push(row);
    } else {
      rightIndex.set(keyStr, [row]);
    }
    rightTrimmedSet.add(keyStr.trim().toLowerCase());
  }

  const leftDistinctKeys = leftKeyCounts.size;
  const rightDistinctKeys = rightIndex.size;

  const leftHasDuplicates = Array.from(leftKeyCounts.values()).some((cnt) => cnt > 1);
  const rightHasDuplicates = Array.from(rightIndex.values()).some((list) => list.length > 1);

  let cardinality: JoinValidationResult["cardinality"] = "empty";
  if (leftDistinctKeys === 0 || rightDistinctKeys === 0) {
    cardinality = "empty";
    errors.push("One or both join key columns contain zero non-null values.");
  } else if (!leftHasDuplicates && !rightHasDuplicates) {
    cardinality = "1:1";
  } else if (!leftHasDuplicates && rightHasDuplicates) {
    cardinality = "1:N";
  } else if (leftHasDuplicates && !rightHasDuplicates) {
    cardinality = "N:1";
  } else {
    cardinality = "M:N";
    warnings.push(
      `Many-to-Many (M:N) join detected: both '${request.leftKey}' and '${request.rightKey}' contain duplicate keys, which multiplies matching rows.`
    );
  }

  let matchedDistinctKeys = 0;
  let estimatedOutputRows = 0;

  for (const [k, leftCount] of leftKeyCounts.entries()) {
    const rightMatches = rightIndex.get(k);
    if (rightMatches && rightMatches.length > 0) {
      matchedDistinctKeys++;
      estimatedOutputRows += leftCount * rightMatches.length;
    } else if (request.joinType === "left") {
      estimatedOutputRows += leftCount;
    }
  }
  if (request.joinType === "left") {
    estimatedOutputRows += leftNullKeys;
  }

  // Check how many keys WOULD match if whitespace/casing were trimmed
  let trimmedMatchCount = 0;
  for (const tk of leftTrimmedSet) {
    if (rightTrimmedSet.has(tk)) {
      trimmedMatchCount++;
    }
  }
  if (trimmedMatchCount > matchedDistinctKeys) {
    const extra = trimmedMatchCount - matchedDistinctKeys;
    warnings.push(
      `Detected ${extra} additional key(s) that match after trimming whitespace or normalizing case. Consider running 'trim_whitespace' in Step 2 for higher join coverage.`
    );
  }

  const leftMatchPct =
    leftDistinctKeys > 0 ? roundTo((matchedDistinctKeys / leftDistinctKeys) * 100, 2) : 0;
  const rightMatchPct =
    rightDistinctKeys > 0 ? roundTo((matchedDistinctKeys / rightDistinctKeys) * 100, 2) : 0;

  if (errors.length === 0 && matchedDistinctKeys === 0) {
    errors.push(
      `Zero matching keys found between '${request.leftKey}' and '${request.rightKey}' (0% overlap). Verify join columns or clean formatting mismatches.`
    );
  } else if (leftMatchPct < 30 && matchedDistinctKeys > 0) {
    warnings.push(
      `Low key overlap: only ${leftMatchPct}% of distinct left keys matched records in the right dataset.`
    );
  }

  if (leftNullKeys > 0) {
    warnings.push(
      `Left join key '${request.leftKey}' has ${leftNullKeys} null value(s) (${
        request.joinType === "inner" ? "dropped in inner join" : "retained with null right columns"
      }).`
    );
  }
  if (rightNullKeys > 0) {
    warnings.push(`Right join key '${request.rightKey}' has ${rightNullKeys} null value(s) (unmatchable).`);
  }

  if (estimatedOutputRows > maxOutputRows) {
    errors.push(
      `Join would produce ${estimatedOutputRows.toLocaleString()} rows, exceeding the workspace safety limit of ${maxOutputRows.toLocaleString()} rows.`
    );
  }

  // Determine output columns (disambiguating colliding right column names)
  const requestedRightCols =
    request.rightColumnsToInclude && request.rightColumnsToInclude.length > 0
      ? request.rightColumnsToInclude
      : rightColumnNames.filter((c) => c !== request.rightKey);

  for (const rc of requestedRightCols) {
    if (!rightColumnNames.includes(rc)) {
      throw new AppError(
        "RIGHT_COLUMN_NOT_FOUND",
        `Requested right column '${rc}' does not exist in right dataset.`,
        400,
        { column: rc }
      );
    }
  }

  const leftColSet = new Set(leftColumnNames);
  const rightColMapping: Array<{ sourceCol: string; outputCol: string }> = requestedRightCols.map(
    (rc) => {
      let outName = leftColSet.has(rc) ? `${rc}_right` : rc;
      let counter = 2;
      while (leftColSet.has(outName)) {
        outName = `${rc}_right_${counter++}`;
      }
      return { sourceCol: rc, outputCol: outName };
    }
  );

  const outputColumns = [
    ...leftColumnNames,
    ...rightColMapping.map((m) => m.outputCol),
  ];

  const compatible = errors.length === 0;
  const rowCap = materializeAllRows ? maxOutputRows : 25;
  const builtRows: Record<string, PrimitiveCell>[] = [];

  if (compatible) {
    outer: for (const lRow of leftRows) {
      const lKeyVal = lRow[request.leftKey];
      const matches =
        lKeyVal !== null && lKeyVal !== undefined && lKeyVal !== ""
          ? rightIndex.get(String(lKeyVal))
          : undefined;

      if (matches && matches.length > 0) {
        for (const rRow of matches) {
          const merged: Record<string, PrimitiveCell> = { ...lRow };
          for (const mapItem of rightColMapping) {
            merged[mapItem.outputCol] = rRow[mapItem.sourceCol] ?? null;
          }
          builtRows.push(merged);
          if (builtRows.length >= rowCap) {
            if (!materializeAllRows) break outer;
          }
        }
      } else if (request.joinType === "left") {
        const merged: Record<string, PrimitiveCell> = { ...lRow };
        for (const mapItem of rightColMapping) {
          merged[mapItem.outputCol] = null;
        }
        builtRows.push(merged);
        if (builtRows.length >= rowCap) {
          if (!materializeAllRows) break outer;
        }
      }
    }
  }

  const validation: JoinValidationResult = {
    compatible,
    joinType: request.joinType,
    leftKey: request.leftKey,
    rightKey: request.rightKey,
    cardinality,
    leftRowCount: leftRows.length,
    rightRowCount: rightRows.length,
    leftDistinctKeys,
    rightDistinctKeys,
    leftNullKeys,
    rightNullKeys,
    matchedDistinctKeys,
    leftMatchPct,
    rightMatchPct,
    estimatedOutputRows,
    warnings,
    errors,
    previewColumns: outputColumns,
    previewRows: builtRows.slice(0, 25),
  };

  return {
    validation,
    columnNames: outputColumns,
    rows: materializeAllRows ? builtRows : [],
  };
}
