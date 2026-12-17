import React from "react";
import { Zap, Check, Minus, X, ShieldCheck } from "lucide-react";
import { cn } from "@/team/sarukan/services/utils";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface ComparisonRow {
  feature: string;
  ai: "full" | "partial" | "none";
  traditional: "full" | "partial" | "none";
}

const comparisonData: ComparisonRow[] = [
  { feature: "Explicit 9-stage LangGraph RootCause pipeline", ai: "full", traditional: "none" },
  { feature: "CSV & multi-sheet XLSX validation and profiling", ai: "full", traditional: "partial" },
  { feature: "Dry-run cleaning diff preview & version lineage (v1 -> v2)", ai: "full", traditional: "none" },
  { feature: "Pre-flight join cardinality (1:1 / 1:N / M:N) & orphan checks", ai: "full", traditional: "partial" },
  { feature: "Deterministic KPI, period variance & Pearson/Spearman math", ai: "full", traditional: "partial" },
  { feature: "Stage 8 anti-hallucination citation & number verification", ai: "full", traditional: "none" },
  { feature: "Replaceable OpenRouter routing + offline deterministic fallback", ai: "full", traditional: "none" },
  { feature: "Fact-vs-interpretation Business Action Brief (.md / .json / PDF)", ai: "full", traditional: "none" },
];

const StatusIndicator: React.FC<{ status: "full" | "partial" | "none"; isAI?: boolean }> = ({
  status,
  isAI = false,
}) => {
  if (status === "full") {
    return (
      <div
        className={cn(
          "h-6 w-6 rounded-full flex items-center justify-center shadow-xs mx-auto",
          isAI
            ? "bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 font-extrabold"
            : "bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300"
        )}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </div>
    );
  }
  if (status === "partial") {
    return <Minus className="h-4 w-4 text-zinc-400 dark:text-zinc-500 mx-auto" />;
  }
  return <X className="h-4 w-4 text-zinc-300 dark:text-zinc-700 mx-auto" />;
};

export const Comparison: React.FC = () => {
  return (
    <section id="compare" className="w-full py-20 md:py-28 px-6 md:px-12 bg-background transition-colors duration-500 font-primarylw">
      <div className="max-w-5xl mx-auto space-y-14">
        <ScrollReveal variant="up" duration={1100} className="text-center space-y-4">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border text-xs font-semibold text-muted-foreground bg-muted/30 backdrop-blur-sm">
            <Zap className="h-3 w-3 text-foreground" />
            Capabilities &amp; Comparison
          </span>
          <h2 className="text-3xl md:text-5xl font-extrabold tracking-tight text-foreground">
            DevConcord vs. ad-hoc spreadsheets &amp; unverified chatbots.
          </h2>
          <p className="text-muted-foreground text-base sm:text-lg max-w-xl mx-auto leading-relaxed">
            Generic AI chats guess numbers from raw text, while manual spreadsheets scatter cleaning and join logic. DevConcord enforces deterministic calculation before AI synthesis.
          </p>
        </ScrollReveal>

        <ScrollReveal variant="scale" delay={150} duration={1100}>
          <div className="rounded-3xl border border-border overflow-hidden shadow-2xl bg-card backdrop-blur-md">
            <div className="grid grid-cols-3 border-b border-border">
              <div className="p-5 sm:p-6 flex items-center text-xs font-bold text-muted-foreground uppercase tracking-widest">
                Capability
              </div>
              <div className="p-5 sm:p-6 bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-center flex flex-col items-center justify-center border-x border-zinc-800 dark:border-zinc-200 relative">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold px-3 py-0.5 rounded-full bg-zinc-800 dark:bg-zinc-200 text-zinc-200 dark:text-zinc-800 border border-zinc-700 dark:border-zinc-300 mb-1.5 shadow-sm">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
                  <span>Verified Workflow</span>
                </div>
                <div className="text-base font-black tracking-tight">DevConcord</div>
                <div className="text-[11px] opacity-70 mt-0.5 font-medium">Deterministic + LangGraph</div>
              </div>
              <div className="p-5 sm:p-6 bg-muted/30 text-center flex flex-col items-center justify-center">
                <div className="text-base font-bold tracking-tight text-foreground">Ad-Hoc Prompting</div>
                <div className="text-xs text-muted-foreground mt-0.5">Manual scripts &amp; one-shot AI</div>
              </div>
            </div>

            {comparisonData.map((row, idx) => (
              <div
                key={row.feature}
                className={cn(
                  "grid grid-cols-3 border-b border-border/60 last:border-0 transition-colors hover:bg-muted/20 items-stretch",
                  idx % 2 === 1 ? "bg-muted/10" : ""
                )}
              >
                <div className="p-4 sm:p-5 text-sm font-medium text-foreground flex items-center">
                  {row.feature}
                </div>
                <div className="p-4 sm:p-5 border-x border-zinc-800/20 dark:border-zinc-200/20 bg-foreground/5 text-center flex items-center justify-center">
                  <StatusIndicator status={row.ai} isAI={true} />
                </div>
                <div className="p-4 sm:p-5 text-center flex items-center justify-center">
                  <StatusIndicator status={row.traditional} isAI={false} />
                </div>
              </div>
            ))}
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
};
