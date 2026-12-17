import crypto from "crypto";
import type {
  AnalysisResult,
  BusinessActionBrief,
  DatasetRecord,
  DatasetVersionMetadata,
  EvidenceRecord,
} from "../../shared/contracts";
import type { CritiqueVerdict, HypothesisFormulationOutput } from "./state";

function makeShortId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

export interface BuildActionBriefParams {
  runId: string;
  question: string;
  dataset: DatasetRecord;
  versionMeta: DatasetVersionMetadata;
  analysis: AnalysisResult;
  evidenceLedger: EvidenceRecord[];
  formulation: HypothesisFormulationOutput | null;
  critiqueVerdict: CritiqueVerdict | null;
  hygieneCaveats: string[];
  providerMode: "openrouter" | "openai_compatible" | "mock" | "deterministic_fallback";
  modelUsed: string;
}

/**
 * Stage 9 (Agent AG-06): Synthesizes the Business Action Brief strictly separating
 * deterministic Measured Facts from verified AI Interpretations & Recommendations,
 * citing columns, calculations, and EVD-* IDs, and disclosing all limitations.
 */
export function buildBusinessActionBrief(params: BuildActionBriefParams): BusinessActionBrief {
  const {
    runId,
    question,
    dataset,
    versionMeta,
    analysis,
    evidenceLedger,
    formulation,
    critiqueVerdict,
    hygieneCaveats,
    providerMode,
    modelUsed,
  } = params;

  if (analysis.kpiSummary.validCount <= 0) {
    throw new Error("Cannot compile Business Action Brief: 0 valid KPI observations in analysis.");
  }

  // 1. Measured Facts (100% deterministic from Evidence Ledger — never fabricated)
  const factCategories: Array<EvidenceRecord["category"]> = [
    "kpi_summary",
    "period_variance",
    "segment_driver",
    "usage_outcome",
    "mapping_join",
    "cleaning",
  ];

  const prioritizedRecords = factCategories.flatMap((cat) =>
    evidenceLedger.filter((e) => e.category === cat)
  );

  const measuredFacts = prioritizedRecords.slice(0, 8).map((ev, idx) => ({
    factId: `FACT-${String(idx + 1).padStart(2, "0")}`,
    statement: ev.measuredFact,
    metricSummary: `${ev.metricName} = ${ev.metricValue}${ev.unit ? ev.unit : ""} (${ev.formulaOrMethod})`,
    evidenceRefs: [ev.evidenceId],
    columnsReferenced: ev.columnsUsed,
  }));

  // 2. Verified Interpretations (strictly filtered by Stage 8 Critique)
  const verifiedHypotheses = critiqueVerdict?.verifiedHypotheses || [];
  const aiInterpretations = verifiedHypotheses.map((hyp, idx) => ({
    findingId: `INT-${String(idx + 1).padStart(2, "0")}`,
    title: hyp.title,
    interpretation: hyp.interpretation,
    confidenceLevel: hyp.confidenceLevel,
    evidenceRefs: hyp.evidenceRefs,
    causalCaveat: hyp.causalCaveat,
  }));

  // 3. Verified Prioritised Recommendations
  const verifiedRecs = critiqueVerdict?.verifiedRecommendations || [];
  const recommendations = verifiedRecs.map((rec, idx) => ({
    recommendationId: `REC-${String(idx + 1).padStart(2, "0")}`,
    priority: rec.priority,
    action: rec.action,
    expectedImpact: rec.expectedImpact,
    targetSegmentOrMetric: rec.targetSegmentOrMetric,
    supportingEvidenceRefs: rec.supportingEvidenceRefs,
  }));

  // 4. Honest Limitations & Missing-Data Disclosures
  const limitationsSet = new Set<string>([
    ...hygieneCaveats,
    ...analysis.assumptionsAndLimitations,
    ...(formulation?.limitations || []),
  ]);

  if (!analysis.periodComparison.available && analysis.periodComparison.reasonIfUnavailable) {
    limitationsSet.add(`Temporal Trend Unavailable: ${analysis.periodComparison.reasonIfUnavailable}`);
  }
  if (critiqueVerdict && critiqueVerdict.rejectedFindings.length > 0) {
    limitationsSet.add(
      `Stage 8 Evidence Gate excluded ${critiqueVerdict.rejectedFindings.length} unverified candidate claim(s) that lacked exact evidence support.`
    );
  }
  if (providerMode === "deterministic_fallback") {
    limitationsSet.add(
      "Generated in deterministic-evidence mode (no live OpenRouter cloud LLM response was used); interpretations are template-synthesized directly from verified statistical calculations."
    );
  } else if (providerMode === "mock") {
    limitationsSet.add(
      "Generated using local deterministic mock AI provider (no external paid LLM API calls were made); interpretations reflect controlled evidence-grounded mock synthesis."
    );
  }
  limitationsSet.add(
    "Statistical correlations and segment breakdowns reflect observational associations in the supplied dataset rather than controlled causal experiments."
  );

  // 5. Executive Headline
  let executiveHeadline =
    formulation?.executiveHeadline ||
    `RootCause Diagnostic Brief for ${dataset.name} (${analysis.kpiSummary.kpiColumn})`;

  if (aiInterpretations.length === 0) {
    executiveHeadline = `Measured Diagnostic Summary for ${dataset.name} (Insufficient Verified AI Hypotheses)`;
  }

  const joinSummary = dataset.joinLineage
    ? `${dataset.joinLineage.joinType.toUpperCase()} join on '${dataset.joinLineage.leftKey} = ${dataset.joinLineage.rightKey}' (${dataset.joinLineage.cardinality}, ${dataset.joinLineage.leftMatchPct}% match)`
    : undefined;

  return {
    briefId: makeShortId("brf"),
    runId,
    generatedAt: new Date().toISOString(),
    providerMode,
    modelUsed,
    businessQuestion: question,
    datasetContext: {
      datasetName: dataset.name,
      datasetId: dataset.datasetId,
      versionId: versionMeta.versionId,
      versionNumber: versionMeta.versionNumber,
      rowCount: versionMeta.rowCount,
      columnCount: versionMeta.columnCount,
      isJoinedDataset: Boolean(dataset.joinLineage),
      joinSummary,
      appliedCleaningSteps: dataset.cleaningHistory.length,
    },
    executiveHeadline,
    measuredFacts,
    aiInterpretations,
    recommendations,
    limitationsAndDisclosures: Array.from(limitationsSet),
  };
}

