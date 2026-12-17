import type { EvidenceRecord } from "../../shared/contracts";
import type {
  CandidateHypothesis,
  CandidateRecommendation,
  CritiqueVerdict,
  HypothesisFormulationOutput,
} from "./state";

const FORBIDDEN_CAUSAL_PATTERNS = [
  /\bproves?\s+causation\b/i,
  /\bdefinitively\s+caus(ed|es)\b/i,
  /\bdefinitely\s+caus(ed|es)\b/i,
  /\bsolely\s+caus(ed|es)\b/i,
  /\bguaranteed\s+to\s+cause\b/i,
];

/**
 * Extracts quantitative numbers from text for evidence consistency verification.
 * Ignores benign structural tags like EVD-001, Q3/Q4, P1/P2/P3, 2026-09, v1/v2, and small integers 1..9
 * unless formatted with decimals, signs, or '%'.
 */
export function extractMetricNumbersFromText(text: string): number[] {
  // Remove identifiers, dates, and version tags before scanning for quantitative claims
  const scrubbed = text
    .replace(/\bEVD-[A-Z0-9-]+\b/gi, " ")
    .replace(/\b\d{4}-\d{2}(?:-\d{2})?\b/g, " ")
    .replace(/\bQ[1-4]\b/gi, " ")
    .replace(/\bP[1-3]\b/gi, " ")
    .replace(/\bv\d+\b/gi, " ")
    .replace(/\b\d+(?:-day|d|hr|hrs)\b/gi, " ");

  const matches = scrubbed.match(/[-+]?\d{1,3}(?:,\d{3})*(?:\.\d+)?%?|[-+]?\d+(?:\.\d+)?%?/g) || [];
  const results: number[] = [];

  for (const token of matches) {
    const isPct = token.endsWith("%");
    const hasDecimal = token.includes(".");
    const isNegative = token.startsWith("-");
    const clean = token.replace(/[,%]/g, "");
    const num = Number(clean);
    if (!Number.isFinite(num)) continue;

    // Skip trivial non-metric small positive integers (e.g. "top 3 drivers", "2 segments")
    if (!isPct && !hasDecimal && !isNegative && num >= 0 && num < 10) {
      continue;
    }
    results.push(num);
  }

  return results;
}

export function extractNumbersFromEvidenceRecords(records: EvidenceRecord[]): number[] {
  const nums: number[] = [];
  for (const rec of records) {
    if (typeof rec.metricValue === "number" && Number.isFinite(rec.metricValue)) {
      nums.push(rec.metricValue, Math.abs(rec.metricValue));
    }
    nums.push(rec.sampleSize);
    for (const n of extractMetricNumbersFromText(rec.measuredFact)) {
      nums.push(n, Math.abs(n));
    }
    for (const row of rec.supportingRows) {
      for (const val of Object.values(row)) {
        if (typeof val === "number" && Number.isFinite(val)) {
          nums.push(val, Math.abs(val));
        }
      }
    }
  }
  return nums;
}

function isNumberGroundedInPool(candidate: number, evidencePool: number[]): boolean {
  for (const evNum of evidencePool) {
    const absDiff = Math.abs(candidate - evNum);
    const absSignedMatch = Math.abs(Math.abs(candidate) - Math.abs(evNum));
    const tolerance = Math.max(0.15, Math.abs(evNum) * 0.03);
    if (absDiff <= tolerance || absSignedMatch <= tolerance) {
      return true;
    }
  }
  return false;
}

/**
 * Stage 8 (Agent AG-05): Deterministically audits every candidate hypothesis and recommendation
 * against the immutable Evidence Ledger. Rejects non-existent EVD-* IDs, ungrounded metric figures,
 * and unsupported causal overreach.
 */
