import React, { useState } from "react";
import { cn } from "@/team/sarukan/services/utils";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface Integration {
  name: string;
  category: string;
  desc: string;
  status: "Active" | "Planned";
}

const integrations: Integration[] = [
  { name: "LangGraph", category: "AI & Orchestration", desc: "Explicit 9-stage StateGraph orchestrating 6 specialized RootCause agents with conditional retries.", status: "Active" },
  { name: "OpenRouter", category: "AI & Orchestration", desc: "Server-side replaceable model routing with timeouts, 429 retries, and deterministic fallback.", status: "Active" },
  { name: "Scoped MCP Tools", category: "AI & Orchestration", desc: "Read-only dataset-scoped tool adapters for profile, lineage, join audit, KPI variance, and evidence lookup.", status: "Active" },
  { name: "PapaParse CSV", category: "Data & Parsing", desc: "UTF-8/BOM CSV parser with structural validation, header sanitization, and whitespace defect preservation.", status: "Active" },
  { name: "ExcelJS XLSX", category: "Data & Parsing", desc: "Multi-sheet OpenXML (.xlsx) workbook parser supporting worksheet discovery and formula/date extraction.", status: "Active" },
  { name: "Express + Zod API", category: "Backend & API", desc: "Typed /api/v1 REST server sharing Zod contracts and standardized error envelopes with the React SPA.", status: "Active" },
  { name: "Local File Repository", category: "Data & Parsing", desc: "Atomic versioned JSON storage (.data/) preserving raw uploads, v1->v2 cleaning history, and briefs.", status: "Active" },
  { name: "PostgreSQL & pgvector", category: "Planned Roadmap", desc: "Planned database connector and vector store integration for live warehouse telemetry.", status: "Planned" },
];

const categoryBadgeStyles: Record<string, string> = {
  "AI & Orchestration": "bg-foreground/10 text-foreground border-foreground/20",
  "Data & Parsing": "bg-muted text-muted-foreground border-border",
  "Backend & API": "bg-muted text-muted-foreground border-border",
  "Planned Roadmap": "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
};

export const Integrations: React.FC = () => {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  const categories = ["All", "AI & Orchestration", "Data & Parsing", "Backend & API", "Planned Roadmap"];

  const filteredIntegrations = integrations.filter(
    (item) => selectedCategory === "All" || item.category === selectedCategory
  );

  return (
    <section id="integrations" className="w-full py-20 md:py-28 px-6 md:px-12 bg-background scroll-mt-20">
      <div className="max-w-7xl mx-auto space-y-16">
        <ScrollReveal variant="up" duration={1100} className="flex flex-col lg:flex-row items-start justify-between gap-8">
          <div className="space-y-4 max-w-lg">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border text-xs font-medium text-muted-foreground">
              Technology &amp; Architecture Stack
            </span>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tighter text-foreground leading-tight">
              Built on deterministic TypeScript, LangGraph, and open standards.
            </h2>
          </div>
          <div className="max-w-sm space-y-4">
            <p className="text-muted-foreground text-base md:text-lg leading-relaxed">
              Every active module below runs locally via standardized contracts, with future database connectors explicitly marked as planned roadmap items.
            </p>
            <a
              href="#compare"
              onClick={(e) => {
                e.preventDefault();
                document.getElementById("compare")?.scrollIntoView({ behavior: "smooth" });
              }}
              className="inline-flex items-center gap-2 text-sm font-semibold text-foreground border border-border rounded-full px-5 py-2.5 hover:bg-muted transition-colors cursor-pointer"
            >
              Compare workflow capabilities →
            </a>
          </div>
        </ScrollReveal>

        <ScrollReveal variant="fade" delay={120} duration={900} className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={cn(
                "px-3.5 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer",
                selectedCategory === cat
                  ? "bg-foreground text-background shadow-sm"
                  : "bg-muted/60 text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              {cat}
            </button>
          ))}
        </ScrollReveal>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredIntegrations.map((item, idx) => (
            <ScrollReveal
              key={item.name}
              variant="scale"
              delay={(idx % 4) * 80}
              duration={950}
              className="h-full"
            >
              <div className="group flex flex-col gap-4 p-5 rounded-2xl border border-border bg-card hover:border-foreground/30 hover:shadow-lg transition-all duration-200 select-none h-full">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-muted border border-border flex items-center justify-center text-sm font-black text-foreground tracking-tight shrink-0 shadow-inner">
                    {item.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-foreground">{item.name}</div>
                    <span
                      className={cn(
                        "text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                        categoryBadgeStyles[item.category] || "bg-muted text-muted-foreground border-border"
                      )}
                    >
                      {item.category}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground leading-relaxed flex-1">
                  {item.desc}
                </p>

                <div className="flex items-center gap-1.5 text-[10px] font-semibold text-foreground/70 pt-2 border-t border-border/40">
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      item.status === "Active" ? "bg-green-500" : "bg-amber-500"
                    )}
                  />
                  {item.status === "Active" ? "Implemented & Active" : "Planned Roadmap"}
                </div>
              </div>
            </ScrollReveal>
          ))}
        </div>
      </div>
    </section>
  );
};
