import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Zap, Github, ShieldCheck, X } from "lucide-react";
import { GridBackground } from "@/team/sarukan/components/ui/GridBackground";
import { scrollToSection } from "@/team/sarukan/services/scroll";

interface FooterLink {
  label: string;
  href: string;
  isRoute?: boolean;
}

const footerLinks: Record<string, FooterLink[]> = {
  Workspace: [
    { label: "RootCause Studio", href: "/workspace", isRoute: true },
    { label: "Team Dashboard Demo", href: "/dashboard", isRoute: true },
    { label: "Operator Sign In", href: "/auth", isRoute: true },
  ],
  Architecture: [
    { label: "9-Stage RootCause Pipeline", href: "how-it-works" },
    { label: "6 Specialized Agents", href: "features" },
    { label: "Technology Stack", href: "integrations" },
    { label: "Workflow Comparison", href: "compare" },
  ],
  Project: [
    { label: "Execution Modes", href: "pricing" },
    { label: "Architecture Notes", href: "blog" },
    { label: "Technical FAQ", href: "faq" },
    { label: "Top of Page", href: "hero" },
  ],
};

export const Footer: React.FC = () => {
  const [legalModalTitle, setLegalModalTitle] = useState<string | null>(null);

  const legalContent: Record<string, string> = {
    "Data Handling":
      "DevConcord (ATP CS-33) processes uploaded CSV and XLSX datasets locally in gitignored runtime storage (.data/). Never upload confidential production PII unless running in an authorized local environment.",
    "API Keys & Privacy":
      "Model provider credentials (such as OPENROUTER_API_KEY) are loaded strictly from server-side environment variables, redacted from logs and API responses, and never bundled into frontend browser code.",
    "Evidence Standard":
      "All numeric KPI summaries, period deltas, segment breakdowns, and correlation scores are computed deterministically. Stage 8 audits AI interpretations against EVD-* citations before Business Action Brief export.",
  };

  const handleLinkClick = (href: string, e: React.MouseEvent) => {
    e.preventDefault();
    const id = href.replace(/^#/, "");
    if (id) {
      scrollToSection(id, e);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <footer className="relative w-full border-t border-zinc-200/50 dark:border-white/[0.08] bg-background overflow-hidden">
      <GridBackground className="!absolute inset-0 opacity-20" gridSize={40} />

      <div className="relative z-10 max-w-7xl mx-auto px-6 md:px-12 pt-16 pb-8">
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-10 mb-14">
          <div className="col-span-2 space-y-6">
            <a
              href="#hero"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className="flex items-center gap-2.5 cursor-pointer"
            >
              <div className="h-10 w-10 rounded-xl bg-background flex items-center justify-center border border-border shadow-md">
                <Zap className="w-5 h-5 text-foreground fill-foreground/10" />
              </div>
              <span className="font-bold text-lg tracking-tight text-foreground">
                Dev<span className="text-muted-foreground font-normal ml-1">Concord</span>
              </span>
            </a>

            <p className="text-muted-foreground text-sm leading-relaxed max-w-xs">
              Unified SaaS Engineering Intelligence &amp; RootCause Diagnostics Platform (ATP CS-33). Deterministic data analysis meets verified multi-agent synthesis.
            </p>
            <p className="text-xs text-muted-foreground/80 font-medium">
              Product Vision &amp; RootCause Architecture by{" "}
              <span className="text-foreground font-semibold">Nivethith Arasakumar (M2)</span> and the ATP CS-33 Team.
            </p>

            <div className="flex items-center gap-3">
              <a
                href="https://github.com/gobiraamb0413/ATP-CS33"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="ATP CS-33 GitHub Repository"
                className="h-9 px-3 rounded-full border border-zinc-200/60 dark:border-zinc-800/60 bg-muted/30 flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors"
              >
                <Github className="h-4 w-4" />
                <span>ATP-CS33 Repo</span>
              </a>
            </div>
          </div>

          {Object.entries(footerLinks).map(([title, links]) => (
            <div key={title} className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-[0.15em] text-foreground">
                {title}
              </h4>
              <ul className="space-y-2.5">
                {links.map((link) => (
                  <li key={link.label}>
                    {link.isRoute ? (
                      <Link
                        to={link.href}
                        className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2"
                      >
                        {link.label}
                      </Link>
                    ) : (
                      <a
                        href={`#${link.href}`}
                        onClick={(e) => handleLinkClick(link.href, e)}
                        className="text-sm text-muted-foreground hover:text-foreground transition-colors flex items-center gap-2 cursor-pointer"
                      >
                        {link.label}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-8 border-t border-zinc-200/50 dark:border-white/[0.08] text-xs text-muted-foreground">
          <span>© {new Date().getFullYear()} DevConcord (ATP CS-33 SDGP Team).</span>
          <div className="flex flex-wrap items-center gap-6">
            {Object.keys(legalContent).map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setLegalModalTitle(item)}
                className="hover:text-foreground transition-colors cursor-pointer text-xs"
              >
                {item}
              </button>
            ))}
          </div>
        </div>
      </div>

      {legalModalTitle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="relative w-full max-w-lg rounded-2xl border border-border bg-background p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border/40 pb-3">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-500" />
                <h3 className="text-lg font-bold text-foreground">{legalModalTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setLegalModalTitle(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {legalContent[legalModalTitle]}
            </p>
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setLegalModalTitle(null)}
                className="px-5 py-2 rounded-xl bg-foreground text-background text-xs font-semibold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};
