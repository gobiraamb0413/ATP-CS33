import React from "react";
import { ShieldCheck } from "lucide-react";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface ScenarioHighlight {
  quote: string;
  title: string;
  stageTag: string;
  agentOwner: string;
}

const row1: ScenarioHighlight[] = [
  {
    quote: "Dry-run diff previews let operators verify exact duplicate removals, whitespace trimming, and median imputations before committing immutable v2 versions.",
    title: "Controlled Cleaning & Audit Lineage",
    stageTag: "Stages 2–3",
    agentOwner: "AG-02 · Ingestion & Quality",
  },
  {
    quote: "Pre-flight join validation inspects null keys, duplicate cardinality (1:1 / 1:N / M:N), and whitespace key mismatches before linking CSV and XLSX tables.",
    title: "Multi-Dataset Join Integrity",
    stageTag: "Stage 4",
    agentOwner: "AG-03 · Schema Mapping & Join",
  },
  {
    quote: "Period-over-period comparisons, segment delta contributions, and Pearson/Spearman driver correlations are computed deterministically with zero LLM arithmetic.",
    title: "Reproducible KPI & Variance Math",
    stageTag: "Stages 5–6",
    agentOwner: "AG-04 · KPI & RootCause",
  },
  {
    quote: "Every candidate hypothesis and recommendation is audited against EVD-* evidence IDs and numeric bounds before entering the final brief.",
    title: "Anti-Hallucination Evidence Gate",
    stageTag: "Stage 8",
    agentOwner: "AG-05 · Evidence Critique",
  },
];

const row2: ScenarioHighlight[] = [
  {
    quote: "Built-in deterministic fallback ensures the entire 9-stage pipeline stays inspectable and honest even when no cloud OpenRouter API key is configured.",
    title: "Zero-Key Offline Deterministic Mode",
    stageTag: "Stage 7",
    agentOwner: "Replaceable Model Router",
  },
  {
    quote: "Business Action Briefs separate Measured Facts from AI Interpretations, attach causal caveats, and export cleanly to Markdown, JSON, and Print-PDF.",
    title: "Fact-vs-Inference Action Brief",
    stageTag: "Stage 9",
    agentOwner: "AG-06 · Business Action Brief",
  },
  {
    quote: "Every metric card and brief claim links back to exact columns, filters, sample sizes, and raw row snapshots in the Evidence Ledger.",
    title: "Row-Level Evidence Traceability",
    stageTag: "EVD-* Ledger",
    agentOwner: "Deterministic Evidence Builder",
  },
  {
    quote: "Developed collaboratively across five ATP CS-33 workspaces preserving clean module boundaries between landing, auth, dashboard, audit, and studio.",
    title: "Modular Team Architecture",
    stageTag: "ATP CS-33",
    agentOwner: "DevConcord Engineering Team",
  },
];

const HighlightCard: React.FC<ScenarioHighlight> = ({ quote, title, stageTag, agentOwner }) => {
  return (
    <div className="w-[350px] sm:w-[400px] shrink-0 p-6 rounded-2xl border border-border bg-card shadow-sm hover:border-foreground/30 transition-all space-y-4 select-none">
      <div className="flex items-center justify-between text-xs font-mono">
        <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
          <ShieldCheck className="h-4 w-4" />
          {stageTag}
        </span>
        <span className="text-[10px] px-2 py-0.5 rounded bg-muted border border-border text-muted-foreground">
          Verified Design
        </span>
      </div>

      <p className="text-sm text-foreground/90 leading-relaxed">
        {quote}
      </p>

      <div className="pt-2 border-t border-border">
        <div className="text-sm font-semibold text-foreground">{title}</div>
        <div className="text-xs text-muted-foreground font-mono">{agentOwner}</div>
      </div>
    </div>
  );
};

export const Testimonials: React.FC = () => {
  const repeatedRow1 = [...row1, ...row1, ...row1];
  const repeatedRow2 = [...row2, ...row2, ...row2];

  return (
    <section className="w-full py-20 md:py-28 bg-background relative overflow-hidden">
      <div className="max-w-7xl mx-auto px-6 md:px-12 mb-14 relative z-10">
        <ScrollReveal variant="up" duration={1100} className="flex flex-col lg:flex-row items-start justify-between gap-8">
          <div className="space-y-3 max-w-lg">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border text-xs font-medium text-muted-foreground">
              Engineering Guarantees
            </span>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tighter text-foreground leading-tight">
              Built for auditability at every pipeline boundary.
            </h2>
          </div>
          <p className="max-w-sm text-muted-foreground text-base md:text-lg leading-relaxed">
            Explore the deterministic safeguards, join checks, and evidence verification rules implemented across DevConcord&apos;s 9-stage diagnostic loop.
          </p>
        </ScrollReveal>
      </div>

      <ScrollReveal variant="fade" delay={150} duration={1200}>
        <div className="overflow-hidden mb-4 py-2">
          <div className="flex w-max animate-marquee gap-4">
            {repeatedRow1.map((item, idx) => (
              <HighlightCard key={`r1-${idx}`} {...item} />
            ))}
          </div>
        </div>

        <div className="overflow-hidden py-2">
          <div className="flex w-max animate-marquee-reverse gap-4">
            {repeatedRow2.map((item, idx) => (
              <HighlightCard key={`r2-${idx}`} {...item} />
            ))}
          </div>
        </div>
      </ScrollReveal>
    </section>
  );
};
