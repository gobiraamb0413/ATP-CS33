import type {
  DatasetRecord,
  DatasetVersionMetadata,
  EvidenceRecord,
  PrimitiveCell,
} from "../../shared/contracts";

export interface CreateEvidenceParams {
  evidenceId: string;
  category: EvidenceRecord["category"];
  title: string;
  measuredFact: string;
  metricName: string;
  metricValue: number | string;
  unit?: string;
  formulaOrMethod: string;
  sourceDatasetId: string;
  sourceVersionId: string;
  columnsUsed: string[];
  filtersApplied: string[];
  sampleSize: number;
  supportingRows: Record<string, PrimitiveCell>[];
  createdAt?: string;
}

export function buildEvidenceRecord(params: CreateEvidenceParams): EvidenceRecord {
  // Project supporting rows to at most 4 representative records with relevant columns first
  const projectedRows = params.supportingRows.slice(0, 4).map((row) => {
    const compact: Record<string, PrimitiveCell> = {};
    const keys = Object.keys(row);
    const prioritized = [
      ...params.columnsUsed.filter((c) => keys.includes(c)),
      ...keys.filter((k) => !params.columnsUsed.includes(k)).slice(0, 4),
    ];
    for (const k of prioritized) {
      compact[k] = row[k] ?? null;
    }
    return compact;
  });

  return {
    evidenceId: params.evidenceId,
    category: params.category,
    title: params.title,
    measuredFact: params.measuredFact,
    metricName: params.metricName,
    metricValue: params.metricValue,
    unit: params.unit,
    formulaOrMethod: params.formulaOrMethod,
    sourceDatasetId: params.sourceDatasetId,
    sourceVersionId: params.sourceVersionId,
    columnsUsed: params.columnsUsed,
    filtersApplied:
      params.filtersApplied.length > 0 ? params.filtersApplied : ["none (full dataset)"],
    sampleSize: params.sampleSize,
    supportingRows: projectedRows,
    createdAt: params.createdAt || new Date().toISOString(),
  };
}

/**
 * Generates baseline profiling, cleaning lineage, and join lineage EvidenceRecords for a dataset version.
 */
export function buildLineageEvidenceRecords(
  dataset: DatasetRecord,
  versionMeta: DatasetVersionMetadata,
  sampleRows: Record<string, PrimitiveCell>[],
  timestampIso: string
): EvidenceRecord[] {
  const records: EvidenceRecord[] = [];

  records.push(
    buildEvidenceRecord({
      evidenceId: "EVD-PROF-001",
      category: "profiling",
      title: "Dataset Structural & Quality Profile",
      measuredFact: `Dataset '${dataset.name}' (v${versionMeta.versionNumber}) contains ${versionMeta.rowCount} rows across ${versionMeta.columnCount} columns with ${versionMeta.profile.overallCompletenessPct}% completeness and ${versionMeta.profile.qualityScore}% quality score (${versionMeta.profile.qualityIssues.length} active quality finding(s)).`,
      metricName: "quality_score_pct",
      metricValue: versionMeta.profile.qualityScore,
      unit: "%",
      formulaOrMethod: "Deterministic column & duplicate profiling scan",
      sourceDatasetId: dataset.datasetId,
      sourceVersionId: versionMeta.versionId,
      columnsUsed: versionMeta.columnNames.slice(0, 6),
      filtersApplied: ["none (full dataset)"],
      sampleSize: versionMeta.rowCount,
      supportingRows: sampleRows.slice(0, 3),
      createdAt: timestampIso,
    })
  );

  if (dataset.cleaningHistory.length > 0) {
    const totalModified = dataset.cleaningHistory.reduce((s, e) => s + e.cellsModified, 0);
    const firstRows = dataset.cleaningHistory[0].rowsBefore;
    const latestSummary = dataset.cleaningHistory.map((e) => `v${e.fromVersionNumber}->v${e.toVersionNumber}: ${e.summary}`).join(" | ");
    records.push(
      buildEvidenceRecord({
        evidenceId: "EVD-CLN-001",
        category: "cleaning",
        title: "Applied Data-Cleaning Lineage",
        measuredFact: `${dataset.cleaningHistory.length} controlled cleaning batch(es) applied (${firstRows} -> ${versionMeta.rowCount} rows, ${totalModified} cell(s) modified): ${latestSummary}.`,
        metricName: "applied_cleaning_batches",
        metricValue: dataset.cleaningHistory.length,
        formulaOrMethod: "Immutable versioned transformation audit trail",
        sourceDatasetId: dataset.datasetId,
        sourceVersionId: versionMeta.versionId,
        columnsUsed: versionMeta.columnNames.slice(0, 4),
        filtersApplied: ["none (full dataset)"],
        sampleSize: versionMeta.rowCount,
        supportingRows: sampleRows.slice(0, 2),
        createdAt: timestampIso,
      })
    );
  }

  if (dataset.joinLineage) {
    const jl = dataset.joinLineage;
    records.push(
      buildEvidenceRecord({
        evidenceId: "EVD-JOIN-001",
        category: "mapping_join",
        title: "Multi-Dataset Link & Join Cardinality Audit",
        measuredFact: `Linked dataset materialized via ${jl.joinType.toUpperCase()} join on '${jl.leftKey} = ${jl.rightKey}' with ${jl.cardinality} cardinality and ${jl.leftMatchPct}% left-key match coverage.`,
        metricName: "join_left_match_pct",
        metricValue: jl.leftMatchPct,
        unit: "%",
        formulaOrMethod: `Relational ${jl.joinType} join (${jl.cardinality})`,
        sourceDatasetId: dataset.datasetId,
        sourceVersionId: versionMeta.versionId,
        columnsUsed: [jl.leftKey],
        filtersApplied: ["none (full dataset)"],
        sampleSize: versionMeta.rowCount,
        supportingRows: sampleRows.slice(0, 3),
        createdAt: timestampIso,
      })
    );
  }

  return records;
}
