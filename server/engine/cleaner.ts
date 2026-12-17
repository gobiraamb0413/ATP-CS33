import type {
  CleaningOperationSpec,
  CleaningRowDiff,
  DatasetProfileSummary,
  PrimitiveCell,
} from "../../shared/contracts";
import { AppError } from "../utils/errors";
import { canonicalRowSignature, computeQuantileSorted, profileDataset } from "./profiler";

interface TrackedRow {
  originalIndex: number;
  initial: Record<string, PrimitiveCell>;
  current: Record<string, PrimitiveCell>;
  dropped: boolean;
}

export interface CleaningExecutionResult {
  rowsBefore: number;
  rowsAfter: number;
  rowsDropped: number;
  cellsModified: number;
  cleanedRows: Record<string, PrimitiveCell>[];
  updatedProfile: DatasetProfileSummary;
  diffs: CleaningRowDiff[];
  operationSummaries: string[];
}

function roundTo(val: number, decimals: number = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function toTitleCase(input: string): string {
  return input.replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function assertColumnExists(columnNames: string[], col: string | undefined, opName: string): string {
  if (!col || !col.trim()) {
    throw new AppError("MISSING_COLUMN_PARAMETER", `Operation '${opName}' requires a target column name.`, 400);
  }
  if (!columnNames.includes(col)) {
    throw new AppError(
      "COLUMN_NOT_FOUND",
      `Column '${col}' does not exist in dataset. Available columns: ${columnNames.join(", ")}.`,
      400,
      { column: col }
    );
  }
  return col;
}

function parseFormattedNumeric(val: PrimitiveCell): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) ? val : null;
  }
  if (typeof val !== "string") {
    return null;
  }
  const cleaned = val
    .trim()
    .replace(/^[$€£]\s*/, "")
    .replace(/,/g, "")
    .replace(/%$/, "")
    .trim();
  if (!cleaned) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

