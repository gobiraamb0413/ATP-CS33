import React, { useState } from "react";
import { Brain, Layers, ShieldCheck, GitMerge, FileCheck, FileText, ChevronDown, ArrowRight } from "lucide-react";
import { scrollToSection } from "@/team/sarukan/services/scroll";
import { cn } from "@/team/sarukan/services/utils";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface Feature {
  title: string;
  description: string;
  expandedDescription: string;
  icon: React.ComponentType<{ className?: string }>;
  tag: string;
}

const features: Feature[] = [
  {
    title: "6-Agent LangGraph Orchestration",
    description: "Six specialized agents execute bounded, inspectable stages with shared typed state and tool logging.",
    expandedDescription: "Supervisor & Planning (AG-01), Data Ingestion & Quality (AG-02), Schema Mapping & Join (AG-03), KPI & Statistical RootCause (AG-04), Evidence Critique & Validation (AG-05), and Business Action Brief (AG-06) collaborate over an explicit LangGraph StateGraph.",
    icon: Brain,
    tag: "LangGraph Core",
  },
  {
    title: "9-Stage RootCause Pipeline",
    description: "End-to-end diagnostic workflow from objective intake and quality audits to brief synthesis.",
    expandedDescription: "Covers Objective Intake, Profiling Audit, Cleaning Readiness, Mapping & Join Integrity, Deterministic KPI Variance, Usage/Outcome Driver Attribution, Hypothesis Formulation, Evidence Self-Critique, and Business Action Brief Synthesis.",
    icon: Layers,
    tag: "9-Stage Engine",
  },
  {
    title: "CSV & Multi-Sheet XLSX Profiling",
    description: "Upload CSV or Excel files, inspect column distributions, and preview data corrections before applying.",
    expandedDescription: "Detects duplicate rows, missing values, whitespace/casing collisions, mixed types, and IQR outliers deterministically. Dry-run previews show exact row/cell diffs before committing immutable cleaned dataset versions (v1 -> v2).",
    icon: ShieldCheck,
    tag: "Data Quality",
  },
  {
    title: "Join Validation & Deterministic KPIs",
    description: "Map business roles, validate 1:1/1:N/M:N joins, and run reproducible KPI & driver calculations.",
    expandedDescription: "Checks join key compatibility, missing keys, and overlap coverage prior to materializing linked datasets. Computes reproducible period-over-period shifts, segment contributions, and Pearson/Spearman driver correlations without LLM arithmetic.",
    icon: GitMerge,
    tag: "Mapping & Math",
  },
  {
    title: "Stage 8 Anti-Hallucination Gate",
    description: "Every candidate AI finding and metric citation is deterministically verified against the Evidence Ledger.",
    expandedDescription: "Critique Agent AG-05 validates every EVD-* citation ID, checks quoted numeric values against computed evidence within rounding tolerance, flags causal overreach, and triggers bounded retries or strips unsupported claims.",
    icon: FileCheck,
    tag: "Evidence Gate",
  },
  {
    title: "Audited Business Action Brief",
    description: "Separates Measured Facts from verified AI interpretations, lists caveats, and exports MD, JSON & HTML.",
    expandedDescription: "Generates stakeholder-ready briefs with clickable EVD-* drill-downs, explicit data limitations, and consistent Markdown, JSON Audit Bundle, and print-ready HTML/PDF outputs.",
    icon: FileText,
    tag: "Action Brief",
  },
];

export const Features: React.FC = () => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const toggleExpand = (index: number) => {
    setExpandedIndex((prev) => (prev === index ? null : index));
  };

  return (
    <section id="features" className="w-full py-20 md:py-28 px-6 md:px-12 bg-background scroll-mt-20">
      <div className="max-w-7xl mx-auto space-y-16">
        <ScrollReveal variant="up" duration={1100} className="flex flex-col lg:flex-row items-start justify-between gap-8">
          <div className="max-w-xl space-y-4">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border text-xs font-medium text-muted-foreground">
              Implemented Capabilities
            </span>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tighter text-foreground leading-tight">
              Deterministic data engineering meets traceable RootCause AI.
            </h2>
          </div>

          <div className="max-w-md space-y-4">
            <p className="text-muted-foreground text-base md:text-lg leading-relaxed">
              Instead of trusting black-box LLM math, DevConcord computes every KPI, join, and correlation deterministically and verifies every AI claim against raw evidence.
            </p>
            <a
              href="#how-it-works"
              onClick={(e) => scrollToSection("how-it-works", e)}
              className="inline-flex items-center gap-2 text-sm font-semibold text-foreground hover:text-muted-foreground transition-colors group cursor-pointer"
            >
              Walk through the 3-step workflow
              <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
            </a>
          </div>
        </ScrollReveal>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {features.map((feature, idx) => {
            const Icon = feature.icon;
            const isExpanded = expandedIndex === idx;

            return (
              <ScrollReveal
                key={feature.title}
                variant="up"
                delay={idx * 90}
                duration={1000}
                className="h-full"
              >
                <div
                  onClick={() => toggleExpand(idx)}
                  className={cn(
                    "group relative p-6 rounded-2xl border cursor-pointer transition-all duration-300 select-none h-full",
                    isExpanded
                      ? "border-foreground bg-foreground text-background shadow-xl scale-[1.01]"
                      : "border-border bg-card hover:border-foreground/30 hover:bg-muted/30 hover:shadow-md"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block text-[10px] font-bold uppercase tracking-widest px-2.5 py-0.5 rounded-full mb-5 transition-colors",
                      isExpanded ? "bg-background/20 text-background" : "bg-muted text-muted-foreground"
                    )}
                  >
                    {feature.tag}
                  </span>

                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div
                      className={cn(
                        "p-2.5 rounded-xl transition-colors",
                        isExpanded ? "bg-background/20" : "bg-muted"
                      )}
                    >
                      <Icon className={cn("h-5 w-5", isExpanded ? "text-background" : "text-foreground")} />
                    </div>
                    <ChevronDown
                      className={cn(
                        "h-4 w-4 mt-0.5 shrink-0 transition-transform duration-300",
                        isExpanded ? "rotate-180 text-background" : "text-muted-foreground"
                      )}
                    />
                  </div>

                  <h3
                    className={cn(
                      "text-lg font-semibold tracking-tight mb-2 transition-colors",
                      isExpanded ? "text-background" : "text-foreground"
                    )}
                  >
                    {feature.title}
                  </h3>

                  <p
                    className={cn(
                      "text-sm leading-relaxed transition-colors",
                      isExpanded ? "text-background/80" : "text-muted-foreground"
                    )}
                  >
                    {isExpanded ? feature.expandedDescription : feature.description}
                  </p>

                  <div
                    className={cn(
                      "text-[11px] font-medium mt-4 pt-3 border-t transition-colors",
                      isExpanded
                        ? "border-background/20 text-background/70"
                        : "border-border/50 text-muted-foreground group-hover:text-foreground"
                    )}
                  >
                    {isExpanded ? "Click to collapse" : "Click to expand details →"}
                  </div>
                </div>
              </ScrollReveal>
            );
          })}
        </div>
      </div>
    </section>
  );
};
