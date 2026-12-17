import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import {
  Zap,
  GitBranch,
  ArrowRight,
  Search,
  GripVertical,
  CheckCircle2,
  Clock,
  Database,
  Brain,
  FileText,
  Plus,
  Activity,
  TrendingUp,
  BarChart2,
  Bot,
  X,
  Upload,
} from "lucide-react";
import { Button } from "@/team/sarukan/components/ui/Button";
import { GridBackground } from "@/team/sarukan/components/ui/GridBackground";
import { PartnerLogos } from "@/team/nivethith/components/PartnerLogos";
import { scrollToSection } from "@/team/sarukan/services/scroll";
import { cn } from "@/team/sarukan/services/utils";
import { api, DemoBootstrapData } from "@/team/sarukan/services/api";

const tagColorClasses: Record<string, string> = {
  sky: "bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30",
  indigo: "bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 border-indigo-500/30",
  emerald: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30",
  purple: "bg-purple-500/15 text-purple-600 dark:text-purple-400 border-purple-500/30",
  slate: "bg-slate-500/15 text-slate-600 dark:text-slate-400 border-slate-500/30",
};

interface TaskItem {
  id: string;
  title: string;
  description: string;
  tag: { color: string; label: string };
  dueDate: string;
  branch: string;
  assignees: number;
  progress: { completed: number; total: number };
}

interface Column {
  id: string;
  title: string;
  color: string;
  tasks: TaskItem[];
}

const initialColumns: Column[] = [
  {
    id: "data-prep",
    title: "Ingest & Quality (Stages 1–3)",
    color: "slate",
    tasks: [
      {
        id: "t1",
        title: "CSV & Multi-Sheet XLSX Validation",
        description: "Parse tabular uploads, inspect sheet structure, and compute deterministic column profiles.",
        tag: { color: "sky", label: "Ingestion & Quality" },
        dueDate: "Stages 1–2",
        branch: "AG-01 / AG-02",
        assignees: 1,
        progress: { completed: 2, total: 2 },
      },
      {
        id: "t2",
        title: "Previewable Cleaning & Version Lineage",
        description: "Dry-run deduplication, trimming, case normalization, and imputation into immutable v2.",
        tag: { color: "emerald", label: "Ingestion & Quality" },
        dueDate: "Stage 3",
        branch: "AG-02",
        assignees: 1,
        progress: { completed: 3, total: 3 },
      },
    ],
  },
  {
    id: "mapping-kpis",
    title: "Mapping & KPIs (Stages 4–6)",
    color: "sky",
    tasks: [
      {
        id: "t3",
        title: "Semantic Field Mapping & Join Audit",
        description: "Validate join keys, orphan rates, and exact 1:1 / 1:N / M:N cardinality before linking tables.",
        tag: { color: "indigo", label: "Mapping & Join" },
        dueDate: "Stage 4",
        branch: "AG-03",
        assignees: 1,
        progress: { completed: 4, total: 4 },
      },
      {
        id: "t4",
        title: "KPI Variance & Driver Attribution",
        description: "Compute reproducible period shifts, segment deltas, and Pearson/Spearman driver correlations.",
        tag: { color: "sky", label: "KPI & RootCause" },
        dueDate: "Stages 5–6",
        branch: "AG-04",
        assignees: 1,
        progress: { completed: 6, total: 6 },
      },
    ],
  },
  {
    id: "explainability",
    title: "Reasoning & Critique (Stages 7–8)",
    color: "amber",
    tasks: [
      {
        id: "t5",
        title: "RootCause Hypothesis Formulation",
        description: "Formulate candidate explanations grounded strictly in deterministic EVD-* ledger records.",
        tag: { color: "purple", label: "KPI & RootCause" },
        dueDate: "Stage 7",
        branch: "AG-04",
        assignees: 1,
        progress: { completed: 7, total: 9 },
      },
      {
        id: "t6",
        title: "Evidence Self-Critique Gate",
        description: "Verify every citation ID and quoted metric figure; trigger retry or strip unverified claims.",
        tag: { color: "amber", label: "Evidence Critique" },
        dueDate: "Stage 8",
        branch: "AG-05",
        assignees: 1,
        progress: { completed: 8, total: 9 },
      },
    ],
  },
  {
    id: "executive-report",
    title: "Action Brief (Stage 9)",
    color: "emerald",
    tasks: [
      {
        id: "t7",
        title: "Business Action Brief & Exports",
        description: "Separate Measured Facts from verified interpretations, list caveats, and export MD/JSON/HTML.",
        tag: { color: "emerald", label: "Action Brief" },
        dueDate: "Stage 9",
        branch: "AG-06",
        assignees: 1,
        progress: { completed: 9, total: 9 },
      },
    ],
  },
];