export function executeCleaningPipeline(
  columnNames: string[],
  sourceRows: Record<string, PrimitiveCell>[],
  operations: CleaningOperationSpec[],
  maxDiffsToReturn: number = 25
): CleaningExecutionResult {
  if (!operations || operations.length === 0) {
    throw new AppError("EMPTY_CLEANING_OPERATIONS", "At least one cleaning operation is required.", 400);
  }

  const tracked: TrackedRow[] = sourceRows.map((row, idx) => ({
    originalIndex: idx,
    initial: { ...row },
    current: { ...row },
    dropped: false,
  }));

  const operationSummaries: string[] = [];

  for (const spec of operations) {
    const activeRows = tracked.filter((r) => !r.dropped);

    switch (spec.op) {
      case "drop_exact_duplicates": {
        const seen = new Set<string>();
        let droppedHere = 0;
        for (const item of activeRows) {
          const sig = canonicalRowSignature(item.current, columnNames);
          if (seen.has(sig)) {
            item.dropped = true;
            droppedHere++;
          } else {
            seen.add(sig);
          }
        }
        operationSummaries.push(`Removed ${droppedHere} exact duplicate row(s)`);
        break;
      }

      case "trim_whitespace": {
        const targetCols = spec.column
          ? [assertColumnExists(columnNames, spec.column, spec.op)]
          : columnNames;
        let touched = 0;
        for (const item of activeRows) {
          for (const col of targetCols) {
            const val = item.current[col];
            if (typeof val === "string") {
              const trimmed = val.trim();
              const nextVal: PrimitiveCell = trimmed === "" ? null : trimmed;
              if (nextVal !== val) {
                item.current[col] = nextVal;
                touched++;
              }
            }
          }
        }
        operationSummaries.push(
          `Trimmed whitespace in ${spec.column ? `'${spec.column}'` : "all columns"} (${touched} cell(s))`
        );
        break;
      }

      case "normalize_case": {
        const col = assertColumnExists(columnNames, spec.column, spec.op);
        const mode = spec.params?.caseMode || "title";
        let touched = 0;
        for (const item of activeRows) {
          const val = item.current[col];
          if (typeof val === "string") {
            const trimmed = val.trim();
            if (!trimmed) {
              if (val !== null) {
                item.current[col] = null;
                touched++;
              }
              continue;
            }
            const converted =
              mode === "upper"
                ? trimmed.toUpperCase()
                : mode === "lower"
                  ? trimmed.toLowerCase()
                  : toTitleCase(trimmed);
            if (converted !== val) {
              item.current[col] = converted;
              touched++;
            }
          }
        }
        operationSummaries.push(`Normalized '${col}' to ${mode} case (${touched} cell(s))`);
        break;
      }

      case "impute_numeric_median":
      case "impute_numeric_mean": {
        const col = assertColumnExists(columnNames, spec.column, spec.op);
        const nums: number[] = [];
        for (const item of activeRows) {
          const v = item.current[col];
          if (typeof v === "number" && Number.isFinite(v)) {
            nums.push(v);
          }
        }
        if (nums.length === 0) {
          throw new AppError(
            "INCOMPATIBLE_CLEANING_OP",
            `Cannot compute numeric imputation on column '${col}' because it has no valid numeric values.`,
            400,
            { column: col }
          );
        }
        const sorted = [...nums].sort((a, b) => a - b);
        const fillValue =
          spec.op === "impute_numeric_median"
            ? roundTo(computeQuantileSorted(sorted, 0.5), 4)
            : roundTo(nums.reduce((a, b) => a + b, 0) / nums.length, 4);

        let filled = 0;
        for (const item of activeRows) {
          const v = item.current[col];
          if (v === null || v === undefined || v === "") {
            item.current[col] = fillValue;
            filled++;
          }
        }
        const methodLabel = spec.op === "impute_numeric_median" ? "median" : "mean";
        operationSummaries.push(`Imputed ${filled} missing '${col}' cell(s) with ${methodLabel} (${fillValue})`);
        break;
      }

      case "impute_categorical_mode": {
        const col = assertColumnExists(columnNames, spec.column, spec.op);
        const freq = new Map<string, { raw: PrimitiveCell; count: number }>();
        for (const item of activeRows) {
          const v = item.current[col];
          if (v === null || v === undefined || v === "") continue;
          const key = String(v);
          const existing = freq.get(key);
          if (existing) {
            existing.count++;
          } else {
            freq.set(key, { raw: v, count: 1 });
          }
        }
        if (freq.size === 0) {
          throw new AppError(
            "INCOMPATIBLE_CLEANING_OP",
            `Cannot compute modal imputation on column '${col}' because all values are empty.`,
            400,
            { column: col }
          );
        }
        const modalEntry = Array.from(freq.entries()).sort(
          (a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0])
        )[0][1];

        let filled = 0;
        for (const item of activeRows) {
          const v = item.current[col];
          if (v === null || v === undefined || v === "") {
            item.current[col] = modalEntry.raw;
            filled++;
          }
        }
        operationSummaries.push(
          `Imputed ${filled} missing '${col}' cell(s) with mode ('${String(modalEntry.raw)}')`
        );
        break;
      }

      case "drop_rows_with_null": {
        const col = assertColumnExists(columnNames, spec.column, spec.op);
        let droppedHere = 0;
        for (const item of activeRows) {
          const v = item.current[col];
          if (v === null || v === undefined || v === "") {
            item.dropped = true;
            droppedHere++;
          }
        }
        operationSummaries.push(`Dropped ${droppedHere} row(s) with missing '${col}'`);
        break;
      }

      case "coerce_numeric": {
        const col = assertColumnExists(columnNames, spec.column, spec.op);
        let coerced = 0;
        for (const item of activeRows) {
          const v = item.current[col];
          if (v === null || v === undefined || typeof v === "number") continue;
          const parsed = parseFormattedNumeric(v);
          item.current[col] = parsed;
          coerced++;
        }
        operationSummaries.push(`Coerced ${coerced} non-numeric cell(s) in '${col}'`);
        break;
      }

      case "clip_iqr_outliers": {
        const col = assertColumnExists(columnNames, spec.column, spec.op);
        const nums: number[] = [];
        for (const item of activeRows) {
          const v = item.current[col];
          if (typeof v === "number" && Number.isFinite(v)) {
            nums.push(v);
          }
        }
        if (nums.length < 4) {
          operationSummaries.push(`Skipped IQR clipping on '${col}' (< 4 numeric observations)`);
          break;
        }
        const sorted = [...nums].sort((a, b) => a - b);
        const q25 = computeQuantileSorted(sorted, 0.25);
        const q75 = computeQuantileSorted(sorted, 0.75);
        const iqr = q75 - q25;
        if (iqr <= 0) {
          operationSummaries.push(`Skipped IQR clipping on '${col}' (IQR = 0)`);
          break;
        }
        const allIntegers = nums.every((n) => Number.isInteger(n));
        const rawLower = q25 - 1.5 * iqr;
        const rawUpper = q75 + 1.5 * iqr;
        const lowerFence = allIntegers ? Math.round(rawLower) : roundTo(rawLower, 4);
        const upperFence = allIntegers ? Math.round(rawUpper) : roundTo(rawUpper, 4);

        let clipped = 0;
        for (const item of activeRows) {
          const v = item.current[col];
          if (typeof v === "number" && Number.isFinite(v)) {
            if (v < lowerFence) {
              item.current[col] = lowerFence;
              clipped++;
            } else if (v > upperFence) {
              item.current[col] = upperFence;
              clipped++;
            }
          }
        }
        operationSummaries.push(
          `Clipped ${clipped} outlier(s) in '${col}' to [${lowerFence}, ${upperFence}]`
        );
        break;
      }

      default: {
        throw new AppError("UNSUPPORTED_CLEANING_OP", `Unsupported cleaning operation '${(spec as any).op}'.`, 400);
      }
    }
  }

  const surviving = tracked.filter((r) => !r.dropped);
  if (surviving.length === 0) {
    throw new AppError(
      "CLEANING_EMPTIES_DATASET",
      "The selected cleaning operations would drop 100% of rows in the dataset. Adjust your selection.",
      400
    );
  }

  let cellsModified = 0;
  let rowsDropped = 0;
  const diffs: CleaningRowDiff[] = [];

  for (const item of tracked) {
    if (item.dropped) {
      rowsDropped++;
      if (diffs.length < maxDiffsToReturn) {
        diffs.push({
          rowIndex: item.originalIndex + 1,
          action: "dropped",
          before: item.initial,
          after: null,
          changedColumns: columnNames,
        });
      }
      continue;
    }

    const changedCols: string[] = [];
    for (const col of columnNames) {
      const beforeVal = item.initial[col] ?? null;
      const afterVal = item.current[col] ?? null;
      if (beforeVal !== afterVal) {
        changedCols.push(col);
        cellsModified++;
      }
    }

    if (changedCols.length > 0 && diffs.length < maxDiffsToReturn) {
      diffs.push({
        rowIndex: item.originalIndex + 1,
        action: "modified",
        before: item.initial,
        after: item.current,
        changedColumns: changedCols,
      });
    }
  }

  const cleanedRows = surviving.map((r) => r.current);
  const updatedProfile = profileDataset(columnNames, cleanedRows);

  return {
    rowsBefore: sourceRows.length,
    rowsAfter: cleanedRows.length,
    rowsDropped,
    cellsModified,
    cleanedRows,
    updatedProfile,
    diffs,
    operationSummaries,
  };
}
