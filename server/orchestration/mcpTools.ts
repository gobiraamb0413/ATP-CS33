import type {
  AnalysisResult,
  DatasetRecord,
  DatasetVersionMetadata,
  EvidenceRecord,
  PrimitiveCell,
  SemanticFieldMapping,
} from "../../shared/contracts";
import { runDeterministicKpiAnalysis } from "../engine/kpiAnalyzer";

export interface McpToolExecutionLog {
  toolName: string;
  summary: string;
}

/**
 * Sandboxed, read-only MCP-compatible tool registry scoped strictly to the current
 * dataset version, mapping, and deterministic analysis artifacts. Agents cannot
 * invoke arbitrary filesystem paths, shell commands, or raw SQL strings.
 */
export class ScopedMcpToolkit {
  private readonly dataset: DatasetRecord;
  private readonly versionMeta: DatasetVersionMetadata;
  private readonly rows: Record<string, PrimitiveCell>[];
  private readonly mapping: SemanticFieldMapping;
  private precomputedAnalysis?: AnalysisResult;

  constructor(params: {
    dataset: DatasetRecord;
    versionMeta: DatasetVersionMetadata;
    rows: Record<string, PrimitiveCell>[];
    mapping: SemanticFieldMapping;
    precomputedAnalysis?: AnalysisResult;
  }) {
    this.dataset = params.dataset;
    this.versionMeta = params.versionMeta;
    this.rows = params.rows;
    this.mapping = params.mapping;
    this.precomputedAnalysis = params.precomputedAnalysis;
  }

  public readDatasetProfile() {
    const prof = this.versionMeta.profile;
    return {
      toolCall: `mcp.file.read_dataset_profile(dataset='${this.dataset.datasetId}', version=v${this.versionMeta.versionNumber})`,
      result: {
        datasetName: this.dataset.name,
        fileFormat: this.dataset.fileFormat,
        rowCount: prof.rowCount,
        columnCount: prof.columnCount,
        completenessPct: prof.overallCompletenessPct,
        qualityScore: prof.qualityScore,
        exactDuplicateRowCount: prof.exactDuplicateRowCount,
        activeIssues: prof.qualityIssues.map((q) => ({
          id: q.id,
          type: q.type,
          severity: q.severity,
          column: q.column,
          affectedCount: q.affectedCount,
          description: q.description,
        })),
      },
    };
  }

  public readCleaningLineage() {
    const history = this.dataset.cleaningHistory;
    const initialRows = history.length > 0 ? history[0].rowsBefore : this.versionMeta.rowCount;
    const currentRows = this.versionMeta.rowCount;
    const attritionPct =
      initialRows > 0 ? Math.round(((initialRows - currentRows) / initialRows) * 10000) / 100 : 0;

    return {
      toolCall: `mcp.lineage.read_cleaning_history(dataset='${this.dataset.datasetId}')`,
      result: {
        appliedBatches: history.length,
        initialRows,
        currentRows,
        rowAttritionPct: attritionPct,
        totalCellsModified: history.reduce((sum, h) => sum + h.cellsModified, 0),
        summaries: history.map((h) => `v${h.fromVersionNumber}->v${h.toVersionNumber}: ${h.summary}`),
      },
    };
  }

  public auditMappingAndJoin() {
    const colSet = new Set(this.versionMeta.columnNames);
    const kpiExists = colSet.has(this.mapping.primaryKpiColumn);
    const kpiProf = this.versionMeta.profile.columns.find(
      (c) => c.name === this.mapping.primaryKpiColumn
    );
    const kpiIsNumeric =
      kpiProf?.inferredType === "number" ||
      (kpiProf?.inferredType === "boolean" && this.mapping.kpiAggregation === "rate");

    return {
      toolCall: `mcp.schema.audit_mapping_and_join(mapping='${this.mapping.mappingId}')`,
      result: {
        mappingValid: kpiExists && kpiIsNumeric && this.versionMeta.rowCount > 0,
        primaryKpiColumn: this.mapping.primaryKpiColumn,
        kpiAggregation: this.mapping.kpiAggregation,
        timestampColumn: this.mapping.timestampColumn || null,
        segmentColumns: this.mapping.segmentColumns,
        usageMetricColumns: this.mapping.usageMetricColumns,
        outcomeMetricColumns: this.mapping.outcomeMetricColumns,
        isJoinedDataset: Boolean(this.dataset.joinLineage),
        joinLineage: this.dataset.joinLineage || null,
        mappingWarnings: this.mapping.warnings,
      },
    };
  }

  public getOrComputeDeterministicAnalysis(): AnalysisResult {
    if (!this.precomputedAnalysis) {
      this.precomputedAnalysis = runDeterministicKpiAnalysis({
        dataset: this.dataset,
        versionMeta: this.versionMeta,
        rows: this.rows,
        mapping: this.mapping,
        filters: [],
      });
    }
    return this.precomputedAnalysis;
  }

  public readKpiVariance() {
    const ana = this.getOrComputeDeterministicAnalysis();
    return {
      toolCall: `mcp.analytics.compute_kpi_variance(analysis='${ana.analysisId}', kpi='${ana.kpiSummary.kpiColumn}')`,
      result: {
        analysisId: ana.analysisId,
        kpiSummary: ana.kpiSummary,
        periodComparison: ana.periodComparison,
        topSegments: ana.segmentBreakdowns.slice(0, 8),
        evidenceRefs: ana.evidenceRecords
          .filter((e) => e.category === "kpi_summary" || e.category === "period_variance" || e.category === "segment_driver")
          .map((e) => e.evidenceId),
      },
    };
  }

  public readDriverAttribution() {
    const ana = this.getOrComputeDeterministicAnalysis();
    return {
      toolCall: `mcp.analytics.compute_driver_attribution(analysis='${ana.analysisId}')`,
      result: {
        driverAttributions: ana.driverAttributions,
        assumptionsAndLimitations: ana.assumptionsAndLimitations,
        evidenceRefs: ana.evidenceRecords
          .filter((e) => e.category === "usage_outcome")
          .map((e) => e.evidenceId),
      },
    };
  }

  public lookupEvidenceRecords(evidenceIds?: string[]): {
    toolCall: string;
    records: EvidenceRecord[];
  } {
    const ana = this.getOrComputeDeterministicAnalysis();
    const records =
      evidenceIds && evidenceIds.length > 0
        ? ana.evidenceRecords.filter((e) => evidenceIds.includes(e.evidenceId))
        : ana.evidenceRecords;
    return {
      toolCall: `mcp.evidence.lookup(count=${records.length})`,
      records,
    };
  }
}
