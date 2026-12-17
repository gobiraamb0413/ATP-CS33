import crypto from "crypto";
import type {
  AnalysisFilter,
  AnalysisResult,
  DatasetRecord,
  DatasetVersionMetadata,
  DriverAttributionItem,
  EvidenceRecord,
  KpiSummaryMetrics,
  PeriodComparisonMetrics,
  PrimitiveCell,
  SegmentBreakdownItem,
  SemanticFieldMapping,
} from "../../shared/contracts";
import { AppError } from "../utils/errors";
import { computeQuantileSorted } from "./profiler";
import { buildEvidenceRecord, buildLineageEvidenceRecords } from "./evidenceBuilder";

function roundTo(val: number, decimals: number = 4): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

function toFiniteNumber(cell: PrimitiveCell): number | null {
  if (typeof cell === "number" && Number.isFinite(cell)) return cell;
  if (typeof cell === "boolean") return cell ? 1 : 0;
  return null;
}

export function formatFilterPredicate(f: AnalysisFilter): string {
  const formattedVal = typeof f.value === "string" ? `'${f.value}'` : String(f.value);
  return `${f.column} ${f.op} ${formattedVal}`;
}

export function applyAnalysisFilters(
  columnNames: string[],
  rows: Record<string, PrimitiveCell>[],
  filters: AnalysisFilter[]
): Record<string, PrimitiveCell>[] {
  if (!filters || filters.length === 0) return rows;

  for (const f of filters) {
    if (!columnNames.includes(f.column)) {
      throw new AppError(
        "FILTER_COLUMN_NOT_FOUND",
        `Filter column '${f.column}' does not exist in dataset.`,
        400,
        { column: f.column }
      );
    }
  }

  return rows.filter((row) => {
    for (const f of filters) {
      const cell = row[f.column];
      if (cell === null || cell === undefined) {
        return false;
      }

      switch (f.op) {
        case "eq": {
          if (typeof cell === "number" && typeof f.value === "number") {
            if (cell !== f.value) return false;
          } else if (String(cell) !== String(f.value)) {
            return false;
          }
          break;
        }
        case "neq": {
          if (typeof cell === "number" && typeof f.value === "number") {
            if (cell === f.value) return false;
          } else if (String(cell) === String(f.value)) {
            return false;
          }
          break;
        }
        case "gt":
        case "gte":
        case "lt":
        case "lte": {
          const leftNum = toFiniteNumber(cell);
          const rightNum = typeof f.value === "number" ? f.value : Number(f.value);
          if (leftNum !== null && Number.isFinite(rightNum)) {
            if (f.op === "gt" && !(leftNum > rightNum)) return false;
            if (f.op === "gte" && !(leftNum >= rightNum)) return false;
            if (f.op === "lt" && !(leftNum < rightNum)) return false;
            if (f.op === "lte" && !(leftNum <= rightNum)) return false;
          } else {
            const lStr = String(cell);
            const rStr = String(f.value);
            if (f.op === "gt" && !(lStr > rStr)) return false;
            if (f.op === "gte" && !(lStr >= rStr)) return false;
            if (f.op === "lt" && !(lStr < rStr)) return false;
            if (f.op === "lte" && !(lStr <= rStr)) return false;
          }
          break;
        }
      }
    }
    return true;
  });
}

function aggregateValues(
  values: number[],
  aggregation: SemanticFieldMapping["kpiAggregation"]
): number {
  if (values.length === 0) return 0;
  if (aggregation === "sum") {
    return roundTo(values.reduce((a, b) => a + b, 0), 4);
  }
  if (aggregation === "median") {
    const sorted = [...values].sort((a, b) => a - b);
    return roundTo(computeQuantileSorted(sorted, 0.5), 4);
  }
  // "mean" and "rate" both compute exact arithmetic mean across valid numeric/binary observations
  return roundTo(values.reduce((a, b) => a + b, 0) / values.length, 4);
}