const StatCounter: React.FC<{ end: number; label: string; suffix?: string }> = ({
  end,
  label,
  suffix = "",
}) => {
  const [val, setVal] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const started = useRef(false);

  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !started.current) {
          started.current = true;
          let curr = 0;
          const step = Math.max(1, end / 45);
          const timer = setInterval(() => {
            curr += step;
            if (curr >= end) {
              setVal(end);
              clearInterval(timer);
            } else {
              setVal(Math.floor(curr));
            }
          }, 16);
        }
      },
      { threshold: 0.2 }
    );
    if (ref.current) observer.observe(ref.current);
    return () => observer.disconnect();
  }, [end]);

  return (
    <div ref={ref} className="flex flex-col items-center sm:items-start">
      <div className="text-3xl md:text-4xl font-bold tracking-tighter text-foreground">
        {val.toLocaleString()}
        {suffix}
      </div>
      <div className="text-sm text-muted-foreground mt-1">{label}</div>
    </div>
  );
};

export const Hero: React.FC = () => {
  const [mounted, setMounted] = useState(false);
  const [columns, setColumns] = useState<Column[]>(initialColumns);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState("All");
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addColId, setAddColId] = useState("data-prep");
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskDesc, setNewTaskDesc] = useState("");
  const [newTaskRole, setNewTaskRole] = useState("Ingestion & Quality");
  const [selectedTask, setSelectedTask] = useState<TaskItem | null>(null);
  const [demoData, setDemoData] = useState<DemoBootstrapData | null>(null);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setMounted(true), 100);

    api
      .bootstrapDemo()
      .then((data) => {
        setDemoData(data);
      })
      .catch(() => {
        // Backend optional on static marketing landing view
      });
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!isAddModalOpen && !selectedTask) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsAddModalOpen(false);
        setSelectedTask(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isAddModalOpen, selectedTask]);

  const openAddTask = (colId: string = "data-prep") => {
    setAddColId(colId);
    setNewTaskTitle("");
    setNewTaskDesc("");
    setUploadFile(null);
    setIsAddModalOpen(true);
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;

    const roleColors: Record<string, string> = {
      "Ingestion & Quality": "sky",
      "Mapping & Join": "indigo",
      "KPI & RootCause": "purple",
      "Evidence Critique": "amber",
      "Action Brief": "emerald",
    };

    const created: TaskItem = {
      id: `task-${Date.now()}`,
      title: newTaskTitle.trim(),
      description:
        newTaskDesc.trim() ||
        "Diagnostic workflow task managed by DevConcord RootCause orchestrator.",
      tag: { color: roleColors[newTaskRole] || "sky", label: newTaskRole },
      dueDate: "Preview",
      branch: newTaskRole,
      assignees: 1,
      progress: { completed: 1, total: 9 },
    };

    setColumns((prev) =>
      prev.map((c) => (c.id === addColId ? { ...c, tasks: [created, ...c.tasks] } : c))
    );
    setIsAddModalOpen(false);

    if (uploadFile) {
      setIsUploading(true);
      setToastMessage("Uploading dataset to backend profiler...");
      try {
        await api.uploadDemoDataset(uploadFile, newTaskTitle);
        setToastMessage("Dataset uploaded & profiled. Open /workspace to inspect quality & run RootCause.");
        const fresh = await api.bootstrapDemo();
        setDemoData(fresh);
      } catch (err: any) {
        setToastMessage(`Upload notice: ${err.message || "Backend offline — use /workspace with npm run dev:full"}`);
      } finally {
        setIsUploading(false);
        setUploadFile(null);
        setTimeout(() => setToastMessage(null), 4500);
      }
    } else {
      const targetTitle = columns.find((c) => c.id === addColId)?.title || "Pipeline";
      setToastMessage(`Added interactive preview card to ${targetTitle}`);
      setTimeout(() => setToastMessage(null), 3500);
    }
  };

  const handleAdvanceTask = (taskId: string) => {
    const currentColIdx = columns.findIndex((c) => c.tasks.some((t) => t.id === taskId));
    if (currentColIdx === -1 || currentColIdx >= columns.length - 1) return;

    const targetCol = columns[currentColIdx + 1];
    let taskToMove: TaskItem | undefined;

    const updated = columns.map((col, idx) => {
      if (idx === currentColIdx) {
        taskToMove = col.tasks.find((t) => t.id === taskId);
        return { ...col, tasks: col.tasks.filter((t) => t.id !== taskId) };
      }
      return col;
    });

    if (taskToMove) {
      taskToMove = {
        ...taskToMove,
        progress: {
          completed: Math.min(taskToMove.progress.total, taskToMove.progress.completed + 1),
          total: taskToMove.progress.total,
        },
      };
      const finalCols = updated.map((col, idx) =>
        idx === currentColIdx + 1 ? { ...col, tasks: [taskToMove!, ...col.tasks] } : col
      );
      setColumns(finalCols);
      setSelectedTask(null);
      setToastMessage(`Moved preview task to ${targetCol.title}`);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  const handleDeleteTask = (taskId: string) => {
    setColumns((prev) =>
      prev.map((col) => ({ ...col, tasks: col.tasks.filter((t) => t.id !== taskId) }))
    );
    setSelectedTask(null);
    setToastMessage("Task removed from interactive preview");
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleDragStart = (e: React.DragEvent, task: TaskItem) => {
    e.dataTransfer.setData("taskId", task.id);
    const col = columns.find((c) => c.tasks.some((t) => t.id === task.id));
    if (col) e.dataTransfer.setData("sourceColId", col.id);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent, targetColId: string) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData("taskId");
    const sourceColId = e.dataTransfer.getData("sourceColId");
    if (!taskId || !sourceColId || sourceColId === targetColId) return;

    let movedTask: TaskItem | undefined;
    const newCols = columns.map((col) => {
      if (col.id === sourceColId) {
        movedTask = col.tasks.find((t) => t.id === taskId);
        return { ...col, tasks: col.tasks.filter((t) => t.id !== taskId) };
      }
      return col;
    });

    if (movedTask) {
      const finalCols = newCols.map((col) => {
        if (col.id === targetColId && movedTask) {
          return { ...col, tasks: [...col.tasks, movedTask] };
        }
        return col;
      });
      setColumns(finalCols);
      const targetTitle = columns.find((c) => c.id === targetColId)?.title;
      setToastMessage(`Moved preview card to ${targetTitle}`);
      setTimeout(() => setToastMessage(null), 3000);
    }
  };

  const filteredColumns = columns.map((col) => ({
    ...col,
    tasks: col.tasks.filter((t) => {
      const matchSearch =
        t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        t.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchTag = selectedTag === "All" || t.tag.label === selectedTag;
      return matchSearch && matchTag;
    }),
  }));

  const allTags = [
    "All",
    "Ingestion & Quality",
    "Mapping & Join",
    "KPI & RootCause",
    "Evidence Critique",
    "Action Brief",
  ];

  return (
    <section id="hero" className="relative w-full overflow-hidden bg-background">
      <GridBackground className="!absolute inset-0 hidden lg:block opacity-40" gridSize={40} />
      <div className="pointer-events-none absolute inset-0 flex items-start justify-center">
        <div className="h-[500px] w-[900px] rounded-full bg-foreground/[0.04] blur-[120px] -translate-y-1/2" />
      </div>

      <div className="relative z-10 mx-auto max-w-7xl px-6 md:px-12 pt-16 pb-0 md:pt-24">
        <div
          className={cn(
            "flex flex-col items-center text-center space-y-8 transition-all duration-700",
            mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
          )}
        >
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full border border-border bg-muted/60 backdrop-blur-sm text-xs font-medium text-muted-foreground">
            <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            DevConcord · Unified SaaS Engineering Intelligence &amp; RootCause Diagnostics
            <Zap className="h-3 w-3 text-amber-500" />
          </div>

          <h1 className="text-4xl sm:text-5xl md:text-6xl font-bold tracking-tighter text-balance leading-[1.08] text-foreground max-w-4xl">
            Evidence-verified{" "}
            <span className="relative whitespace-nowrap inline-block px-1">
              <svg
                aria-hidden="true"
                viewBox="0 0 418 42"
                className="absolute left-0 -bottom-2.5 w-full h-6 overflow-visible pointer-events-none"
                preserveAspectRatio="none"
              >
                <path
                  d="M6 28 C120 12, 290 10, 412 24"
                  strokeWidth="7"
                  strokeLinecap="round"
                  fill="none"
                  className="stroke-foreground/70 dark:stroke-white/80"
                />
              </svg>
              <span className="relative z-10">RootCause</span>
            </span>{" "}
            diagnostics for SaaS datasets.
          </h1>

          <p className="text-lg md:text-xl text-muted-foreground max-w-2xl leading-relaxed text-balance">
            Upload CSV and XLSX files, detect and preview data-quality fixes, link related tables safely, compute deterministic KPI variance, and generate an evidence-checked Business Action Brief through a 9-stage LangGraph pipeline.
          </p>

          <div className="flex flex-col sm:flex-row gap-4 justify-center items-center pt-2">
            <Link to="/workspace">
              <Button className="h-12 px-8 rounded-full text-base font-semibold shadow-lg shadow-primary/20 gap-2 cursor-pointer">
                <BarChart2 className="h-4 w-4" />
                Launch RootCause Studio
              </Button>
            </Link>
            <a
              href="#dashboard"
              onClick={(e) => scrollToSection("dashboard", e)}
            >
              <Button
                variant="outline"
                className="border-border text-foreground rounded-full hover:bg-muted text-base h-12 px-8 gap-2 group cursor-pointer"
              >
                Inspect 9-Stage Pipeline
                <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition-transform" />
              </Button>
            </a>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-muted-foreground pt-2">
            <span className="flex items-center gap-1.5">
              <Brain className="h-3.5 w-3.5 fill-foreground/30 text-foreground/30" /> 6 Specialized Agents
            </span>
            <span className="flex items-center gap-1.5">
              <GitBranch className="h-3.5 w-3.5" /> 9-Stage LangGraph RootCause Pipeline
            </span>
            <span className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" /> Deterministic Evidence Verification
            </span>
          </div>
        </div>

        <div
          id="dashboard"
          className={cn(
            "mt-12 transition-all duration-700 delay-300 scroll-mt-24",
            mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
          )}
        >
          <div className="relative rounded-2xl overflow-hidden shadow-2xl shadow-black/10 dark:shadow-black/40 ring-1 ring-border bg-slate-50/80 dark:bg-zinc-950/80 backdrop-blur-xl">
            <div className="h-10 bg-muted/80 backdrop-blur-sm border-b border-border flex items-center px-4 gap-3 shrink-0">
              <div className="flex gap-1.5">
                <div className="h-3 w-3 rounded-full bg-red-400/70" />
                <div className="h-3 w-3 rounded-full bg-yellow-400/70" />
                <div className="h-3 w-3 rounded-full bg-green-400/70" />
              </div>
              <div className="flex-1 flex justify-center">
                <div className="h-5 px-3 rounded bg-background/80 border border-border text-[10px] text-muted-foreground flex items-center gap-1.5 max-w-[260px]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Interactive Pipeline Preview · /workspace
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800/80 gap-3 bg-white/70 dark:bg-zinc-900/60 backdrop-blur-md">
              <div className="flex items-center gap-3">
                <div className="h-8 w-8 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shadow-md">
                  <Bot className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-extrabold text-sm tracking-tight text-zinc-900 dark:text-zinc-100">
                      DEVCONCORD
                    </span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 border border-zinc-200 dark:border-zinc-700">
                      9-stage-rootcause
                    </span>
                  </div>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    Interactive Stage Board · {columns.reduce((sum, c) => sum + c.tasks.length, 0)} stages mapped
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="relative hidden sm:block w-44 md:w-52">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-zinc-400 z-10" />
                  <input
                    type="text"
                    placeholder="Filter stages..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="h-8 pl-8 pr-3 text-xs rounded-full border border-zinc-200 dark:border-zinc-800 bg-white/80 dark:bg-zinc-900/80 text-foreground focus:outline-none focus:ring-1 focus:ring-primary w-full"
                  />
                </div>

                <div className="hidden lg:flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900/80 p-0.5 rounded-full border border-zinc-200 dark:border-zinc-800">
                  {allTags.map((tag) => (
                    <button
                      key={tag}
                      onClick={() => setSelectedTag(tag)}
                      className={cn(
                        "text-[11px] px-2.5 py-1 font-semibold rounded-full transition-colors cursor-pointer",
                        selectedTag === tag
                          ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 shadow-xs"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
                      )}
                    >
                      {tag}
                    </button>
                  ))}
                </div>

                <Button
                  size="sm"
                  onClick={() => openAddTask("data-prep")}
                  className="h-8 rounded-full px-4 text-xs font-semibold gap-1.5 shadow-sm bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 hover:bg-zinc-800 dark:hover:bg-zinc-100 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>New Task</span>
                </Button>
              </div>
            </div>

            {toastMessage && (
              <div className="bg-emerald-600 text-white text-xs px-4 py-1.5 text-center font-medium transition-all shadow-sm">
                {toastMessage}
              </div>
            )}

            <div className="flex min-h-[520px]">
              <div className="hidden lg:flex flex-col w-52 border-r border-zinc-200/80 dark:border-zinc-800/80 p-2.5 space-y-4 bg-white/40 dark:bg-zinc-900/30 shrink-0">
                <div className="space-y-2">
                  <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-zinc-400 dark:text-zinc-500 px-2">
                    Pipeline Architecture
                  </span>
                  <div className="space-y-1">
                    <div className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800/60 text-zinc-900 dark:text-zinc-100 font-medium text-xs border border-zinc-300/80 dark:border-zinc-700/60">
                      <span className="flex items-center gap-2">
                        <GitBranch className="h-3.5 w-3.5 text-zinc-700 dark:text-zinc-300" />
                        <span>Active Agents</span>
                      </span>
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-900 dark:bg-white text-white dark:text-zinc-950">
                        6
                      </span>
                    </div>

                    <div className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 text-xs">
                      <span className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5" />
                        <span>Pipeline Stages</span>
                      </span>
                      <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                        9 Explicit
                      </span>
                    </div>

                    <div className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 text-xs">
                      <span className="flex items-center gap-2">
                        <Database className="h-3.5 w-3.5" />
                        <span>Active Data</span>
                      </span>
                      <span className="text-[10px] font-mono">
                        {demoData?.metadata?.row_count
                          ? `${demoData.metadata.row_count} rows`
                          : "CSV / XLSX"}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-3 border-t border-zinc-200/80 dark:border-zinc-800/80">
                  <span className="text-[10px] font-mono uppercase tracking-wider font-bold text-zinc-400 dark:text-zinc-500 px-2">
                    Quality &amp; Verification
                  </span>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 text-xs">
                      <span className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                        <span>Quality Score</span>
                      </span>
                      <span className="text-[10px] font-mono font-bold text-foreground">
                        {demoData?.metadata?.quality?.qualityScore != null
                          ? `${demoData.metadata.quality.qualityScore}%`
                          : "Profiled"}
                      </span>
                    </div>

                    <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 text-xs">
                      <span className="flex items-center gap-2">
                        <TrendingUp className="h-3.5 w-3.5 text-amber-500" />
                        <span>Verification</span>
                      </span>
                      <span className="text-[10px] font-mono font-bold text-foreground">
                        Stage 8 Gate
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-auto pt-4 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2">
                  <Link
                    to="/workspace"
                    className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs transition-colors flex items-center justify-center gap-1.5"
                  >
                    <Activity className="h-3.5 w-3.5" />
                    <span>Open Live Studio</span>
                  </Link>
                  <Link
                    to="/dashboard"
                    className="w-full py-2 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/60 text-zinc-800 dark:text-zinc-200 font-semibold text-xs hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors flex items-center justify-center gap-1.5"
                  >
                    <span>Team Telemetry Demo</span>
                  </Link>
                </div>
              </div>

              <div className="flex-1 p-3 overflow-x-auto">
                <div className="flex gap-3 min-w-full pb-2">
                  {filteredColumns.map((column) => (
                    <div
                      key={column.id}
                      onDragOver={handleDragOver}
                      onDrop={(e) => handleDrop(e, column.id)}
                      className="flex-1 min-w-[210px] sm:min-w-[230px] max-w-[270px] flex flex-col rounded-2xl border p-2.5 transition-colors bg-zinc-100/60 dark:bg-zinc-900/40 border-zinc-200/80 dark:border-zinc-800/60"
                    >
                      <div className="flex items-center justify-between pb-3 mb-3 border-b border-zinc-200/80 dark:border-zinc-800/80 px-1">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xs font-bold tracking-tight text-zinc-800 dark:text-zinc-200 uppercase">
                            {column.title}
                          </h3>
                          <span className="flex items-center justify-center text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-300 dark:border-zinc-700">
                            {column.tasks.length}
                          </span>
                        </div>
                        <button
                          onClick={() => openAddTask(column.id)}
                          className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                          title={`Add task to ${column.title}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[540px] pr-1 scrollbar-thin">
                        {column.tasks.map((task) => {
                          const pct = Math.round((task.progress.completed / task.progress.total) * 100);

                          return (
                            <div
                              key={task.id}
                              draggable
                              onDragStart={(e) => handleDragStart(e, task)}
                              onClick={() => setSelectedTask(task)}
                              className="group relative rounded-xl border border-zinc-200/90 dark:border-zinc-800/80 bg-white/90 dark:bg-zinc-900/80 p-3.5 shadow-sm transition-all cursor-pointer active:cursor-grabbing hover:border-zinc-400 dark:hover:border-zinc-700 hover:-translate-y-0.5"
                            >
                              <div className="flex items-center justify-between mb-2">
                                <span
                                  className={cn(
                                    "text-[10px] font-semibold px-2 py-0.5 rounded-full border",
                                    tagColorClasses[task.tag.color] || tagColorClasses.sky
                                  )}
                                >
                                  {task.tag.label}
                                </span>
                                <GripVertical className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-300 transition-colors cursor-grab" />
                              </div>

                              <h4 className="text-xs font-bold text-zinc-900 dark:text-zinc-100 tracking-tight leading-snug mb-1 line-clamp-1">
                                {task.title}
                              </h4>

                              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed mb-3">
                                {task.description}
                              </p>

                              <div className="flex items-center gap-1.5 text-[10px] font-mono text-zinc-600 dark:text-zinc-400 mb-3 bg-zinc-100 dark:bg-zinc-800/60 px-2 py-0.5 rounded border border-zinc-200 dark:border-zinc-700/60 w-fit">
                                <GitBranch className="h-3 w-3 text-zinc-500 dark:text-zinc-400" />
                                <span>{task.branch}</span>
                              </div>

                              <div className="pt-2.5 border-t border-zinc-200/80 dark:border-zinc-800/80 space-y-2">
                                <div className="space-y-1">
                                  <div className="flex justify-between items-center text-[10px]">
                                    <span className="font-mono text-zinc-500 dark:text-zinc-400">
                                      Stage progress
                                    </span>
                                    <span className="font-bold text-zinc-800 dark:text-zinc-200">{pct}%</span>
                                  </div>
                                  <div className="w-full bg-zinc-200 dark:bg-zinc-800 rounded-full h-1 overflow-hidden">
                                    <div
                                      className={cn(
                                        "h-full rounded-full transition-all duration-500",
                                        pct === 100 ? "bg-emerald-500" : "bg-indigo-500 dark:bg-indigo-400"
                                      )}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between pt-1">
                                  <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                                    LangGraph Node
                                  </span>
                                  <span className="text-[10px] font-mono text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                                    <Clock className="h-2.5 w-2.5 text-zinc-400" />
                                    {task.dueDate}
                                  </span>
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        {column.tasks.length === 0 && (
                          <div className="flex flex-col items-center justify-center py-10 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800 text-center text-zinc-400 text-xs gap-1.5 opacity-60">
                            <span>Drop stage cards here</span>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="absolute bottom-0 left-0 right-0 h-16 bg-gradient-to-t from-background to-transparent pointer-events-none" />
          </div>
        </div>

        <div className="py-12">
          <p className="text-center text-xs font-medium text-muted-foreground uppercase tracking-[0.2em] mb-8">
            Core Engineering &amp; AI Orchestration Stack
          </p>
          <PartnerLogos />
        </div>

        <div
          className={cn(
            "pt-8 pb-16 grid grid-cols-2 md:grid-cols-4 gap-8 transition-all duration-700 delay-500 border-t border-border/60",
            mounted ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"
          )}
        >
          <StatCounter end={6} suffix="" label="Specialized RootCause Agents" />
          <StatCounter end={9} suffix="-Stage" label="LangGraph Diagnostic Pipeline" />
          <StatCounter end={2} suffix=" Formats" label="CSV & Multi-Sheet XLSX Support" />
          <StatCounter end={100} suffix="%" label="Deterministic KPI Math" />
        </div>
      </div>

      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-5 text-foreground">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center">
                  <Bot className="h-4 w-4" />
                </div>
                <h3 className="font-bold text-base">Add Preview Task / Upload CSV</h3>
              </div>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Task Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g., Audit Q4 Churn Drivers"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50 text-foreground"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g., Join billing CSV with usage XLSX and compute period variance"
                  value={newTaskDesc}
                  onChange={(e) => setNewTaskDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50 text-foreground resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Pipeline Column
                  </label>
                  <select
                    value={addColId}
                    onChange={(e) => setAddColId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50 text-foreground"
                  >
                    {columns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Agent Scope
                  </label>
                  <select
                    value={newTaskRole}
                    onChange={(e) => setNewTaskRole(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary/50 text-foreground"
                  >
                    <option value="Ingestion & Quality">Ingestion &amp; Quality</option>
                    <option value="Mapping & Join">Mapping &amp; Join</option>
                    <option value="KPI & RootCause">KPI &amp; RootCause</option>
                    <option value="Evidence Critique">Evidence Critique</option>
                    <option value="Action Brief">Action Brief</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Upload className="h-3 w-3" />
                  <span>Attach Custom Dataset (Optional .CSV / .XLSX)</span>
                </label>
                <input
                  type="file"
                  accept=".csv,.xlsx"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-muted-foreground file:mr-2.5 file:py-1 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-zinc-900 dark:file:bg-white file:text-white dark:file:text-zinc-950 hover:file:opacity-90 cursor-pointer"
                />
              </div>

              <div className="flex gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsAddModalOpen(false)}
                  className="flex-1 rounded-xl cursor-pointer"
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isUploading} className="flex-1 rounded-xl cursor-pointer">
                  {isUploading ? "Uploading..." : "Add to Preview"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-5 text-foreground">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div className="space-y-1">
                <span
                  className={cn(
                    "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border",
                    tagColorClasses[selectedTask.tag.color] || tagColorClasses.sky
                  )}
                >
                  {selectedTask.tag.label}
                </span>
                <h3 className="font-bold text-lg leading-snug">{selectedTask.title}</h3>
              </div>
              <button
                onClick={() => setSelectedTask(null)}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm text-muted-foreground leading-relaxed">
              {selectedTask.description}
            </p>

            <div className="rounded-xl border border-border bg-muted/40 p-3.5 space-y-2.5 font-mono text-xs">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <GitBranch className="h-3 w-3" />
                  {selectedTask.branch}
                </span>
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-bold">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  LangGraph Stage
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span>Pipeline Position</span>
                  <span className="font-bold">
                    {Math.round((selectedTask.progress.completed / selectedTask.progress.total) * 100)}%
                  </span>
                </div>
                <div className="w-full bg-border rounded-full h-1.5 overflow-hidden">
                  <div
                    className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.round((selectedTask.progress.completed / selectedTask.progress.total) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleDeleteTask(selectedTask.id)}
                  className="text-xs text-destructive hover:underline font-medium px-2 py-1 cursor-pointer"
                >
                  Remove card
                </button>
                <Link
                  to="/workspace"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-xl border border-border bg-muted/70 hover:bg-muted text-foreground transition-colors cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Run in Studio</span>
                </Link>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedTask(null)}
                  className="rounded-xl cursor-pointer"
                >
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleAdvanceTask(selectedTask.id)}
                  className="rounded-xl cursor-pointer gap-1.5"
                >
                  <span>Advance Stage</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
