import React, { useState, useEffect, useRef } from "react";
import { Bot, User, Send, Copy, Check, X, RotateCcw, Minimize2 } from "lucide-react";
import { cn } from "@/team/sarukan/services/utils";
import { api } from "@/team/sarukan/services/api";

interface ChatMessage {
  id: string;
  role: "ai" | "user";
  content: string;
  timestamp: Date;
  typing?: boolean;
}

const initialMessages: ChatMessage[] = [
  {
    id: "1",
    role: "ai",
    content: `Hi! I'm the **DevConcord Copilot**, connected to the backend workspace engine and shared AI router.\n\nAsk me about your uploaded datasets, RootCause findings, or how to inspect evidence in **/workspace**.`,
    timestamp: new Date(Date.now() - 120000),
  },
];

const promptSuggestions = [
  "What datasets are currently loaded?",
  "Summarize the latest Business Action Brief",
  "How does the 9-stage RootCause pipeline work?",
  "Explain Stage 8 evidence verification",
];

function buildOfflineNotice(query: string): string {
  return (
    `**Backend API Offline** — Could not reach \`/api/v1/demo/chat\` to inspect live workspace datasets for *"${query.slice(0, 120)}"*.\n\n` +
    `To connect the shared AI & deterministic analytics backend locally, run \`npm run dev:full\` and open **/workspace** to upload CSV/XLSX datasets and inspect verifiable EVD-* evidence.`
  );
}