export function verifyCandidateClaims(
  formulation: HypothesisFormulationOutput,
  evidenceLedger: EvidenceRecord[]
): CritiqueVerdict {
  const ledgerMap = new Map<string, EvidenceRecord>(
    evidenceLedger.map((e) => [e.evidenceId, e])
  );

  const verifiedHypotheses: CandidateHypothesis[] = [];
  const verifiedRecommendations: CandidateRecommendation[] = [];
  const rejectedFindings: Array<{ id: string; reason: string }> = [];
  const warnings: string[] = [];

  for (const hyp of formulation.hypotheses) {
    const missingRefs = hyp.evidenceRefs.filter((ref) => !ledgerMap.has(ref));
    if (missingRefs.length > 0) {
      rejectedFindings.push({
        id: hyp.hypothesisId,
        reason: `Cited non-existent evidence ID(s): ${missingRefs.join(", ")}.`,
      });
      continue;
    }

    const citedRecords = hyp.evidenceRefs
      .map((ref) => ledgerMap.get(ref)!)
      .filter(Boolean);

    if (citedRecords.length === 0) {
      rejectedFindings.push({
        id: hyp.hypothesisId,
        reason: "No valid evidence references supplied.",
      });
      continue;
    }

    // Check causal overreach wording
    const combinedText = `${hyp.title} ${hyp.interpretation}`;
    const hasCausalOverreach = FORBIDDEN_CAUSAL_PATTERNS.some((rx) => rx.test(combinedText));
    if (hasCausalOverreach) {
      rejectedFindings.push({
        id: hyp.hypothesisId,
        reason:
          "Hypothesis asserts definitive causation from observational data. Rephrase as statistical association or driver contribution.",
      });
      continue;
    }

    // Check numeric grounding against cited EvidenceRecords
    const evidenceNumbers = extractNumbersFromEvidenceRecords(citedRecords);
    const quotedNumbers = extractMetricNumbersFromText(combinedText);
    const ungrounded = quotedNumbers.filter((q) => !isNumberGroundedInPool(q, evidenceNumbers));

    if (ungrounded.length > 0) {
      rejectedFindings.push({
        id: hyp.hypothesisId,
        reason: `Hypothesis quotes numeric value(s) [${ungrounded.join(
          ", "
        )}] not substantiated by cited evidence [${hyp.evidenceRefs.join(", ")}].`,
      });
      continue;
    }

    verifiedHypotheses.push(hyp);
  }

  for (const rec of formulation.recommendations) {
    const missingRefs = rec.supportingEvidenceRefs.filter((ref) => !ledgerMap.has(ref));
    if (missingRefs.length > 0) {
      rejectedFindings.push({
        id: rec.recommendationId,
        reason: `Recommendation cited non-existent evidence ID(s): ${missingRefs.join(", ")}.`,
      });
      continue;
    }

    const citedRecords = rec.supportingEvidenceRefs
      .map((ref) => ledgerMap.get(ref)!)
      .filter(Boolean);
    const recText = `${rec.action} ${rec.expectedImpact}`;
    if (FORBIDDEN_CAUSAL_PATTERNS.some((rx) => rx.test(recText))) {
      rejectedFindings.push({
        id: rec.recommendationId,
        reason:
          "Recommendation asserts definitive causation from observational data. Frame as targeted intervention or triage.",
      });
      continue;
    }

    const evidenceNumbers = extractNumbersFromEvidenceRecords(citedRecords);
    const quotedNumbers = extractMetricNumbersFromText(recText);
    const ungrounded = quotedNumbers.filter((q) => !isNumberGroundedInPool(q, evidenceNumbers));

    if (ungrounded.length > 0) {
      rejectedFindings.push({
        id: rec.recommendationId,
        reason: `Recommendation claims ungrounded metric value(s) [${ungrounded.join(
          ", "
        )}] not present in cited evidence [${rec.supportingEvidenceRefs.join(", ")}].`,
      });
      continue;
    }

    verifiedRecommendations.push(rec);
  }

  const passed =
    rejectedFindings.length === 0 &&
    verifiedHypotheses.length > 0 &&
    verifiedRecommendations.length > 0;

  let feedbackForRetry: string | null = null;
  if (!passed) {
    const validIds = evidenceLedger.map((e) => e.evidenceId).join(", ");
    const reasons = rejectedFindings.map((r) => `- ${r.id}: ${r.reason}`).join("\n");
    feedbackForRetry =
      `Stage 8 Evidence Critique rejected ${rejectedFindings.length} finding(s):\n${reasons}\n` +
      `ONLY cite valid Evidence IDs from [${validIds}] and quote ONLY exact numbers present in those records without claiming proven causation.`;
    warnings.push(
      `Stage 8 flagged ${rejectedFindings.length} unverified claim(s) for correction/exclusion.`
    );
  }

  return {
    passed,
    verifiedHypotheses,
    verifiedRecommendations,
    rejectedFindings,
    warnings,
    feedbackForRetry,
  };
}
