import React, { useState, useEffect } from "react";
import {
  Bot,
  X,
  Send,
  Copy,
  Check,
  Loader2,
  AlertCircle
} from "lucide-react";
import type { HealthResponse } from "@shared/contracts";
import { Button } from "@/team/sarukan/components/ui/Button";
import { StartupScenario } from "@/team/sarukan/services/StartupTelemetrySample";
import { cn } from "@/team/sarukan/services/utils";
import { workspaceApi, ApiClientError } from "@/team/nivethith/services/apiClient";

interface AgentCopilotDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  scenario: StartupScenario;
  activeDatasetId?: string;
  activeDatasetName?: string;
  activeRunId?: string;
  activeBriefId?: string;
  aiProvider?: HealthResponse["aiProvider"];
}

interface Message {
  id: string;
  sender: "user" | "copilot";
  timestamp: string;
  text: string;
  metaLabel?: string;
  isError?: boolean;
  codeSnippet?: {
    lang: string;
    code: string;
  };
}

export const AgentCopilotDrawer: React.FC<AgentCopilotDrawerProps> = ({
  isOpen,
  onClose,
  scenario,
  activeDatasetId,
  activeDatasetName,
  activeRunId,
  activeBriefId,
  aiProvider,
}) => {
  const initialGreeting = activeDatasetName
    ? `Connected to live backend dataset '${activeDatasetName}'${activeRunId ? ` (Run ${activeRunId})` : ""}. Ask a question grounded in your verified Evidence Ledger.`
    : `Shared DevConcord Copilot ready. Upload a dataset or run a RootCause investigation in /workspace for evidence-backed answers (current view: ${scenario.datasetName} preview).`;

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "msg-1",
      sender: "copilot",
      timestamp: "Ready",
      text: initialGreeting,
    }
  ]);

  const [inputText, setInputText] = useState<string>("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  useEffect(() => {
    setMessages([
      {
        id: "msg-1",
        sender: "copilot",
        timestamp: "Ready",
        text: initialGreeting,
      },
    ]);
  }, [initialGreeting]);

  if (!isOpen) return null;

  const handleSend = async (textToSend?: string) => {
    const q = (textToSend || inputText).trim();
    if (!q || isLoading) return;

    const userMsg: Message = {
      id: "u-" + Date.now(),
      sender: "user",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      text: q,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setIsLoading(true);

    try {
      const response = await workspaceApi.askAiCopilot({
        question: q,
        datasetId: activeDatasetId,
        runId: activeRunId,
        briefId: activeBriefId,
        contextSurface: "dashboard_copilot",
      });

      const evdCount = response.groundedIn.evidenceIds.length;
      const modeBadge =
        response.providerMode === "deterministic_fallback"
          ? "Deterministic Grounding"
          : `${response.providerMode} (${response.modelUsed})`;

      setMessages((prev) => [
        ...prev,
        {
          id: "c-" + Date.now(),
          sender: "copilot",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          text: response.reply,
          metaLabel: `${modeBadge} · ${evdCount} EVD refs`,
        },
      ]);
    } catch (err) {
      const errMessage =
        err instanceof ApiClientError
          ? err.message
          : "Cannot reach backend shared AI service (/api/v1/ai/copilot).";

      setMessages((prev) => [
        ...prev,
        {
          id: "c-" + Date.now(),
          sender: "copilot",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          text: `Shared AI service error: ${errMessage}`,
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCopy = (id: string, code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[460px] bg-background border-l border-border shadow-2xl flex flex-col animate-in slide-in-from-right duration-300">
      <div className="p-4 border-b border-border flex items-center justify-between bg-muted/30">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-foreground">
              DevConcord Shared AI Copilot
            </h3>
            <span className="text-[10px] text-muted-foreground flex items-center gap-1 font-mono">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {aiProvider?.configured ? `${aiProvider.provider} (${aiProvider.model})` : "Grounded Deterministic Mode"}
            </span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="p-3 border-b border-border/60 bg-muted/15 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
        <button
          onClick={() => handleSend("Summarize the verified key findings and EVD citations")}
          className="px-2.5 py-1 rounded-full bg-background border border-border hover:border-foreground/30 text-[11px] whitespace-nowrap text-muted-foreground hover:text-foreground transition-all cursor-pointer"
        >
          Summarize EVD Findings
        </button>
        <button
          onClick={() => handleSend("What actions are prioritised in the latest Business Action Brief?")}
          className="px-2.5 py-1 rounded-full bg-background border border-border hover:border-foreground/30 text-[11px] whitespace-nowrap text-muted-foreground hover:text-foreground transition-all cursor-pointer"
        >
          Prioritised Actions
        </button>
        <button
          onClick={() => handleSend("What datasets and quality status are currently loaded?")}
          className="px-2.5 py-1 rounded-full bg-background border border-border hover:border-foreground/30 text-[11px] whitespace-nowrap text-muted-foreground hover:text-foreground transition-all cursor-pointer"
        >
          Dataset Status
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {messages.map((m) => (
          <div
            key={m.id}
            className={cn(
              "flex flex-col space-y-1.5 max-w-[90%]",
              m.sender === "user" ? "ml-auto items-end" : "mr-auto items-start"
            )}
          >
            <div className="text-[10px] text-muted-foreground font-mono flex items-center gap-1.5">
              <span>{m.sender === "user" ? "You" : "DevConcord Copilot"} · {m.timestamp}</span>
              {m.metaLabel && (
                <span className="px-1.5 py-0.2 rounded bg-muted border border-border/60 text-[9px]">
                  {m.metaLabel}
                </span>
              )}
            </div>

            <div
              className={cn(
                "p-3 rounded-2xl leading-relaxed",
                m.sender === "user"
                  ? "bg-foreground text-background font-medium rounded-tr-none"
                  : m.isError
                    ? "bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 rounded-tl-none whitespace-pre-wrap"
                    : "bg-muted/50 border border-border text-foreground rounded-tl-none whitespace-pre-wrap"
              )}
            >
              {m.isError && <AlertCircle className="h-3.5 w-3.5 inline mr-1.5 mb-0.5" />}
              {m.text}

              {m.codeSnippet && (
                <div className="mt-2.5 rounded-lg border border-border bg-zinc-950 text-zinc-100 overflow-hidden font-mono text-[11px]">
                  <div className="px-3 py-1 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between text-[10px] text-zinc-400">
                    <span>{m.codeSnippet.lang.toUpperCase()}</span>
                    <button
                      onClick={() => handleCopy(m.id, m.codeSnippet!.code)}
                      className="flex items-center gap-1 hover:text-white transition-colors cursor-pointer"
                    >
                      {copiedId === m.id ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="p-3 overflow-x-auto text-[11px] leading-relaxed">
                    <code>{m.codeSnippet.code}</code>
                  </pre>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="p-3 border-t border-border bg-background">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            placeholder="Ask about data drift, SQL queries, or fixes..."
            className="flex-1 rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-foreground"
          />
          <Button
            type="submit"
            size="sm"
            disabled={isLoading || !inputText.trim()}
            className="h-8 w-8 p-0 rounded-xl bg-foreground text-background shrink-0 disabled:opacity-40"
          >
            {isLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
          </Button>
        </form>
      </div>
    </div>
  );
};