const FormatMessage: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.split("\n");
  return (
    <span>
      {lines.map((line, lIdx) => {
        const parts = line.split(/\*\*(.*?)\*\*/g);
        return (
          <React.Fragment key={lIdx}>
            {lIdx > 0 && <br />}
            {parts.map((part, pIdx) =>
              pIdx % 2 === 1 ? (
                <strong key={pIdx} className="font-semibold text-foreground">
                  {part}
                </strong>
              ) : (
                part
              )
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
};

export const ChatWidget: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>(initialMessages);
  const [inputVal, setInputVal] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      inputRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    const handleOpenChat = () => {
      setIsOpen(true);
      setIsMinimized(false);
    };
    window.addEventListener("open-chat", handleOpenChat);
    return () => window.removeEventListener("open-chat", handleOpenChat);
  }, []);

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isTyping) return;

    const userMsg: ChatMessage = {
      id: Date.now().toString(),
      role: "user",
      content: trimmed,
      timestamp: new Date(),
    };

    const typingMsg: ChatMessage = {
      id: "typing",
      role: "ai",
      content: "",
      timestamp: new Date(),
      typing: true,
    };

    setMessages((prev) => [...prev, userMsg, typingMsg]);
    setInputVal("");
    setIsTyping(true);

    try {
      const res = await api.sendDemoChat(trimmed);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== "typing"),
        {
          id: (Date.now() + 1).toString(),
          role: "ai",
          content: res.reply,
          timestamp: new Date(),
        },
      ]);
    } catch {
      const reply = buildOfflineNotice(trimmed);
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== "typing"),
        {
          id: (Date.now() + 1).toString(),
          role: "ai",
          content: reply,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setIsTyping(false);
      if (!isOpen) setUnreadCount((c) => c + 1);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend(inputVal);
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    });
  };

  const handleReset = () => {
    setMessages(initialMessages);
    setInputVal("");
  };

  return (
    <>
      
      {!isOpen && (
        <button
          onClick={() => {
            setIsOpen(true);
            setUnreadCount(0);
          }}
          className="fixed bottom-6 right-6 z-50 h-14 w-14 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 shadow-2xl hover:scale-105 active:scale-95 transition-all duration-200 flex items-center justify-center p-0 cursor-pointer"
          aria-label="Open DevConcord Chat"
        >
          <Bot className="h-6 w-6" />
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-background animate-pulse">
              {unreadCount}
            </span>
          )}
        </button>
      )}

      
      {isOpen && (
        <div
          className={cn(
            "fixed bottom-6 right-6 z-50 flex flex-col w-[92vw] max-w-[390px] rounded-3xl border border-border bg-card/95 backdrop-blur-2xl shadow-2xl overflow-hidden transition-all duration-300 ease-out font-primarylw",
            isMinimized ? "h-[64px]" : "h-[620px] max-h-[85vh]"
          )}
        >
          
          <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/60 backdrop-blur-md shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="relative">
                <div className="h-8 w-8 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shadow-sm">
                  <Bot className="h-4 w-4" />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-500 border-2 border-background" />
              </div>
              <div>
                <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  DevConcord
                  <span className="px-1.5 py-0.2 rounded bg-foreground/10 text-[9px] font-semibold text-foreground">
                    Agent
                  </span>
                </div>
                <div className="text-[10px] text-muted-foreground">Online · Multi-Agent Orchestrator</div>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={handleReset}
                title="Reset conversation"
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setIsMinimized((prev) => !prev)}
                title={isMinimized ? "Expand" : "Minimize"}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors cursor-pointer"
              >
                <Minimize2 className="h-3.5 w-3.5" />
              </button>
              <button
                onClick={() => setIsOpen(false)}
                title="Close chat"
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-lg hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {!isMinimized && (
            <>
              
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                {messages.map((msg) => {
                  const isAI = msg.role === "ai";
                  const time = msg.timestamp.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

                  return (
                    <div
                      key={msg.id}
                      className={cn(
                        "group flex gap-2.5",
                        isAI ? "items-start" : "items-start flex-row-reverse"
                      )}
                    >
                      <div
                        className={cn(
                          "shrink-0 h-7 w-7 rounded-full flex items-center justify-center mt-0.5 shadow-sm",
                          isAI
                            ? "bg-zinc-900 dark:bg-white text-white dark:text-zinc-950"
                            : "bg-muted text-foreground border border-border"
                        )}
                      >
                        {isAI ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                      </div>

                      <div className={cn("relative max-w-[84%]", !isAI && "items-end flex flex-col")}>
                        <div
                          className={cn(
                            "rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-sm",
                            isAI
                              ? "bg-muted/80 text-foreground rounded-tl-xs border border-border/70"
                              : "bg-foreground text-background rounded-tr-xs font-medium"
                          )}
                        >
                          {msg.typing ? (
                            <div className="flex items-center gap-1.5 py-1 px-1">
                              {[0, 1, 2].map((dot) => (
                                <span
                                  key={dot}
                                  className="h-1.5 w-1.5 rounded-full bg-muted-foreground animate-bounce"
                                  style={{ animationDelay: `${dot * 0.15}s`, animationDuration: "0.8s" }}
                                />
                              ))}
                            </div>
                          ) : (
                            <FormatMessage content={msg.content} />
                          )}
                        </div>

                        {!msg.typing && (
                          <div
                            className={cn(
                              "flex items-center gap-2 mt-1 px-1 opacity-0 group-hover:opacity-100 transition-opacity",
                              isAI ? "flex-row" : "flex-row-reverse"
                            )}
                          >
                            <span className="text-[10px] font-mono text-muted-foreground">{time}</span>
                            {isAI && (
                              <button
                                onClick={() => copyToClipboard(msg.content, msg.id)}
                                className="text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                                title="Copy response"
                              >
                                {copiedId === msg.id ? (
                                  <Check className="h-3 w-3 text-emerald-500" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              
              <div className="px-3 py-2 border-t border-border/50 flex gap-1.5 overflow-x-auto bg-muted/20">
                {promptSuggestions.map((prompt) => (
                  <button
                    key={prompt}
                    onClick={() => handleSend(prompt)}
                    className="shrink-0 text-[11px] px-2.5 py-1 rounded-full border border-border bg-card hover:bg-muted text-foreground transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              
              <div className="p-3 border-t border-border bg-card">
                <div className="flex items-end gap-2 bg-muted/50 rounded-2xl p-2 border border-border focus-within:border-foreground/40 transition-colors">
                  <textarea
                    ref={inputRef}
                    rows={1}
                    value={inputVal}
                    onChange={(e) => setInputVal(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder="Ask DevConcord or give a prompt..."
                    className="flex-1 bg-transparent text-xs sm:text-sm text-foreground placeholder:text-muted-foreground resize-none focus:outline-none max-h-24 py-1 px-1.5"
                  />
                  <button
                    onClick={() => handleSend(inputVal)}
                    disabled={!inputVal.trim() || isTyping}
                    className="h-8 w-8 rounded-xl bg-foreground text-background flex items-center justify-center disabled:opacity-30 transition-opacity cursor-pointer shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="text-[10px] text-muted-foreground/70 text-center pt-2">
                  Press <kbd className="px-1 py-0.5 rounded bg-muted border text-[9px]">⏎</kbd> to send ·{" "}
                  <kbd className="px-1 py-0.5 rounded bg-muted border text-[9px]">⇧⏎</kbd> for new line
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </>
  );
};
