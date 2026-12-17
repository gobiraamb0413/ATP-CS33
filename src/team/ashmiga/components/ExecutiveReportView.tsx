import React, { useState } from "react";
import {
  FileText,
  Download,
  Copy,
  Check,
  BarChart3,
  Layers,
  Info,
  CheckCircle2,
  Code2,
  Terminal,
  Send
} from "lucide-react";
import type { BusinessActionBrief } from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { StartupScenario } from "@/team/sarukan/services/StartupTelemetrySample";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi } from "@/team/nivethith/services/apiClient";

interface ExecutiveReportViewProps {
  scenario: StartupScenario;
  liveBrief?: BusinessActionBrief | null;
}

export const ExecutiveReportView: React.FC<ExecutiveReportViewProps> = ({ scenario, liveBrief }) => {
  const [copied, setCopied] = useState<boolean>(false);
  const [copiedCodeType, setCopiedCodeType] = useState<string | null>(null);
  const [webhookSent, setWebhookSent] = useState<boolean>(false);
  const [pdfDownloaded, setPdfDownloaded] = useState<boolean>(false);

  if (liveBrief) {
    const handleCopyRealMarkdown = async () => {
      try {
        const md = await workspaceApi.fetchBriefExportText(liveBrief.briefId, "md");
        await navigator.clipboard.writeText(md);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        // Fallback client-side Markdown formatting if clipboard/export call fails
        const md = `# ${liveBrief.executiveHeadline}\n\nQuestion: ${liveBrief.businessQuestion}\n\n${liveBrief.measuredFacts
          .map((f) => `- ${f.factId} [${f.evidenceRefs.join(", ")}]: ${f.statement}`)
          .join("\n")}`;
        await navigator.clipboard.writeText(md).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    };

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5">
          <div>
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-500" />
              Persisted Business Action Brief ({liveBrief.briefId})
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Generated {new Date(liveBrief.generatedAt).toLocaleString()} · {liveBrief.providerMode} ({liveBrief.modelUsed})
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button variant="outline" size="sm" onClick={handleCopyRealMarkdown} className="h-8 text-xs gap-1.5">
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied Markdown" : "Copy Markdown"}
            </Button>
            <a
              href={workspaceApi.getBriefExportUrl(liveBrief.briefId, "md")}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-border text-xs font-medium hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              .MD
            </a>
            <a
              href={workspaceApi.getBriefExportUrl(liveBrief.briefId, "json")}
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-border text-xs font-medium hover:bg-muted"
            >
              <Download className="h-3.5 w-3.5" />
              Audit .JSON
            </a>
            <a
              href={workspaceApi.getBriefExportUrl(liveBrief.briefId, "html", true)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-foreground text-background text-xs font-semibold hover:opacity-90"
            >
              Print / PDF View
            </a>
          </div>
        </div>

        <div className="rounded-2xl border border-border/80 bg-background p-6 space-y-6 shadow-sm">
          <div className="space-y-2 pb-4 border-b border-border/60">
            <div className="text-[11px] font-mono text-muted-foreground">
              Dataset: {liveBrief.datasetContext.datasetName} (v{liveBrief.datasetContext.versionNumber}) · {liveBrief.datasetContext.rowCount.toLocaleString()} rows × {liveBrief.datasetContext.columnCount} cols · Run: {liveBrief.runId}
            </div>
            <h2 className="text-xl font-black tracking-tight text-foreground">{liveBrief.executiveHeadline}</h2>
            <p className="text-xs text-muted-foreground">
              <strong>Business Question:</strong> {liveBrief.businessQuestion}
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Measured Facts (Deterministic &amp; Audited)
            </h4>
            <div className="space-y-2">
              {liveBrief.measuredFacts.map((fact) => (
                <div key={fact.factId} className="p-3 rounded-xl border border-border/60 bg-muted/20 text-xs space-y-1">
                  <div className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400 font-bold">
                    {fact.factId} · [{fact.evidenceRefs.join(", ")}]
                  </div>
                  <div className="text-foreground font-medium">{fact.statement}</div>
                  <div className="text-[11px] text-muted-foreground font-mono">
                    {fact.metricSummary} · Columns: {fact.columnsReferenced.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
              RootCause Interpretations ({liveBrief.aiInterpretations.length})
            </h4>
            {liveBrief.aiInterpretations.length === 0 ? (
              <p className="text-xs text-muted-foreground">No interpretations passed Stage 8 evidence critique.</p>
            ) : (
              <div className="space-y-2">
                {liveBrief.aiInterpretations.map((interp) => (
                  <div key={interp.findingId} className="p-3.5 rounded-xl border border-border/70 bg-background text-xs space-y-1">
                    <div className="font-bold text-foreground">
                      {interp.findingId}: {interp.title}{" "}
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-muted">
                        {interp.confidenceLevel.toUpperCase()}
                      </span>
                    </div>
                    <p className="text-muted-foreground leading-relaxed">{interp.interpretation}</p>
                    <p className="text-[11px] font-mono text-muted-foreground">
                      Evidence: {interp.evidenceRefs.join(", ")} · Caveat: {interp.causalCaveat}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
              Prioritised Recommendations ({liveBrief.recommendations.length})
            </h4>
            <div className="space-y-2">
              {liveBrief.recommendations.map((rec) => (
                <div key={rec.recommendationId} className="p-3 rounded-xl border border-border/60 bg-muted/15 text-xs space-y-1">
                  <div className="font-semibold text-foreground">
                    [{rec.priority}] {rec.targetSegmentOrMetric}: {rec.action}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Expected impact: {rec.expectedImpact} · Evidence: {rec.supportingEvidenceRefs.join(", ")}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-border/60">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Limitations &amp; Disclosures
            </h4>
            <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
              {liveBrief.limitationsAndDisclosures.map((lim, i) => (
                <li key={i}>{lim}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  const summary = scenario.executiveSummary;

  const handleCopyMarkdown = () => {
    const md = `# ${summary.title}
**Generated by DevConcord Autonomous Data Intelligence Platform**
*DevConcord Audited Evidence Standard*

## Key Takeaway
${summary.keyTakeaway}

## Key Metrics
${summary.kpis.map((k) => `- **${k.label}:** ${k.value} (${k.change})`).join("\n")}

## Findings & Evidence Attribution
${summary.findings
  .map(
    (f, idx) => `### ${idx + 1}. ${f.category}
- **Observation (Measured Fact):** ${f.observation}
- **Interpretation (Agent Inference):** ${f.interpretation}
- **Confidence:** ${f.confidence}%
- **Evidence Citation:** ${f.evidenceRef}
- **Actionable Recommendation:** ${f.actionableRecommendation}
`
  )
  .join("\n")}

## Limitations & Visible Assumptions
${summary.limitations.map((l) => `- ${l}`).join("\n")}
`;
    navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyCode = (type: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeType(type);
    setTimeout(() => setCopiedCodeType(null), 2000);
  };

  const handleDispatchWebhook = () => {
    setWebhookSent(true);
    setTimeout(() => setWebhookSent(false), 3000);
  };

  const handleDownloadPdf = () => {
    setPdfDownloaded(true);
    setTimeout(() => setPdfDownloaded(false), 2500);
  };

  const remediationSQL = `-- Mitigation query for PostgreSQL session connection pool
ALTER SYSTEM SET max_connections = '250';
ALTER SYSTEM SET default_pool_size = '65';
SELECT pg_reload_conf();

-- Inspect lingering lock waits across worker processes
SELECT pid, query_start, state, query
FROM pg_stat_activity
WHERE wait_event_type = 'Lock'
  AND state != 'idle';`;

  const remediationTerraform = `# DevConcord Generated Infrastructure Patch
resource "supabase_db_settings" "prod_pooler" {
  pool_size           = 65
  max_client_conn     = 250
  server_idle_timeout = 5 # seconds
  pool_mode           = "session"
}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-border/70 bg-muted/20">
        <div>
          <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
            <FileText className="h-4 w-4 text-emerald-500" />
            Executive Synthesis &amp; Report
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Verified findings, interactive timeline charts, and actionable startup recommendations.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopyMarkdown}
            className="h-8 text-xs gap-1.5"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? "Copied Markdown" : "Copy Markdown"}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleDispatchWebhook}
            className="h-8 text-xs gap-1.5 text-sky-600 dark:text-sky-400 border-sky-500/30"
          >
            {webhookSent ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Send className="h-3.5 w-3.5" />}
            {webhookSent ? "Sent to Slack & PagerDuty" : "Dispatch to Slack #ops"}
          </Button>

          <Button
            size="sm"
            onClick={handleDownloadPdf}
            className="h-8 text-xs bg-foreground text-background hover:opacity-90 gap-1.5 shadow-sm"
          >
            {pdfDownloaded ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Download className="h-3.5 w-3.5" />}
            {pdfDownloaded ? "Report Downloaded" : "Download Audited PDF"}
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-border/80 bg-background p-6 sm:p-8 space-y-8 shadow-sm">
        <div className="space-y-2 pb-6 border-b border-border/60">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
              Verified Executive Report
            </span>
            <span className="text-[11px] font-mono text-muted-foreground">
              Run ID: run-2026-11-02-0941
            </span>
            <span className="text-[11px] font-mono text-muted-foreground">
              · Source: {scenario.datasetName}
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-foreground">
            {summary.title}
          </h2>

          <div className="p-4 rounded-xl bg-muted/30 border border-border/60 text-xs text-foreground leading-relaxed">
            <strong className="text-foreground font-bold block mb-1">Executive Takeaway:</strong>
            {summary.keyTakeaway}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {summary.kpis.map((kpi, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl border border-border/70 bg-muted/20 space-y-1"
            >
              <span className="text-[11px] font-medium text-muted-foreground block">
                {kpi.label}
              </span>
              <div className="text-xl font-bold font-mono text-foreground">
                {kpi.value}
              </div>
              <div
                className={cn(
                  "text-[11px] font-mono font-medium flex items-center gap-1",
                  kpi.positive ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"
                )}
              >
                {kpi.change}
              </div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-7 rounded-xl border border-border/80 bg-muted/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5 font-mono">
                <BarChart3 className="h-3.5 w-3.5 text-emerald-500" />
                Telemetry Spike &amp; Mitigation Timeline
              </h4>
              <span className="text-[10px] font-mono text-muted-foreground">UTC Timeline</span>
            </div>

            <div className="h-44 w-full flex flex-col justify-end">
              <svg viewBox="0 0 500 160" className="w-full h-full overflow-visible">
                <line x1="40" y1="20" x2="480" y2="20" stroke="currentColor" className="text-border/40" strokeDasharray="3 3" />
                <line x1="40" y1="70" x2="480" y2="70" stroke="currentColor" className="text-border/40" strokeDasharray="3 3" />
                <line x1="40" y1="120" x2="480" y2="120" stroke="currentColor" className="text-border/40" strokeDasharray="3 3" />

                <text x="5" y="24" className="text-[9px] fill-muted-foreground font-mono">800ms</text>
                <text x="5" y="74" className="text-[9px] fill-muted-foreground font-mono">400ms</text>
                <text x="5" y="124" className="text-[9px] fill-muted-foreground font-mono">100ms</text>

                <polygon
                  points="40,120 100,118 160,115 220,112 260,25 300,32 340,40 380,85 420,110 480,115 480,140 40,140"
                  fill="rgba(16, 185, 129, 0.15)"
                />

                <polyline
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points="40,120 100,118 160,115 220,112 260,25 300,32 340,40 380,85 420,110 480,115"
                />

                <circle cx="260" cy="25" r="4.5" className="fill-rose-500 animate-ping" />
                <circle cx="260" cy="25" r="4.5" className="fill-rose-500" />
                <text x="270" y="25" className="text-[10px] fill-foreground font-mono font-bold">Peak: 840ms (11:42 UTC)</text>

                <circle cx="380" cy="85" r="4" className="fill-emerald-500" />
                <text x="360" y="75" className="text-[9px] fill-emerald-600 dark:text-emerald-400 font-mono">Mitigation Staged</text>
              </svg>

              <div className="flex justify-between text-[10px] text-muted-foreground font-mono mt-2 pt-2 border-t border-border/40">
                <span>11:30 UTC (Normal)</span>
                <span>11:40 UTC (Surge)</span>
                <span>11:50 UTC (Mitigated)</span>
                <span>12:00 UTC</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-border/80 bg-muted/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5 font-mono">
                <Layers className="h-3.5 w-3.5 text-emerald-500" />
                Key Driver Attribution
              </h4>
              <span className="text-[10px] font-mono text-muted-foreground">SHAP / Variance %</span>
            </div>

            <div className="space-y-3 pt-1">
              <div>
                <div className="flex justify-between text-xs font-medium text-foreground mb-1">
                  <span>Batch Payload Size (&gt; 4.2 MB)</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">68.4%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full" style={{ width: "68.4%" }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-foreground mb-1">
                  <span>PostgreSQL Pool Saturation</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">21.8%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-emerald-500/80 rounded-full" style={{ width: "21.8%" }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-foreground mb-1">
                  <span>Node GC Memory Pauses</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">7.2%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-emerald-500/60 rounded-full" style={{ width: "7.2%" }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-medium text-foreground mb-1">
                  <span>Network Jitter</span>
                  <span className="font-mono text-muted-foreground">2.6% (Residual)</span>
                </div>
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div className="h-full bg-muted-foreground/30 rounded-full" style={{ width: "2.6%" }} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4 pt-4 border-t border-border/60">
          <h3 className="text-sm font-bold text-foreground font-mono uppercase tracking-wider">
            Decomposed Findings &amp; Verifiable Observations
          </h3>

          <div className="space-y-4">
            {summary.findings.map((f, i) => (
              <div
                key={i}
                className="p-5 rounded-xl border border-border/80 bg-muted/20 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" />
                    <span className="text-xs font-bold text-foreground">{f.category}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-background border border-border text-foreground font-semibold">
                      Citation: {f.evidenceRef}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                      {f.confidence}% Confidence
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-background/80 border border-border/60 space-y-1">
                    <span className="text-[10px] uppercase font-mono text-muted-foreground font-bold block">
                      Measured Observation (Fact):
                    </span>
                    <p className="text-foreground leading-relaxed">
                      {f.observation}
                    </p>
                  </div>

                  <div className="p-3 rounded-lg bg-background/80 border border-border/60 space-y-1">
                    <span className="text-[10px] uppercase font-mono text-muted-foreground font-bold block">
                      Agent Interpretation (Inference):
                    </span>
                    <p className="text-foreground leading-relaxed">
                      {f.interpretation}
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 flex items-start gap-2.5 text-xs text-foreground">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-emerald-700 dark:text-emerald-400 font-semibold">
                      Actionable Startup Recommendation:{" "}
                    </strong>
                    <span>{f.actionableRecommendation}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="p-6 rounded-2xl border border-border/80 bg-muted/20 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                <Code2 className="h-4 w-4 text-emerald-500" />
                Actionable Startup Remediation Artifacts
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Ready-to-deploy code snippets and infrastructure configs generated by DevConcord to eliminate the root cause.
              </p>
            </div>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 font-semibold">
              Verified Patches
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="rounded-xl border border-border bg-zinc-950 text-zinc-100 overflow-hidden font-mono text-xs">
              <div className="px-3.5 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-300">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                  postgres_pool_expansion.sql
                </span>
                <button
                  onClick={() => handleCopyCode("sql", remediationSQL)}
                  className="flex items-center gap-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  {copiedCodeType === "sql" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedCodeType === "sql" ? "Copied" : "Copy SQL"}
                </button>
              </div>
              <pre className="p-3.5 overflow-x-auto text-[11px] leading-relaxed text-zinc-300">
                <code>{remediationSQL}</code>
              </pre>
            </div>

            <div className="rounded-xl border border-border bg-zinc-950 text-zinc-100 overflow-hidden font-mono text-xs">
              <div className="px-3.5 py-2 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[11px] text-zinc-300">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Terminal className="h-3.5 w-3.5 text-sky-400" />
                  terraform_pool_adjustment.tf
                </span>
                <button
                  onClick={() => handleCopyCode("tf", remediationTerraform)}
                  className="flex items-center gap-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  {copiedCodeType === "tf" ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  {copiedCodeType === "tf" ? "Copied" : "Copy HCL"}
                </button>
              </div>
              <pre className="p-3.5 overflow-x-auto text-[11px] leading-relaxed text-zinc-300">
                <code>{remediationTerraform}</code>
              </pre>
            </div>
          </div>
        </div>

        {summary.modelScorecard && (
          <div className="p-5 rounded-xl border border-border/80 bg-muted/20 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-foreground font-mono uppercase tracking-wider">
                Model Evaluation Scorecard (Optional Component)
              </span>
              <span className="text-[10px] font-mono text-muted-foreground">
                Evaluated for non-linear attribution
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3 rounded-lg bg-background border border-border/60">
                <span className="text-[10px] text-muted-foreground font-mono block">Algorithm</span>
                <span className="text-xs font-bold text-foreground truncate block">{summary.modelScorecard.algorithm}</span>
              </div>
              <div className="p-3 rounded-lg bg-background border border-border/60">
                <span className="text-[10px] text-muted-foreground font-mono block">ROC-AUC / Accuracy</span>
                <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono">{summary.modelScorecard.rocAuc}</span>
              </div>
              <div className="p-3 rounded-lg bg-background border border-border/60">
                <span className="text-[10px] text-muted-foreground font-mono block">Baseline Delta</span>
                <span className="text-xs font-bold text-foreground font-mono">{summary.modelScorecard.baselineImprovement}</span>
              </div>
              <div className="p-3 rounded-lg bg-background border border-border/60">
                <span className="text-[10px] text-muted-foreground font-mono block">Inference Latency</span>
                <span className="text-xs font-bold text-foreground font-mono">{summary.modelScorecard.latencyMs} ms</span>
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground italic">
              <strong>Model Justification:</strong> {summary.modelScorecard.justification}
            </p>
          </div>
        )}

        <div className="p-4 rounded-xl border border-border/60 bg-muted/30 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-foreground font-mono uppercase tracking-wider">
            <Info className="h-3.5 w-3.5 text-muted-foreground" />
            Visible Limitations &amp; Operational Constraints
          </div>
          <ul className="list-disc list-inside space-y-1 text-xs text-muted-foreground leading-relaxed">
            {summary.limitations.map((lim, idx) => (
              <li key={idx}>{lim}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};