function computePearsonCorrelation(xs: number[], ys: number[]): number | null {
  const n = xs.length;
  if (n < 5 || ys.length !== n) return null;

  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let cov = 0;
  let varX = 0;
  let varY = 0;

  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    cov += dx * dy;
    varX += dx * dx;
    varY += dy * dy;
  }

  if (varX <= 1e-12 || varY <= 1e-12) return null;
  return Math.max(-1, Math.min(1, cov / Math.sqrt(varX * varY)));
}

function computeAverageTieRanks(values: number[]): number[] {
  const indexed = values.map((val, idx) => ({ val, idx })).sort((a, b) => a.val - b.val);
  const ranks = new Array<number>(values.length);

  let i = 0;
  while (i < indexed.length) {
    let j = i;
    while (j + 1 < indexed.length && indexed[j + 1].val === indexed[i].val) {
      j++;
    }
    // 1-based average rank for ties
    const avgRank = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) {
      ranks[indexed[k].idx] = avgRank;
    }
    i = j + 1;
  }

  return ranks;
}

function computeSpearmanCorrelation(xs: number[], ys: number[]): number | null {
  if (xs.length < 5 || xs.length !== ys.length) return null;
  const rankX = computeAverageTieRanks(xs);
  const rankY = computeAverageTieRanks(ys);
  return computePearsonCorrelation(rankX, rankY);
}

function normalizePeriodToken(cell: PrimitiveCell): { key: string; sortValue: number | string } | null {
  if (cell === null || cell === undefined) return null;
  const raw = String(cell).trim();
  if (!raw) return null;

  // YYYY-MM or YYYY-Qn
  if (/^\d{4}-\d{2}$/.test(raw) || /^\d{4}-Q[1-4]$/i.test(raw)) {
    return { key: raw.toUpperCase(), sortValue: raw.toUpperCase() };
  }
  const parsedMs = Date.parse(raw);
  if (!isNaN(parsedMs)) {
    // Normalize full ISO dates to YYYY-MM-DD for stable bucket grouping
    const isoDay = new Date(parsedMs).toISOString().slice(0, 10);
    return { key: isoDay, sortValue: parsedMs };
  }
  if (typeof cell === "number" && Number.isFinite(cell)) {
    return { key: String(cell), sortValue: cell };
  }
  return { key: raw, sortValue: raw };
}

interface PeriodSplitAssignment {
  available: boolean;
  reasonIfUnavailable?: string;
  baselineLabel?: string;
  comparisonLabel?: string;
  baselineRows: Record<string, PrimitiveCell>[];
  comparisonRows: Record<string, PrimitiveCell>[];
  methodNote?: string;
}