export function renderBriefAsMarkdown(brief: BusinessActionBrief): string {
  const lines: string[] = [];
  lines.push(`# Business Action Brief: ${brief.executiveHeadline}`);
  lines.push("");
  lines.push(`- **Brief ID:** \`${brief.briefId}\` | **Run ID:** \`${brief.runId}\``);
  lines.push(`- **Generated:** ${brief.generatedAt}`);
  lines.push(
    `- **Analysis Engine:** ${brief.providerMode === "deterministic_fallback" ? "Deterministic Evidence Synthesis (No Cloud LLM)" : `${brief.providerMode} (${brief.modelUsed})`}`
  );
  lines.push(`- **Business Question:** ${brief.businessQuestion}`);
  lines.push("");
  lines.push("## 1. Dataset & Lineage Context");
  lines.push(
    `- **Dataset:** ${brief.datasetContext.datasetName} (v${brief.datasetContext.versionNumber}) — ${brief.datasetContext.rowCount.toLocaleString()} rows × ${brief.datasetContext.columnCount} columns`
  );
  lines.push(`- **Cleaning Steps Applied:** ${brief.datasetContext.appliedCleaningSteps}`);
  if (brief.datasetContext.isJoinedDataset && brief.datasetContext.joinSummary) {
    lines.push(`- **Linked Dataset Lineage:** ${brief.datasetContext.joinSummary}`);
  }
  lines.push("");

  lines.push("## 2. Measured Facts (Deterministic & Verified)");
  if (brief.measuredFacts.length === 0) {
    lines.push("- No deterministic metrics were produced.");
  } else {
    for (const f of brief.measuredFacts) {
      lines.push(
        `- **${f.factId} [${f.evidenceRefs.join(", ")}]:** ${f.statement} _(Columns: \`${f.columnsReferenced.join("`, `")}\`; ${f.metricSummary})_`
      );
    }
  }
  lines.push("");

  lines.push("## 3. Interpretations & RootCause Findings");
  if (brief.aiInterpretations.length === 0) {
    lines.push("- No verified interpretive findings passed Stage 8 evidence validation.");
  } else {
    for (const interp of brief.aiInterpretations) {
      lines.push(`### ${interp.findingId}: ${interp.title} (${interp.confidenceLevel.toUpperCase()} confidence)`);
      lines.push(interp.interpretation);
      lines.push(`- **Evidence Cited:** ${interp.evidenceRefs.join(", ")}`);
      lines.push(`- **Causal Caveat:** ${interp.causalCaveat}`);
      lines.push("");
    }
  }

  lines.push("## 4. Prioritised Recommendations");
  if (brief.recommendations.length === 0) {
    lines.push("- No recommendations cleared evidence verification.");
  } else {
    for (const rec of brief.recommendations) {
      lines.push(
        `- **[${rec.priority}] ${rec.recommendationId} (${rec.targetSegmentOrMetric}):** ${rec.action} — _Expected impact:_ ${rec.expectedImpact} _(Evidence: ${rec.supportingEvidenceRefs.join(", ")})_`
      );
    }
  }
  lines.push("");

  lines.push("## 5. Limitations, Data Gaps & Disclosures");
  for (const lim of brief.limitationsAndDisclosures) {
    lines.push(`- ${lim}`);
  }
  lines.push("");
  return lines.join("\n");
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderBriefAsPrintableHtml(brief: BusinessActionBrief): string {
  const factsHtml = brief.measuredFacts
    .map(
      (f) =>
        `<li><strong>${escapeHtml(f.factId)} [${escapeHtml(f.evidenceRefs.join(", "))}]:</strong> ${escapeHtml(f.statement)}<br/><small style="color:#555">Columns: ${escapeHtml(f.columnsReferenced.join(", "))} | ${escapeHtml(f.metricSummary)}</small></li>`
    )
    .join("");

  const interpsHtml = brief.aiInterpretations
    .map(
      (i) =>
        `<div class="card"><h4>${escapeHtml(i.findingId)}: ${escapeHtml(i.title)} <span class="badge">${escapeHtml(i.confidenceLevel.toUpperCase())}</span></h4><p>${escapeHtml(i.interpretation)}</p><p class="meta">Evidence: <strong>${escapeHtml(i.evidenceRefs.join(", "))}</strong> | Caveat: ${escapeHtml(i.causalCaveat)}</p></div>`
    )
    .join("");

  const recsHtml = brief.recommendations
    .map(
      (r) =>
        `<li><strong>[${escapeHtml(r.priority)}] ${escapeHtml(r.recommendationId)} (${escapeHtml(r.targetSegmentOrMetric)}):</strong> ${escapeHtml(r.action)} <em>(Impact: ${escapeHtml(r.expectedImpact)}; Evidence: ${escapeHtml(r.supportingEvidenceRefs.join(", "))})</em></li>`
    )
    .join("");

  const limsHtml = brief.limitationsAndDisclosures.map((l) => `<li>${escapeHtml(l)}</li>`).join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>DevConcord Business Action Brief — ${escapeHtml(brief.briefId)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #111; max-width: 900px; margin: 32px auto; padding: 0 24px; line-height: 1.55; }
  h1 { font-size: 22px; margin-bottom: 6px; }
  h2 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #ddd; padding-bottom: 6px; margin-top: 26px; }
  .meta-bar { background: #f6f8fa; border: 1px solid #e1e4e8; border-radius: 8px; padding: 12px 16px; font-size: 12px; margin-bottom: 18px; }
  .card { border: 1px solid #e1e4e8; border-radius: 8px; padding: 12px 14px; margin-bottom: 10px; }
  .card h4 { margin: 0 0 6px 0; font-size: 14px; }
  .badge { font-size: 10px; background: #e8f5e9; color: #1b5e20; padding: 2px 6px; border-radius: 4px; font-family: monospace; }
  .meta { font-size: 11px; color: #444; margin: 4px 0 0 0; }
  ul, ol { padding-left: 20px; font-size: 13px; }
  li { margin-bottom: 8px; }
  @media print { .no-print { display: none; } body { margin: 12px; } }
</style>
</head>
<body>
  <div class="no-print" style="margin-bottom:14px;">
    <button onclick="window.print()" style="padding:8px 14px;border-radius:6px;border:1px solid #ccc;background:#111;color:#fff;cursor:pointer;">Print / Save as PDF</button>
  </div>
  <h1>${escapeHtml(brief.executiveHeadline)}</h1>
  <div class="meta-bar">
    <div><strong>Question:</strong> ${escapeHtml(brief.businessQuestion)}</div>
    <div><strong>Dataset:</strong> ${escapeHtml(brief.datasetContext.datasetName)} (v${brief.datasetContext.versionNumber}, ${brief.datasetContext.rowCount.toLocaleString()} rows × ${brief.datasetContext.columnCount} cols) | <strong>Brief ID:</strong> ${escapeHtml(brief.briefId)}</div>
    <div><strong>Engine Mode:</strong> ${escapeHtml(brief.providerMode)} (${escapeHtml(brief.modelUsed)}) | <strong>Generated:</strong> ${escapeHtml(brief.generatedAt)}</div>
  </div>
  <h2>1. Measured Facts (Deterministic Calculations)</h2>
  <ul>${factsHtml || "<li>No measured facts recorded.</li>"}</ul>
  <h2>2. RootCause Interpretations (Verified Against Evidence)</h2>
  ${interpsHtml || "<p>No verified interpretive findings.</p>"}
  <h2>3. Prioritised Action Recommendations</h2>
  <ul>${recsHtml || "<li>No recommendations cleared evidence verification.</li>"}</ul>
  <h2>4. Limitations, Assumptions &amp; Disclosures</h2>
  <ul>${limsHtml}</ul>
</body>
</html>`;
}
