import React, { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, X, CheckCircle2 } from "lucide-react";
import { Button } from "@/team/sarukan/components/ui/Button";
import { Badge } from "@/team/sarukan/components/ui/Badge";
import { cn } from "@/team/sarukan/services/utils";
import { ScrollReveal } from "@/team/sarukan/components/ui/ScrollReveal";

interface ArchitectureNote {
  id: string;
  title: string;
  summary: string;
  label: string;
  author: string;
  published: string;
  image: string;
  highlights: string[];
}

const notesData = {
  tagline: "Architecture Notes",
  heading: "Inside the DevConcord RootCause Design",
  description:
    "Explore how DevConcord separates deterministic data engineering from LangGraph multi-agent synthesis, enforces join safety, and verifies every claim before generating Business Action Briefs.",
  buttonText: "Open RootCause Studio",
  posts: [
    {
      id: "note-1",
      title: "Why Deterministic Math Must Precede Multi-Agent AI Reasoning",
      summary:
        "How separating PapaParse/ExcelJS ingestion, IQR outlier detection, and KPI variance math from LLM synthesis prevents arithmetic hallucinations.",
      label: "Architecture",
      author: "Nivethith Arasakumar (M2)",
      published: "ATP CS-33 Blueprint",
      image: "/images/blocks-feature01.png",
      highlights: [
        "All sums, means, medians, period deltas, and Pearson/Spearman correlations execute deterministically in TypeScript.",
        "Every calculation emits an immutable EVD-* record storing the formula, columns, filters, and supporting rows.",
        "Agents receive read-only evidence references rather than raw arithmetic authority.",
      ],
    },
    {
      id: "note-2",
      title: "Pre-Flight Join Validation & Controlled Data Cleaning Lineage",
      summary:
        "Preventing silent M:N cartesian explosions and irreversible data loss using dry-run cell diffs and immutable v1 -> v2 dataset versioning.",
      label: "Data Quality",
      author: "DevConcord Platform Team",
      published: "ATP CS-33 Spec",
      image: "/images/blocks-contact01.png",
      highlights: [
        "Dry-run cleaning previews show exact rows dropped and cells modified before committing a new version.",
        "Join validation checks key type compatibility, null keys, duplicate cardinality (1:1, 1:N, N:1, M:N), and whitespace mismatches.",
        "Original raw v1 data remains preserved and inspectable alongside cleaned versions.",
      ],
    },
    {
      id: "note-3",
      title: "Stage 8 Evidence Critique & Fact-vs-Inference Action Briefs",
      summary:
        "How Agent AG-05 audits every hypothesis citation and numeric value before Stage 9 compiles Markdown, JSON, and printable PDF briefs.",
      label: "Verification",
      author: "Nivethith Arasakumar (M2)",
      published: "ATP CS-33 Spec",
      image: "/images/blocks-team01.png",
      highlights: [
        "Rejects non-existent EVD-* IDs, mismatched numbers, and unsupported definitive causal claims.",
        "Conditional LangGraph edge triggers bounded retries back to Stage 7 with exact critique feedback.",
        "Final briefs clearly separate Measured Facts from AI Interpretations and disclose limitations.",
      ],
    },
  ] as ArchitectureNote[],
};

export const Blog: React.FC = () => {
  const [selectedNote, setSelectedNote] = useState<ArchitectureNote | null>(null);

  return (
    <section id="blog" className="py-20 md:py-28 bg-background px-6 md:px-12">
      <div className="max-w-7xl mx-auto">
        <ScrollReveal variant="up" duration={1100} className="flex flex-col lg:flex-row items-start justify-between gap-8 mb-14">
          <div className="space-y-4 max-w-lg">
            <Badge variant="secondary" className="rounded-full font-medium">
              {notesData.tagline}
            </Badge>
            <h2 className="text-3xl md:text-5xl font-bold tracking-tighter text-foreground leading-tight">
              {notesData.heading}
            </h2>
          </div>
          <div className="max-w-md space-y-4">
            <p className="text-muted-foreground text-base md:text-lg leading-relaxed">
              {notesData.description}
            </p>
            <Link to="/workspace">
              <Button className="rounded-full gap-2 cursor-pointer">
                <span>{notesData.buttonText}</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </ScrollReveal>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {notesData.posts.map((post, idx) => (
            <ScrollReveal
              key={post.id}
              variant="up"
              delay={idx * 140}
              duration={1050}
              className={cn("h-full", idx === 0 ? "md:col-span-2 lg:col-span-1" : "")}
            >
              <article
                onClick={() => setSelectedNote(post)}
                className="group relative flex flex-col rounded-3xl border border-border overflow-hidden bg-card hover:border-foreground/30 transition-all duration-300 hover:shadow-xl cursor-pointer select-none h-full"
              >
                <div className="aspect-video overflow-hidden bg-muted">
                  <img
                    src={post.image}
                    alt={post.title}
                    className="h-full w-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>

                <div className="flex flex-col flex-1 p-6 space-y-3">
                  <Badge variant="outline" className="w-fit text-xs border-foreground/20">
                    {post.label}
                  </Badge>

                  <h3 className="text-lg font-semibold tracking-tight text-foreground leading-snug group-hover:underline underline-offset-4">
                    {post.title}
                  </h3>

                  <p className="text-sm text-muted-foreground leading-relaxed flex-1">
                    {post.summary}
                  </p>

                  <div className="flex items-center justify-between pt-4 mt-auto border-t border-border text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-[10px] font-bold text-foreground">
                        {post.author.charAt(0)}
                      </div>
                      <span className="font-medium text-foreground">{post.author}</span>
                      <span>·</span>
                      <span>{post.published}</span>
                    </div>
                    <span className="text-foreground group-hover:underline font-semibold flex items-center gap-1">
                      Read →
                    </span>
                  </div>
                </div>
              </article>
            </ScrollReveal>
          ))}
        </div>
      </div>

      {selectedNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-3xl border border-border bg-card p-6 sm:p-8 shadow-2xl space-y-6 text-foreground">
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-2">
                <Badge variant="secondary" className="text-xs">
                  {selectedNote.label}
                </Badge>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight leading-snug">
                  {selectedNote.title}
                </h2>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{selectedNote.author}</span>
                  <span>·</span>
                  <span>{selectedNote.published}</span>
                </div>
              </div>
              <button
                onClick={() => setSelectedNote(null)}
                className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted transition-colors shrink-0 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 text-sm text-muted-foreground leading-relaxed">
              <div>
                <h4 className="font-bold text-foreground text-xs uppercase tracking-wider mb-1">
                  Overview
                </h4>
                <p>{selectedNote.summary}</p>
              </div>

              <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-2">
                <h4 className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  Implemented Design Principles
                </h4>
                <ul className="space-y-1.5 text-xs">
                  {selectedNote.highlights.map((h, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-foreground font-bold">{i + 1}.</span>
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-border">
              <Link to="/workspace" onClick={() => setSelectedNote(null)}>
                <Button variant="outline" size="sm" className="rounded-full gap-2 cursor-pointer">
                  <span>Try in RootCause Studio</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Button
                size="sm"
                onClick={() => setSelectedNote(null)}
                className="rounded-full px-6 cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