function splitRowsIntoPeriods(
  rows: Record<string, PrimitiveCell>[],
  timestampColumn: string | undefined
): PeriodSplitAssignment {
  if (!timestampColumn) {
    return {
      available: false,
      reasonIfUnavailable: "No timestamp or period column is mapped.",
      baselineRows: [],
      comparisonRows: [],
    };
  }

  const bucketMap = new Map<
    string,
    { sortValue: number | string; rows: Record<string, PrimitiveCell>[] }
  >();

  for (const row of rows) {
    const tok = normalizePeriodToken(row[timestampColumn]);
    if (!tok) continue;
    const existing = bucketMap.get(tok.key);
    if (existing) {
      existing.rows.push(row);
    } else {
      bucketMap.set(tok.key, { sortValue: tok.sortValue, rows: [row] });
    }
  }

  if (bucketMap.size < 2) {
    return {
      available: false,
      reasonIfUnavailable: `Timestamp column '${timestampColumn}' contains fewer than 2 distinct time periods (${bucketMap.size} found).`,
      baselineRows: [],
      comparisonRows: [],
    };
  }

  const sortedBuckets = Array.from(bucketMap.entries()).sort((a, b) => {
    const sa = a[1].sortValue;
    const sb = b[1].sortValue;
    if (typeof sa === "number" && typeof sb === "number") return sa - sb;
    return String(sa).localeCompare(String(sb));
  });

  // If discrete periods (2..12 buckets where the last two buckets each have >= 2 rows), compare penultimate vs latest period
  if (sortedBuckets.length <= 12) {
    const prev = sortedBuckets[sortedBuckets.length - 2];
    const curr = sortedBuckets[sortedBuckets.length - 1];
    if (prev[1].rows.length >= 2 && curr[1].rows.length >= 2) {
      return {
        available: true,
        baselineLabel: prev[0],
        comparisonLabel: curr[0],
        baselineRows: prev[1].rows,
        comparisonRows: curr[1].rows,
        methodNote: `Compared discrete period '${prev[0]}' (baseline, n=${prev[1].rows.length}) against '${curr[0]}' (comparison, n=${curr[1].rows.length}).`,
      };
    }
  }

  // Otherwise split ordered records chronologically into earlier half vs later half
  const allTemporalRows = sortedBuckets.flatMap(([key, b]) =>
    b.rows.map((r) => ({ key, row: r }))
  );
  const mid = Math.floor(allTemporalRows.length / 2);
  if (mid === 0 || allTemporalRows.length - mid === 0) {
    return {
      available: false,
      reasonIfUnavailable: "Insufficient temporal records to split into baseline and comparison windows.",
      baselineRows: [],
      comparisonRows: [],
    };
  }

  const firstHalf = allTemporalRows.slice(0, mid);
  const secondHalf = allTemporalRows.slice(mid);
  const baseLabel = `${firstHalf[0].key}..${firstHalf[firstHalf.length - 1].key}`;
  const compLabel = `${secondHalf[0].key}..${secondHalf[secondHalf.length - 1].key}`;

  return {
    available: true,
    baselineLabel: baseLabel,
    comparisonLabel: compLabel,
    baselineRows: firstHalf.map((x) => x.row),
    comparisonRows: secondHalf.map((x) => x.row),
    methodNote: `Split chronological records at midpoint into baseline window (${baseLabel}, n=${firstHalf.length}) and comparison window (${compLabel}, n=${secondHalf.length}).`,
  };
}

export interface RunDeterministicAnalysisParams {
  dataset: DatasetRecord;
  versionMeta: DatasetVersionMetadata;
  rows: Record<string, PrimitiveCell>[];
  mapping: SemanticFieldMapping;
  filters: AnalysisFilter[];
}

