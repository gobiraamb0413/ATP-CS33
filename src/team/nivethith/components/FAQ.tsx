import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/team/sarukan/services/utils";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface FAQItem {
  q: string;
  a: string;
}

const faqList: FAQItem[] = [
  {
    q: "What is DevConcord and how does it differ from standard AI chatbots?",
    a: "DevConcord is a file-based SaaS engineering and RootCause diagnostics platform. Instead of asking an LLM to guess numbers from pasted text, DevConcord parses CSV/XLSX files, runs deterministic profiling, cleaning, join validation, KPI variance, and correlation calculations, and only then uses a 9-stage LangGraph pipeline with Stage 8 evidence verification to synthesize a Business Action Brief.",
  },
  {
    q: "Who are the 6 specialized agents in the RootCause pipeline?",
    a: "The pipeline coordinates six typed agents: AG-01 Supervisor & Planning Agent, AG-02 Data Ingestion & Quality Agent, AG-03 Schema Mapping & Join Agent, AG-04 KPI & Statistical RootCause Agent, AG-05 Evidence Critique & Validation Agent, and AG-06 Business Action Brief Agent.",
  },
  {
    q: "What are the 9 stages of the RootCause pipeline?",
    a: "1. Objective & Context Intake, 2. Dataset Profiling & Hygiene Audit, 3. Cleaning Lineage & Readiness Check, 4. Semantic Mapping & Join Integrity Audit, 5. Deterministic KPI & Variance Decomposition, 6. Usage & Outcome Driver Attribution, 7. RootCause Hypothesis Formulation, 8. Evidence Self-Critique & Claim Validation, and 9. Business Action Brief Synthesis.",
  },
  {
    q: "How does DevConcord prevent AI hallucinations and invented metrics?",
    a: "Every deterministic calculation emits an immutable EvidenceRecord (EVD-*). In Stage 8, the Evidence Critique & Validation Agent checks that every finding references valid EVD-* IDs, verifies quoted numeric figures against the Evidence Ledger within rounding tolerance, and blocks causal overreach—triggering a bounded retry or stripping unverified claims.",
  },
  {
    q: "Which file formats and data-quality workflows are supported?",
    a: "You can upload UTF-8 CSV files and single- or multi-sheet Excel (.xlsx) workbooks. DevConcord profiles column types, missingness, duplicates, casing/whitespace defects, and IQR outliers, previews exact row/cell diffs before changing anything, and commits immutable cleaned versions (v1 -> v2) plus validated 1:1/1:N/M:N table joins.",
  },
  {
    q: "Do I need an OpenRouter API key to run and test DevConcord?",
    a: "No. When OPENROUTER_API_KEY is configured in server-side .env, Stage 7 uses OpenRouter (or any OpenAI-compatible endpoint). When unconfigured, DevConcord runs in an explicitly badged deterministic-evidence fallback mode so every calculation, Stage 8 audit, and Business Action Brief export works locally at zero cost.",
  },
  {
    q: "How are API keys and uploaded datasets protected?",
    a: "Provider keys are read exclusively on the backend Express server from environment variables, scrubbed from logs and error responses, and never exposed in browser bundles. Uploaded datasets and run traces are stored locally under gitignored .data/ storage with strict identifier checks preventing path traversal.",
  },
];

export const FAQ: React.FC = () => {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  const toggleIndex = (idx: number) => {
    setOpenIndex((prev) => (prev === idx ? null : idx));
  };

  return (
    <section id="faq" className="w-full py-20 md:py-28 px-6 md:px-12 bg-background">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col lg:flex-row items-start gap-16 mb-14">
          <ScrollReveal variant="left" duration={1100} className="space-y-4 max-w-md lg:sticky lg:top-24">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border text-xs font-medium text-muted-foreground">
              FAQ
            </span>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tighter text-foreground leading-tight">
              Everything you need to know.
            </h2>
            <p className="text-muted-foreground leading-relaxed">
              Have a question about the 9-stage pipeline or setup?{" "}
              <button
                onClick={(e) => {
                  e.preventDefault();
                  window.dispatchEvent(new CustomEvent("open-chat"));
                }}
                className="text-foreground underline underline-offset-4 hover:text-muted-foreground transition-colors cursor-pointer bg-transparent border-0 p-0 font-medium inline"
              >
                Ask the assistant →
              </button>
            </p>
          </ScrollReveal>

          <div className="flex-1 space-y-3 w-full">
            {faqList.map((item, idx) => {
              const isOpen = openIndex === idx;

              return (
                <ScrollReveal
                  key={item.q}
                  variant="up"
                  delay={idx * 50}
                  duration={850}
                >
                  <div
                    className={cn(
                      "rounded-2xl border transition-all duration-300 overflow-hidden bg-card",
                      isOpen ? "border-foreground shadow-sm" : "border-border hover:border-foreground/30"
                    )}
                  >
                    <button
                      onClick={() => toggleIndex(idx)}
                      className="w-full flex items-center justify-between gap-6 px-6 py-5 text-left cursor-pointer"
                    >
                      <span className="text-base font-semibold leading-snug text-foreground">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={cn(
                          "h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-300",
                          isOpen ? "rotate-180 text-foreground" : ""
                        )}
                      />
                    </button>

                    <div
                      className={cn(
                        "transition-all duration-300 ease-in-out overflow-hidden",
                        isOpen ? "max-h-96 opacity-100" : "max-h-0 opacity-0"
                      )}
                    >
                      <p className="px-6 pb-6 text-sm text-muted-foreground leading-relaxed">
                        {item.a}
                      </p>
                    </div>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
};
