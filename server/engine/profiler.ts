import type {
  ColumnProfile,
  DatasetProfileSummary,
  InferredColumnType,
  NumericColumnStats,
  PrimitiveCell,
  QualityIssue,
  CleaningOperationSpec,
} from "../../shared/contracts";

const ISO_DATE_LIKE =
  /^\d{4}-\d{2}(?:-\d{2})?(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const SLASH_DATE_LIKE = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
const CURRENCY_OR_NUMERIC_STRING = /^[$€£]?\s*-?[\d,]+(?:\.\d+)?%?$/;

function roundTo(val: number, decimals: number = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

export function computeQuantileSorted(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

function computeNumericStats(values: number[]): NumericColumnStats {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const min = sorted[0];
  const max = sorted[n - 1];
  const q25 = computeQuantileSorted(sorted, 0.25);
  const median = computeQuantileSorted(sorted, 0.5);
  const q75 = computeQuantileSorted(sorted, 0.75);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / n;
  const variance =
    n > 1
      ? sorted.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1)
      : 0;
  const std = Math.sqrt(variance);
  const iqr = q75 - q25;

  let iqrOutlierCount = 0;
  if (iqr > 0) {
    const lowerFence = q25 - 1.5 * iqr;
    const upperFence = q75 + 1.5 * iqr;
    for (const v of sorted) {
      if (v < lowerFence || v > upperFence) {
        iqrOutlierCount++;
      }
    }
  }

  const zeroCount = sorted.filter((v) => v === 0).length;

  return {
    min: roundTo(min, 4),
    q25: roundTo(q25, 4),
    median: roundTo(median, 4),
    mean: roundTo(mean, 4),
    q75: roundTo(q75, 4),
    max: roundTo(max, 4),
    std: roundTo(std, 4),
    iqr: roundTo(iqr, 4),
    iqrOutlierCount,
    zeroCount,
  };
}

function isDateString(val: string): boolean {
  const trimmed = val.trim();
  if (ISO_DATE_LIKE.test(trimmed)) {
    if (/^\d{4}-\d{2}$/.test(trimmed)) {
      const month = Number(trimmed.slice(5, 7));
      return month >= 1 && month <= 12;
    }
    return !isNaN(Date.parse(trimmed));
  }
  if (SLASH_DATE_LIKE.test(trimmed)) {
    return !isNaN(Date.parse(trimmed));
  }
  return false;
}

function inferDominantCaseMode(values: string[]): "lower" | "upper" | "title" {
  let upper = 0;
  let lower = 0;
  let title = 0;

  for (const raw of values) {
    const t = raw.trim();
    if (!t) continue;
    if (t === t.toUpperCase() && t !== t.toLowerCase()) {
      upper++;
    } else if (t === t.toLowerCase() && t !== t.toUpperCase()) {
      lower++;
    } else {
      title++;
    }
  }

  if (upper >= title && upper >= lower) return "upper";
  if (lower > title && lower > upper) return "lower";
  return "title";
}

export function canonicalRowSignature(
  row: Record<string, PrimitiveCell>,
  columnNames: string[]
): string {
  return JSON.stringify(columnNames.map((col) => row[col] ?? null));
}

export function profileDataset(
  columnNames: string[],
  rows: Record<string, PrimitiveCell>[]
): DatasetProfileSummary {
  const rowCount = rows.length;
  const columnCount = columnNames.length;

  // 1. Exact duplicate row detection
  const seenRowSignatures = new Set<string>();
  let exactDuplicateRowCount = 0;
  for (const row of rows) {
    const sig = canonicalRowSignature(row, columnNames);
    if (seenRowSignatures.has(sig)) {
      exactDuplicateRowCount++;
    } else {
      seenRowSignatures.add(sig);
    }
  }

  const qualityIssues: QualityIssue[] = [];
  if (exactDuplicateRowCount > 0) {
    const dupPct = rowCount > 0 ? roundTo((exactDuplicateRowCount / rowCount) * 100, 2) : 0;
    qualityIssues.push({
      id: "issue_duplicate_rows",
      type: "duplicate_rows",
      severity: dupPct >= 5 ? "high" : "medium",
      column: null,
      affectedCount: exactDuplicateRowCount,
      affectedPct: dupPct,
      description: `Detected ${exactDuplicateRowCount} exact duplicate row${exactDuplicateRowCount === 1 ? "" : "s"} (${dupPct}% of table) that can double-count KPI sums.`,
      suggestedOperations: [
        {
          op: "drop_exact_duplicates",
          rationale: "Remove exact duplicate rows while preserving the first occurrence.",
        },
      ],
    });
  }

  // 2. Column-by-column deterministic profiling & quality detection
  const columns: ColumnProfile[] = [];
  let totalNullCells = 0;
  let totalDefectSignals = exactDuplicateRowCount * Math.max(1, columnCount);

  for (const colName of columnNames) {
    let nullCount = 0;
    let numCount = 0;
    let boolCount = 0;
    let dateCount = 0;
    let stringCount = 0;
    let numericLikeStringCount = 0;
    let whitespaceDefectCount = 0;

    const numericValues: number[] = [];
    const stringValuesForCase: string[] = [];
    const freqMap = new Map<string, number>();
    const sampleValues: string[] = [];
    const sampleSeen = new Set<string>();

    for (const row of rows) {
      const cell = row[colName] ?? null;
      if (cell === null || cell === undefined || cell === "") {
        nullCount++;
        continue;
      }

      const strRep = String(cell);
      freqMap.set(strRep, (freqMap.get(strRep) || 0) + 1);
      if (sampleValues.length < 5 && !sampleSeen.has(strRep)) {
        sampleSeen.add(strRep);
        sampleValues.push(strRep);
      }

      if (typeof cell === "number" && Number.isFinite(cell)) {
        numCount++;
        numericValues.push(cell);
      } else if (typeof cell === "boolean") {
        boolCount++;
      } else if (typeof cell === "string") {
        if (cell !== cell.trim()) {
          whitespaceDefectCount++;
        }
        if (isDateString(cell)) {
          dateCount++;
        } else {
          stringCount++;
          stringValuesForCase.push(cell);
          if (CURRENCY_OR_NUMERIC_STRING.test(cell.trim())) {
            numericLikeStringCount++;
          }
        }
      }
    }

    totalNullCells += nullCount;
    const nonNullCount = rowCount - nullCount;
    const nullPct = rowCount > 0 ? roundTo((nullCount / rowCount) * 100, 2) : 0;
    const uniqueCount = freqMap.size;
    const duplicateCount = Math.max(0, nonNullCount - uniqueCount);

    // Infer column type deterministically
    let inferredType: InferredColumnType = "empty";
    if (nonNullCount === 0) {
      inferredType = "empty";
    } else if (numCount === nonNullCount) {
      inferredType = "number";
    } else if (boolCount === nonNullCount) {
      inferredType = "boolean";
    } else if (dateCount === nonNullCount) {
      inferredType = "date";
    } else if (numCount > 0 && (stringCount > 0 || dateCount > 0 || boolCount > 0)) {
      inferredType = "mixed";
    } else if (stringCount > 0 && numericLikeStringCount >= Math.ceil(nonNullCount * 0.6)) {
      inferredType = "mixed";
    } else {
      inferredType = "string";
    }

    const numericStats =
      numericValues.length > 0 && (inferredType === "number" || inferredType === "mixed")
        ? computeNumericStats(numericValues)
        : undefined;

    const topCategories =
      inferredType !== "number" && inferredType !== "empty"
        ? Array.from(freqMap.entries())
            .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
            .slice(0, 6)
            .map(([value, count]) => ({
              value,
              count,
              pct: nonNullCount > 0 ? roundTo((count / nonNullCount) * 100, 2) : 0,
            }))
        : undefined;

    columns.push({
      name: colName,
      inferredType,
      totalCount: rowCount,
      nonNullCount,
      nullCount,
      nullPct,
      uniqueCount,
      duplicateCount,
      sampleValues,
      numericStats,
      topCategories,
    });

    // --- Quality Issue 2a: Missing values ---
    if (nullCount > 0) {
      totalDefectSignals += nullCount;
      const suggestedOperations: CleaningOperationSpec[] = [];
      if (inferredType === "number") {
        suggestedOperations.push({
          op: "impute_numeric_median",
          column: colName,
          rationale: `Impute missing '${colName}' values using deterministic column median (${numericStats?.median ?? 0}).`,
        });
        suggestedOperations.push({
          op: "impute_numeric_mean",
          column: colName,
          rationale: `Impute missing '${colName}' values using column mean (${numericStats?.mean ?? 0}).`,
        });
      } else if (nonNullCount > 0) {
        suggestedOperations.push({
          op: "impute_categorical_mode",
          column: colName,
          rationale: `Fill missing '${colName}' cells with the modal value ('${topCategories?.[0]?.value ?? ""}').`,
        });
      }
      suggestedOperations.push({
        op: "drop_rows_with_null",
        column: colName,
        rationale: `Drop the ${nullCount} row(s) where '${colName}' is missing.`,
      });

      qualityIssues.push({
        id: `issue_missing_${colName}`,
        type: "missing_values",
        severity: nullPct >= 20 ? "high" : nullPct >= 5 ? "medium" : "low",
        column: colName,
        affectedCount: nullCount,
        affectedPct: nullPct,
        description: `Column '${colName}' has ${nullCount} missing value${nullCount === 1 ? "" : "s"} (${nullPct}%).`,
        suggestedOperations,
      });
    }

    // --- Quality Issue 2b: Mixed numeric/string types ---
    if (inferredType === "mixed") {
      const nonNumCount = nonNullCount - numCount;
      totalDefectSignals += nonNumCount;
      qualityIssues.push({
        id: `issue_mixed_${colName}`,
        type: "mixed_types",
        severity: "high",
        column: colName,
        affectedCount: nonNumCount,
        affectedPct: rowCount > 0 ? roundTo((nonNumCount / rowCount) * 100, 2) : 0,
        description: `Column '${colName}' mixes numeric values (${numCount}) with text/formatted strings (${nonNumCount}).`,
        suggestedOperations: [
          {
            op: "coerce_numeric",
            column: colName,
            rationale: `Parse formatted numeric strings in '${colName}' into numbers and set unparseable tokens to null.`,
          },
        ],
      });
    }

    // --- Quality Issue 2c: Leading/trailing whitespace & inconsistent casing ---
    if (inferredType === "string" || inferredType === "date") {
      // Check casing collisions on trimmed strings (skip high-cardinality IDs where every value is unique)
      const normalizedGroups = new Map<string, Set<string>>();
      for (const raw of stringValuesForCase) {
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const lower = trimmed.toLowerCase();
        if (!normalizedGroups.has(lower)) {
          normalizedGroups.set(lower, new Set());
        }
        normalizedGroups.get(lower)!.add(trimmed);
      }

      const collidingKeys = new Set<string>();
      for (const [lowerKey, variants] of normalizedGroups.entries()) {
        if (variants.size > 1) {
          collidingKeys.add(lowerKey);
        }
      }

      let caseCollisionRowCount = 0;
      if (collidingKeys.size > 0) {
        const dominantMode = inferDominantCaseMode(stringValuesForCase);
        for (const raw of stringValuesForCase) {
          const trimmed = raw.trim();
          if (!collidingKeys.has(trimmed.toLowerCase())) continue;
          const expected =
            dominantMode === "upper"
              ? trimmed.toUpperCase()
              : dominantMode === "lower"
                ? trimmed.toLowerCase()
                : trimmed.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
          if (trimmed !== expected) {
            caseCollisionRowCount++;
          }
        }
      }

      const hygieneAffected = Math.max(whitespaceDefectCount, caseCollisionRowCount);
      if (whitespaceDefectCount > 0 || collidingKeys.size > 0) {
        totalDefectSignals += Math.max(1, hygieneAffected);
        const dominantMode = inferDominantCaseMode(stringValuesForCase);
        const ops: CleaningOperationSpec[] = [];
        if (whitespaceDefectCount > 0) {
          ops.push({
            op: "trim_whitespace",
            column: colName,
            rationale: `Trim leading and trailing whitespace in '${colName}' (${whitespaceDefectCount} cell(s)).`,
          });
        }
        if (collidingKeys.size > 0) {
          ops.push({
            op: "normalize_case",
            column: colName,
            params: { caseMode: dominantMode },
            rationale: `Standardize '${colName}' casing to ${dominantMode} case to merge ${collidingKeys.size} split category label(s).`,
          });
        }

        const parts: string[] = [];
        if (whitespaceDefectCount > 0) {
          parts.push(`${whitespaceDefectCount} value(s) with extra leading/trailing whitespace`);
        }
        if (collidingKeys.size > 0) {
          parts.push(`${collidingKeys.size} category label(s) split by inconsistent letter casing`);
        }

        qualityIssues.push({
          id: `issue_hygiene_${colName}`,
          type: "whitespace_or_casing",
          severity: "medium",
          column: colName,
          affectedCount: Math.max(1, hygieneAffected),
          affectedPct: rowCount > 0 ? roundTo((Math.max(1, hygieneAffected) / rowCount) * 100, 2) : 0,
          description: `Column '${colName}' contains ${parts.join(" and ")}.`,
          suggestedOperations: ops,
        });
      }
    }

    // --- Quality Issue 2d: Numeric IQR Outliers (skip binary 0/1 flags) ---
    if (
      inferredType === "number" &&
      numericStats &&
      uniqueCount > 2 &&
      numericStats.iqr > 0 &&
      numericStats.iqrOutlierCount > 0
    ) {
      const outlierPct = rowCount > 0 ? roundTo((numericStats.iqrOutlierCount / rowCount) * 100, 2) : 0;
      // Flag extreme outliers (either > 3*IQR from quartiles or small burst of extreme values)
      const lowerExtreme = numericStats.q25 - 3 * numericStats.iqr;
      const upperExtreme = numericStats.q75 + 3 * numericStats.iqr;
      const hasExtremeOutlier =
        numericStats.min < lowerExtreme || numericStats.max > upperExtreme;

      if (hasExtremeOutlier || outlierPct <= 15) {
        totalDefectSignals += numericStats.iqrOutlierCount;
        const lowerFence = roundTo(numericStats.q25 - 1.5 * numericStats.iqr, 2);
        const upperFence = roundTo(numericStats.q75 + 1.5 * numericStats.iqr, 2);

        qualityIssues.push({
          id: `issue_outliers_${colName}`,
          type: "numeric_outliers",
          severity: hasExtremeOutlier ? "medium" : "low",
          column: colName,
          affectedCount: numericStats.iqrOutlierCount,
          affectedPct: outlierPct,
          description: `Column '${colName}' has ${numericStats.iqrOutlierCount} statistical IQR outlier(s) outside [${lowerFence}, ${upperFence}] (range: ${numericStats.min} to ${numericStats.max}).`,
          suggestedOperations: [
            {
              op: "clip_iqr_outliers",
              column: colName,
              rationale: `Cap '${colName}' values to the deterministic 1.5×IQR fence [${lowerFence}, ${upperFence}].`,
            },
          ],
        });
      }
    }

    // --- Quality Issue 2e: Constant / zero-variance column ---
    if (rowCount >= 5 && nullCount === 0 && uniqueCount === 1) {
      qualityIssues.push({
        id: `issue_constant_${colName}`,
        type: "constant_column",
        severity: "low",
        column: colName,
        affectedCount: rowCount,
        affectedPct: 100,
        description: `Column '${colName}' holds a single constant value ('${sampleValues[0] ?? ""}') across all ${rowCount} rows.`,
        suggestedOperations: [],
      });
    }
  }

  const totalCells = Math.max(1, rowCount * columnCount);
  const overallCompletenessPct = roundTo(((totalCells - totalNullCells) / totalCells) * 100, 2);
  const rawQuality = Math.max(0, 100 - (totalDefectSignals / totalCells) * 100 * 2.2);
  const qualityScore = qualityIssues.length === 0 ? 100 : roundTo(Math.min(99.9, rawQuality), 1);

  const severityOrder = { high: 0, medium: 1, low: 2 };
  qualityIssues.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return {
    rowCount,
    columnCount,
    exactDuplicateRowCount,
    totalNullCells,
    overallCompletenessPct,
    qualityScore,
    columns,
    qualityIssues,
  };
}