export function runDeterministicKpiAnalysis(
  params: RunDeterministicAnalysisParams
): AnalysisResult {
  const { dataset, versionMeta, rows, mapping, filters } = params;
  const computedAt = new Date().toISOString();

  const filteredRows = applyAnalysisFilters(versionMeta.columnNames, rows, filters);
  if (filteredRows.length === 0) {
    throw new AppError(
      "EMPTY_FILTERED_DATASET",
      "Applied filters matched 0 rows. Relax or remove filter conditions before running KPI analysis.",
      400,
      { filters }
    );
  }

  const filterLabels = filters.map(formatFilterPredicate);
  const assumptions: string[] = [...mapping.warnings];

  if (versionMeta.profile.exactDuplicateRowCount > 0) {
    assumptions.push(
      `Dataset version v${versionMeta.versionNumber} still contains ${versionMeta.profile.exactDuplicateRowCount} exact duplicate row(s), which can inflate sum/count metrics if uncleaned.`
    );
  }
  if (dataset.joinLineage && dataset.joinLineage.leftMatchPct < 100) {
    assumptions.push(
      `Linked dataset join match coverage is ${dataset.joinLineage.leftMatchPct}% (${(
        100 - dataset.joinLineage.leftMatchPct
      ).toFixed(2)}% of left keys had no matching right record).`
    );
  }

  // 1. Global KPI Summary
  const kpiCol = mapping.primaryKpiColumn;
  const validKpiPairs: Array<{ val: number; row: Record<string, PrimitiveCell> }> = [];
  let kpiNullCount = 0;

  for (const row of filteredRows) {
    const num = toFiniteNumber(row[kpiCol]);
    if (num === null) {
      kpiNullCount++;
    } else {
      validKpiPairs.push({ val: num, row });
    }
  }

  if (validKpiPairs.length === 0) {
    throw new AppError(
      "INSUFFICIENT_KPI_DATA",
      `Primary KPI column '${kpiCol}' has 0 valid numeric observations after applying filters.`,
      400,
      { column: kpiCol }
    );
  }

  const kpiValues = validKpiPairs.map((p) => p.val);
  const sortedKpi = [...kpiValues].sort((a, b) => a - b);
  const n = sortedKpi.length;
  const sum = roundTo(sortedKpi.reduce((a, b) => a + b, 0), 4);
  const mean = roundTo(sum / n, 4);
  const median = roundTo(computeQuantileSorted(sortedKpi, 0.5), 4);
  const min = roundTo(sortedKpi[0], 4);
  const max = roundTo(sortedKpi[n - 1], 4);
  const variance =
    n > 1 ? sortedKpi.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / (n - 1) : 0;
  const std = roundTo(Math.sqrt(variance), 4);
  const primaryValue = aggregateValues(kpiValues, mapping.kpiAggregation);

  const kpiSummary: KpiSummaryMetrics = {
    kpiColumn: kpiCol,
    aggregation: mapping.kpiAggregation,
    primaryValue,
    sum,
    mean,
    median,
    min,
    max,
    std,
    validCount: n,
    nullCount: kpiNullCount,
  };

  const evidenceRecords: EvidenceRecord[] = buildLineageEvidenceRecords(
    dataset,
    versionMeta,
    filteredRows,
    computedAt
  );

  // Sort rows by KPI value to attach representative extreme rows to EVD-KPI-001
  const extremeRows = [...validKpiPairs]
    .sort((a, b) => a.val - b.val)
    .filter((_, idx, arr) => idx < 2 || idx >= arr.length - 2)
    .map((p) => p.row);

  evidenceRecords.push(
    buildEvidenceRecord({
      evidenceId: "EVD-KPI-001",
      category: "kpi_summary",
      title: `Overall ${kpiCol} (${mapping.kpiAggregation.toUpperCase()})`,
      measuredFact: `Across ${n} valid records (${kpiNullCount} missing), ${mapping.kpiAggregation}(${kpiCol}) = ${primaryValue} (sum=${sum}, mean=${mean}, median=${median}, range=[${min}, ${max}], std=${std}).`,
      metricName: `${mapping.kpiAggregation}_${kpiCol}`,
      metricValue: primaryValue,
      formulaOrMethod: `Deterministic ${mapping.kpiAggregation} aggregation over '${kpiCol}'`,
      sourceDatasetId: dataset.datasetId,
      sourceVersionId: versionMeta.versionId,
      columnsUsed: [kpiCol],
      filtersApplied: filterLabels,
      sampleSize: n,
      supportingRows: extremeRows,
      createdAt: computedAt,
    })
  );

  // 2. Period-over-Period Comparison
  const periodSplit = splitRowsIntoPeriods(filteredRows, mapping.timestampColumn);
  let periodComparison: PeriodComparisonMetrics;

  if (!periodSplit.available) {
    periodComparison = {
      available: false,
      reasonIfUnavailable: periodSplit.reasonIfUnavailable,
      timestampColumn: mapping.timestampColumn,
    };
  } else {
    if (periodSplit.methodNote) {
      assumptions.push(periodSplit.methodNote);
    }
    const baseNums = periodSplit.baselineRows
      .map((r) => toFiniteNumber(r[kpiCol]))
      .filter((v): v is number => v !== null);
    const compNums = periodSplit.comparisonRows
      .map((r) => toFiniteNumber(r[kpiCol]))
      .filter((v): v is number => v !== null);

    if (baseNums.length === 0 || compNums.length === 0) {
      periodComparison = {
        available: false,
        reasonIfUnavailable:
          "Baseline or comparison time period contains 0 valid numeric KPI values.",
        timestampColumn: mapping.timestampColumn,
      };
    } else {
      const baselineValue = aggregateValues(baseNums, mapping.kpiAggregation);
      const comparisonValue = aggregateValues(compNums, mapping.kpiAggregation);
      const absoluteDelta = roundTo(comparisonValue - baselineValue, 4);
      const percentDelta =
        Math.abs(baselineValue) > 1e-12
          ? roundTo((absoluteDelta / Math.abs(baselineValue)) * 100, 2)
          : null;

      periodComparison = {
        available: true,
        timestampColumn: mapping.timestampColumn,
        baselineLabel: periodSplit.baselineLabel,
        comparisonLabel: periodSplit.comparisonLabel,
        baselineValue,
        comparisonValue,
        baselineRowCount: baseNums.length,
        comparisonRowCount: compNums.length,
        absoluteDelta,
        percentDelta,
      };

      const pctText =
        percentDelta !== null ? `${percentDelta >= 0 ? "+" : ""}${percentDelta}%` : "n/a (zero baseline)";
      const signDelta = absoluteDelta >= 0 ? `+${absoluteDelta}` : String(absoluteDelta);

      evidenceRecords.push(
        buildEvidenceRecord({
          evidenceId: "EVD-PER-001",
          category: "period_variance",
          title: `Period Shift: ${periodSplit.baselineLabel} vs ${periodSplit.comparisonLabel}`,
          measuredFact: `${mapping.kpiAggregation}(${kpiCol}) shifted from ${baselineValue} in ${periodSplit.baselineLabel} (n=${baseNums.length}) to ${comparisonValue} in ${periodSplit.comparisonLabel} (n=${compNums.length}), a change of ${signDelta} (${pctText}).`,
          metricName: `${kpiCol}_period_delta`,
          metricValue: absoluteDelta,
          formulaOrMethod: `Comparison(${periodSplit.comparisonLabel}) - Baseline(${periodSplit.baselineLabel}) using ${mapping.kpiAggregation}`,
          sourceDatasetId: dataset.datasetId,
          sourceVersionId: versionMeta.versionId,
          columnsUsed: [mapping.timestampColumn!, kpiCol],
          filtersApplied: filterLabels,
          sampleSize: baseNums.length + compNums.length,
          supportingRows: [
            ...periodSplit.baselineRows.slice(0, 2),
            ...periodSplit.comparisonRows.slice(0, 2),
          ],
          createdAt: computedAt,
        })
      );
    }
  }

  // 3. Segment Breakdown & Contribution to Change
  const segmentBreakdowns: SegmentBreakdownItem[] = [];
  let segEvdCounter = 1;

  const baseRowSet = periodComparison.available ? new Set(periodSplit.baselineRows) : null;
  const compRowSet = periodComparison.available ? new Set(periodSplit.comparisonRows) : null;

  for (const segCol of mapping.segmentColumns) {
    const groups = new Map<string, Record<string, PrimitiveCell>[]>();
    for (const row of filteredRows) {
      const rawSeg = row[segCol];
      const segKey =
        rawSeg === null || rawSeg === undefined || String(rawSeg).trim() === ""
          ? "(Missing)"
          : String(rawSeg);
      const list = groups.get(segKey);
      if (list) list.push(row);
      else groups.set(segKey, [row]);
    }

    const colItems: SegmentBreakdownItem[] = [];
    const totalAbsSumForShare = Array.from(groups.values()).reduce((acc, gRows) => {
      const vals = gRows
        .map((r) => toFiniteNumber(r[kpiCol]))
        .filter((v): v is number => v !== null);
      return acc + Math.abs(aggregateValues(vals, mapping.kpiAggregation));
    }, 0);

    for (const [segVal, gRows] of groups.entries()) {
      const vals = gRows
        .map((r) => toFiniteNumber(r[kpiCol]))
        .filter((v): v is number => v !== null);
      if (vals.length === 0) continue;

      const segKpi = aggregateValues(vals, mapping.kpiAggregation);
      const shareOfTotalPct =
        mapping.kpiAggregation === "sum" && totalAbsSumForShare > 1e-12
          ? roundTo((Math.abs(segKpi) / totalAbsSumForShare) * 100, 2)
          : roundTo((vals.length / n) * 100, 2);

      let baselineValue: number | undefined;
      let comparisonValue: number | undefined;
      let periodDelta: number | undefined;
      let contributionToChangePct: number | null | undefined;

      if (periodComparison.available && baseRowSet && compRowSet) {
        const bVals = gRows
          .filter((r) => baseRowSet.has(r))
          .map((r) => toFiniteNumber(r[kpiCol]))
          .filter((v): v is number => v !== null);
        const cVals = gRows
          .filter((r) => compRowSet.has(r))
          .map((r) => toFiniteNumber(r[kpiCol]))
          .filter((v): v is number => v !== null);

        baselineValue = bVals.length > 0 ? aggregateValues(bVals, mapping.kpiAggregation) : 0;
        comparisonValue = cVals.length > 0 ? aggregateValues(cVals, mapping.kpiAggregation) : 0;
        periodDelta = roundTo(comparisonValue - baselineValue, 4);

        if (
          mapping.kpiAggregation === "sum" &&
          periodComparison.absoluteDelta !== undefined &&
          Math.abs(periodComparison.absoluteDelta) > 1e-12
        ) {
          contributionToChangePct = roundTo(
            (periodDelta / periodComparison.absoluteDelta) * 100,
            2
          );
        } else {
          contributionToChangePct = null;
        }
      }

      colItems.push({
        segmentColumn: segCol,
        segmentValue: segVal,
        rowCount: vals.length,
        kpiValue: segKpi,
        shareOfTotalPct,
        baselineValue,
        comparisonValue,
        periodDelta,
        contributionToChangePct,
      });
    }

    // Sort segments by largest absolute period shift (if available) or largest absolute KPI magnitude
    colItems.sort((a, b) => {
      if (a.periodDelta !== undefined && b.periodDelta !== undefined) {
        return Math.abs(b.periodDelta) - Math.abs(a.periodDelta);
      }
      return Math.abs(b.kpiValue) - Math.abs(a.kpiValue);
    });

    segmentBreakdowns.push(...colItems);

    // Emit EvidenceRecords for top 2 segments per mapped dimension
    for (const topSeg of colItems.slice(0, 2)) {
      const segRows = (groups.get(topSeg.segmentValue) || []).slice(0, 3);
      const evdId = `EVD-SEG-${String(segEvdCounter++).padStart(3, "0")}`;
      const periodDetail =
        topSeg.periodDelta !== undefined
          ? `; period shift = ${topSeg.periodDelta >= 0 ? "+" : ""}${topSeg.periodDelta}${
              topSeg.contributionToChangePct !== null && topSeg.contributionToChangePct !== undefined
                ? ` (${topSeg.contributionToChangePct}% of total KPI delta)`
                : ""
            }`
          : "";

      evidenceRecords.push(
        buildEvidenceRecord({
          evidenceId: evdId,
          category: "segment_driver",
          title: `Segment Impact: ${segCol} = ${topSeg.segmentValue}`,
          measuredFact: `Segment '${segCol} = ${topSeg.segmentValue}' (n=${topSeg.rowCount}) recorded ${mapping.kpiAggregation}(${kpiCol}) = ${topSeg.kpiValue} (${topSeg.shareOfTotalPct}% magnitude/row share${periodDetail}).`,
          metricName: `${segCol}_${topSeg.segmentValue}_kpi`,
          metricValue: topSeg.periodDelta !== undefined ? topSeg.periodDelta : topSeg.kpiValue,
          formulaOrMethod: `Grouped ${mapping.kpiAggregation}(${kpiCol}) by '${segCol}'`,
          sourceDatasetId: dataset.datasetId,
          sourceVersionId: versionMeta.versionId,
          columnsUsed: mapping.timestampColumn
            ? [segCol, mapping.timestampColumn, kpiCol]
            : [segCol, kpiCol],
          filtersApplied: filterLabels,
          sampleSize: topSeg.rowCount,
          supportingRows: segRows,
          createdAt: computedAt,
        })
      );
    }
  }

  // 4. Deterministic Usage & Customer Outcome Driver Attribution
  const driverCandidates: Array<{ col: string; role: DriverAttributionItem["role"] }> = [];
  const seenDrivers = new Set<string>([kpiCol]);
  if (mapping.entityKeyColumn) seenDrivers.add(mapping.entityKeyColumn);

  for (const u of mapping.usageMetricColumns) {
    if (!seenDrivers.has(u)) {
      seenDrivers.add(u);
      driverCandidates.push({ col: u, role: "usage" });
    }
  }
  for (const o of mapping.outcomeMetricColumns) {
    if (!seenDrivers.has(o)) {
      seenDrivers.add(o);
      driverCandidates.push({ col: o, role: "outcome" });
    }
  }

  // If no explicit usage/outcome drivers were selected, inspect other numeric covariates automatically
  if (driverCandidates.length === 0) {
    for (const cProf of versionMeta.profile.columns) {
      if (cProf.inferredType === "number" && !seenDrivers.has(cProf.name)) {
        seenDrivers.add(cProf.name);
        driverCandidates.push({ col: cProf.name, role: "covariate" });
      }
    }
  }

  const driverAttributions: DriverAttributionItem[] = [];
  const driverSupportingMap = new Map<string, Record<string, PrimitiveCell>[]>();

  for (const cand of driverCandidates) {
    const paired: Array<{ x: number; y: number; row: Record<string, PrimitiveCell> }> = [];
    for (const row of filteredRows) {
      const x = toFiniteNumber(row[cand.col]);
      const y = toFiniteNumber(row[kpiCol]);
      if (x !== null && y !== null) {
        paired.push({ x, y, row });
      }
    }

    if (paired.length < 5) {
      driverAttributions.push({
        driverColumn: cand.col,
        targetColumn: kpiCol,
        role: cand.role,
        status: "insufficient_data",
        reason: `Requires at least 5 paired numeric observations; found ${paired.length}.`,
        sampleSize: paired.length,
      });
      assumptions.push(
        `Driver '${cand.col}' skipped correlation scoring due to insufficient paired sample size (n=${paired.length} < 5).`
      );
      continue;
    }

    const xs = paired.map((p) => p.x);
    const ys = paired.map((p) => p.y);
    const pearsonR = computePearsonCorrelation(xs, ys);
    const spearmanRho = computeSpearmanCorrelation(xs, ys);

    if (pearsonR === null || spearmanRho === null) {
      driverAttributions.push({
        driverColumn: cand.col,
        targetColumn: kpiCol,
        role: cand.role,
        status: "insufficient_data",
        reason: `Zero variance detected in '${cand.col}' or '${kpiCol}' across paired rows.`,
        sampleSize: paired.length,
      });
      assumptions.push(`Driver '${cand.col}' exhibited zero variance across paired observations.`);
      continue;
    }

    const sortedXs = [...xs].sort((a, b) => a - b);
    const medianThreshold = roundTo(computeQuantileSorted(sortedXs, 0.5), 4);
    let lowGroup = paired.filter((p) => p.x <= medianThreshold);
    let highGroup = paired.filter((p) => p.x > medianThreshold);

    // Handle heavy tie at minimum value (e.g. binary 0 vs >0)
    if (highGroup.length === 0) {
      const distinctSorted = Array.from(new Set(sortedXs));
      const fallbackSplit = distinctSorted[0];
      lowGroup = paired.filter((p) => p.x <= fallbackSplit);
      highGroup = paired.filter((p) => p.x > fallbackSplit);
    }

    const lowGroupMeanTarget =
      lowGroup.length > 0
        ? roundTo(lowGroup.reduce((s, p) => s + p.y, 0) / lowGroup.length, 4)
        : 0;
    const highGroupMeanTarget =
      highGroup.length > 0
        ? roundTo(highGroup.reduce((s, p) => s + p.y, 0) / highGroup.length, 4)
        : lowGroupMeanTarget;

    const relativeLiftPct =
      Math.abs(lowGroupMeanTarget) > 1e-12
        ? roundTo(((highGroupMeanTarget - lowGroupMeanTarget) / Math.abs(lowGroupMeanTarget)) * 100, 2)
        : null;

    const rRounded = roundTo(pearsonR, 4);
    const rhoRounded = roundTo(spearmanRho, 4);
    const maxCorr = Math.max(Math.abs(rRounded), Math.abs(rhoRounded));
    const dominantCorr = Math.abs(rRounded) >= Math.abs(rhoRounded) ? rRounded : rhoRounded;

    const direction: DriverAttributionItem["direction"] =
      maxCorr < 0.08 ? "neutral" : dominantCorr > 0 ? "positive" : "negative";
    const strength: DriverAttributionItem["strength"] =
      maxCorr >= 0.6 ? "strong" : maxCorr >= 0.3 ? "moderate" : "weak";

    driverAttributions.push({
      driverColumn: cand.col,
      targetColumn: kpiCol,
      role: cand.role,
      status: "computed",
      sampleSize: paired.length,
      pearsonR: rRounded,
      spearmanRho: rhoRounded,
      highGroupMeanTarget,
      lowGroupMeanTarget,
      groupSplitThreshold: medianThreshold,
      relativeLiftPct,
      direction,
      strength,
    });

    const sortedByDriver = [...paired].sort((a, b) => a.x - b.x);
    driverSupportingMap.set(cand.col, [
      ...sortedByDriver.slice(0, 2).map((p) => p.row),
      ...sortedByDriver.slice(-2).map((p) => p.row),
    ]);
  }

  // Order computed drivers by strongest absolute correlation first
  driverAttributions.sort((a, b) => {
    if (a.status !== b.status) return a.status === "computed" ? -1 : 1;
    const magA = Math.max(Math.abs(a.pearsonR ?? 0), Math.abs(a.spearmanRho ?? 0));
    const magB = Math.max(Math.abs(b.pearsonR ?? 0), Math.abs(b.spearmanRho ?? 0));
    return magB - magA;
  });

  let drvCounter = 1;
  for (const drv of driverAttributions.filter((d) => d.status === "computed").slice(0, 6)) {
    const evdId = `EVD-DRV-${String(drvCounter++).padStart(3, "0")}`;
    evidenceRecords.push(
      buildEvidenceRecord({
        evidenceId: evdId,
        category: "usage_outcome",
        title: `Driver Association: ${drv.driverColumn} vs ${drv.targetColumn}`,
        measuredFact: `'${drv.driverColumn}' (${drv.role}) shows a ${drv.strength} ${drv.direction} association with '${drv.targetColumn}' across n=${drv.sampleSize} records (Pearson r=${drv.pearsonR}, Spearman rho=${drv.spearmanRho}; mean '${drv.targetColumn}' shifts from ${drv.lowGroupMeanTarget} when '${drv.driverColumn}' <= ${drv.groupSplitThreshold} to ${drv.highGroupMeanTarget} above threshold).`,
        metricName: `pearson_r_${drv.driverColumn}_vs_${drv.targetColumn}`,
        metricValue: drv.pearsonR ?? 0,
        formulaOrMethod:
          "Pearson linear r, tie-adjusted Spearman rank rho, and median-split group mean comparison",
        sourceDatasetId: dataset.datasetId,
        sourceVersionId: versionMeta.versionId,
        columnsUsed: [drv.driverColumn, drv.targetColumn],
        filtersApplied: filterLabels,
        sampleSize: drv.sampleSize,
        supportingRows: driverSupportingMap.get(drv.driverColumn) || [],
        createdAt: computedAt,
      })
    );
  }

  return {
    analysisId: makeShortId("ana"),
    datasetId: dataset.datasetId,
    datasetVersionId: versionMeta.versionId,
    mappingId: mapping.mappingId,
    filtersApplied: filters,
    computedAt,
    kpiSummary,
    periodComparison,
    segmentBreakdowns,
    driverAttributions,
    assumptionsAndLimitations: assumptions,
    evidenceRecords,
  };
}
