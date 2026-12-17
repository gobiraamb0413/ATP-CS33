import React from "react";
import { Link } from "react-router-dom";
import { Check, Code, Zap, Building2 } from "lucide-react";
import { Button } from "@/team/sarukan/components/ui/Button";
import { cn } from "@/team/sarukan/services/utils";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface ModeCard {
  name: string;
  badgeText: string;
  subtitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  features: string[];
  cta: string;
  to: string;
  variant: "default" | "outline";
  highlighted: boolean;
}

const deploymentModes: ModeCard[] = [
  {
    name: "Deterministic Mode",
    badgeText: "Zero API Key",
    subtitle: "Offline Local Execution",
    description: "Run the entire CSV/XLSX ingestion, quality cleaning, table joining, KPI variance, and Stage 8 brief pipeline locally without external LLM costs.",
    icon: Code,
    features: [
      "CSV & multi-sheet XLSX parsing",
      "Column profiling & diff-previewed cleaning",
      "1:1 / 1:N / M:N join validation & preview",
      "Reproducible KPI, segment & driver math",
      "Deterministic fallback synthesis + EVD-* brief",
      "Markdown, JSON & printable HTML export",
    ],
    cta: "Open RootCause Studio",
    to: "/workspace",
    variant: "outline",
    highlighted: false,
  },
  {
    name: "OpenRouter LLM Mode",
    badgeText: "Recommended",
    subtitle: "Server-Side Env Routing",
    description: "Connect your OpenRouter API key via server-side .env configuration for live multi-agent hypothesis synthesis verified by Stage 8 critique.",
    icon: Zap,
    features: [
      "All Deterministic Mode capabilities included",
      "OpenRouter model selection via OPENROUTER_MODEL",
      "Strict Stage 8 EVD-* & numeric claim verification",
      "Bounded Stage 7->8 retry loop on citation errors",
      "Automatic 429 rate-limit backoff & timeouts",
      "Zero client-side key exposure in browser bundles",
    ],
    cta: "Launch Studio Now",
    to: "/workspace",
    variant: "default",
    highlighted: true,
  },
  {
    name: "Planned Extensions",
    badgeText: "Roadmap",
    subtitle: "Future Team Milestones",
    description: "Architectural capabilities designed in the DevConcord blueprint for future iterations beyond the current file-based MVP.",
    icon: Building2,
    features: [
      "Live PostgreSQL & pgvector database connectors",
      "Persistent multi-user backend authentication",
      "Scheduled recurring anomaly monitors",
      "Webhook dispatch (Slack / PagerDuty alerts)",
      "External Research MCP connectors",
      "Shared cloud workspace object storage",
    ],
    cta: "View Team Dashboard Demo",
    to: "/dashboard",
    variant: "outline",
    highlighted: false,
  },
];

export const Pricing: React.FC = () => {
  return (
    <section id="pricing" className="w-full py-20 md:py-28 px-6 md:px-12 bg-background scroll-mt-20">
      <div className="max-w-7xl mx-auto space-y-16">
        <ScrollReveal variant="up" duration={1100} className="text-center space-y-4 max-w-2xl mx-auto">
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border text-xs font-medium text-muted-foreground">
            Execution Modes &amp; Roadmap
          </span>
          <h2 className="text-3xl md:text-5xl font-bold tracking-tighter text-foreground leading-tight">
            Flexible runtime modes for local evaluation and live AI.
          </h2>
          <p className="text-muted-foreground text-base md:text-lg leading-relaxed">
            Run completely offline in Deterministic Mode or attach an OpenRouter key on the server. Planned database and webhook integrations are listed transparently separately.
          </p>
        </ScrollReveal>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
          {deploymentModes.map((mode, idx) => {
            const Icon = mode.icon;

            return (
              <ScrollReveal
                key={mode.name}
                variant="up"
                delay={idx * 140}
                duration={1100}
                className="h-full flex flex-col"
              >
                <div
                  className={cn(
                    "relative flex flex-col justify-between rounded-3xl p-8 transition-all duration-300 h-full",
                    mode.highlighted
                      ? "bg-card border-2 border-foreground shadow-2xl scale-[1.03] z-10"
                      : "bg-card border border-border hover:border-foreground/30 shadow-md"
                  )}
                >
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <span
                      className={cn(
                        "px-3.5 py-1 rounded-full text-xs font-bold shadow-md",
                        mode.highlighted
                          ? "bg-foreground text-background"
                          : "bg-muted text-foreground border border-border"
                      )}
                    >
                      {mode.badgeText}
                    </span>
                  </div>

                  <div className="space-y-6">
                    <div className="flex items-center justify-between">
                      <div className="h-12 w-12 rounded-2xl bg-muted flex items-center justify-center text-foreground">
                        <Icon className="h-6 w-6" />
                      </div>
                      <span className="text-lg font-bold text-foreground">{mode.name}</span>
                    </div>

                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {mode.description}
                    </p>

                    <div className="pt-2">
                      <div className="text-2xl font-extrabold tracking-tight text-foreground">
                        {mode.subtitle}
                      </div>
                    </div>

                    <div className="space-y-3 pt-4 border-t border-border">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {mode.badgeText === "Roadmap" ? "Planned Capabilities:" : "Included Now:"}
                      </span>
                      <ul className="space-y-2.5">
                        {mode.features.map((feat) => (
                          <li key={feat} className="flex items-start gap-2.5 text-xs text-foreground/90">
                            <Check className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="pt-8 mt-6">
                    <Link to={mode.to} className="w-full block">
                      <Button
                        variant={mode.variant}
                        className={cn(
                          "w-full rounded-full h-11 font-semibold",
                          mode.highlighted ? "shadow-lg shadow-primary/25" : ""
                        )}
                      >
                        {mode.cta}
                      </Button>
                    </Link>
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
