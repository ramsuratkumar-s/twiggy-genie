import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, CircleAlert, Languages, Loader2, Mic, MicOff, Send, Sparkles, Volume2, VolumeX, Wrench } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { api, apiFetch, readEventStream } from "@/lib/twiggy/api";
import type { CartLine, OrderPreview } from "@/lib/twiggy/types";
import { cn } from "@/lib/utils";
import { rupees } from "./bits";

interface ToolView {
  id: string;
  name: string;
  args: Record<string, unknown>;
  ok?: boolean;
  result?: unknown;
  ms?: number;
}

interface Message {
  id: string;
  role: "user" | "assistant" | "note";
  text: string;
  tools: ToolView[];
  streaming?: boolean;
  failed?: boolean;
}

export interface GenieNote {
  id: string;
  text: string;
}

interface Props {
  notes: GenieNote[];
  outbox: { id: number; text: string } | null;
  hasCart: boolean;
  hasUsuals: boolean;
}

interface StoredTurn {
  user: string;
  assistant: string;
  tools: ToolView[];
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

function toolSummary(t: ToolView): { title: string; detail: string } {
  const r = obj(t.result);
  const pending = t.ok === undefined;
  if (t.ok === false) {
    const message = String(obj(r["error"])["message"] ?? "That step did not work.");
    const blocked = t.name === "add_to_cart" || t.name === "place_order" || t.name === "preview_order";
    return { title: blocked ? "Blocked by a safety rule" : "That step failed", detail: message };
  }
  switch (t.name) {
    case "search_restaurants": {
      const bits: string[] = [];
      const a = t.args;
      if (a["query"]) bits.push(`“${String(a["query"])}”`);
      if (a["cuisine"]) bits.push(String(a["cuisine"]));
      if (a["veg_only"]) bits.push("veg only");
      if (a["min_spice"]) bits.push(`spice ${String(a["min_spice"])}+`);
      if (a["max_spice"]) bits.push(`spice up to ${String(a["max_spice"])}`);
      if (a["max_price"]) bits.push(`up to ₹${String(a["max_price"])}`);
      if (a["max_eta_minutes"]) bits.push(`within ${String(a["max_eta_minutes"])} min`);
      if (Array.isArray(a["exclude_allergens"]) && a["exclude_allergens"].length) bits.push(`no ${a["exclude_allergens"].join(", ")}`);
      return {
        title: pending ? "Searching restaurants" : `Searched restaurants · ${String(r["count"] ?? 0)} found`,
        detail: bits.join(" · ") || "everything nearby",
      };
    }
    case "get_menu":
      return { title: pending ? "Reading the menu" : `Read the menu at ${String(obj(r["restaurant"])["name"] ?? t.args["restaurant_id"])}`, detail: "" };
    case "add_to_cart": {
      const items = (obj(r["cart"])["items"] ?? []) as CartLine[];
      const line = items.find((i) => i.dish_id === String(t.args["dish_id"]).toUpperCase());
      const qty = Number(t.args["quantity"] ?? 1);
      if (pending) return { title: "Updating your cart", detail: "" };
      if (!line) return { title: "Removed a dish from your cart", detail: `cart is now ${rupees(Number(obj(r["cart"])["total"] ?? 0))}` };
      return {
        title: t.args["mode"] === "set" ? `Set ${line.name} to ${line.quantity}` : `Added ${qty} × ${line.name}`,
        detail: `cart is now ${rupees(Number(obj(r["cart"])["total"] ?? 0))}`,
      };
    }
    case "view_cart":
      return { title: pending ? "Checking your cart" : "Checked your cart", detail: "" };
    case "preview_order":
      return { title: pending ? "Preparing the bill" : `Prepared the bill · ${rupees(Number(r["total"] ?? 0))}`, detail: pending ? "" : `arrives in about ${String(r["eta_minutes"])} min` };
    case "place_order":
      return { title: pending ? "Placing your order" : `Placed order ${String(obj(r["order"])["order_id"] ?? "")}`, detail: "" };
    case "track_order":
      return { title: pending ? "Checking your order" : `Checked order ${String(obj(r["order"])["order_id"] ?? "")}`, detail: pending ? "" : String(obj(r["order"])["status"] ?? "").replace(/_/g, " ").toLowerCase() };
    case "cancel_order":
      return { title: pending ? "Cancelling your order" : `Cancelled order ${String(obj(r["order"])["order_id"] ?? "")}`, detail: "" };
    default:
      return { title: t.name, detail: "" };
  }
}

/** Pretty-prints a tool payload for people; confirmation ids are masked. */
function readable(value: unknown): string {
  const text = JSON.stringify(value, (key, v: unknown) => (key === "confirmation_id" ? "•••• (kept private)" : v), 2) ?? "";
  return text.length > 2400 ? `${text.slice(0, 2400)}\n… (shortened)` : text;
}

function ToolCall({ tool }: { tool: ToolView }) {
  const { title, detail } = toolSummary(tool);
  const failed = tool.ok === false;
  return (
    <Collapsible className={cn("rounded-xl border text-xs", failed ? "border-chili/30 bg-chili/5" : "border-border bg-muted/60")}>
      <CollapsibleTrigger className="group grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2.5 py-1.5 text-left">
        {tool.ok === undefined ? (
          <Loader2 className="size-3.5 animate-spin text-primary" />
        ) : failed ? (
          <CircleAlert className="size-3.5 text-chili" />
        ) : (
          <Wrench className="size-3.5 text-muted-foreground" />
        )}
        <span className="min-w-0">
          <span className={cn("block truncate font-medium", failed && "text-chili")}>{title}</span>
          {detail && <span className={cn("block text-muted-foreground", failed ? "whitespace-normal" : "truncate")}>{detail}</span>}
        </span>
        <ChevronDown className="size-3.5 text-muted-foreground transition group-data-[state=open]:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent className="border-t border-border/70 px-2.5 py-2">
        <p className="font-semibold text-muted-foreground">
          Tool: <code className="font-mono text-foreground">{tool.name}</code>
          {tool.ms !== undefined && <span className="font-normal"> · {tool.ms} ms</span>}
        </p>
        <p className="mt-1.5 font-semibold text-muted-foreground">Asked for</p>
        <pre className="mt-0.5 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-card p-2 font-mono text-[0.68rem] leading-snug">{readable(tool.args)}</pre>
        {tool.result !== undefined && (
          <>
            <p className="mt-1.5 font-semibold text-muted-foreground">Got back</p>
            <pre className="mt-0.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-card p-2 font-mono text-[0.68rem] leading-snug">{readable(tool.result)}</pre>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function PreviewCard({ preview, live, onYes, onNo }: { preview: OrderPreview; live: boolean; onYes: () => void; onNo: () => void }) {
  return (
    <div className="rounded-2xl border border-primary/30 bg-card p-3 shadow-card">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-primary">Order preview · {preview.restaurant.name}</p>
      <ul className="mt-1.5 text-sm">
        {preview.items.map((i) => (
          <li key={i.dish_id} className="flex justify-between gap-3 py-0.5">
            <span className="min-w-0 truncate">
              {i.quantity} × {i.name}
            </span>
            <span className="shrink-0 tabular-nums">{rupees(i.line_total)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex items-baseline justify-between border-t border-border pt-1.5">
        <span className="text-xs text-muted-foreground">Total · about {preview.eta_minutes} min</span>
        <span className="font-display text-xl font-semibold">{rupees(preview.total)}</span>
      </div>
      {preview.warnings.map((w) => (
        <p key={w} className="mt-1 text-xs text-chili">
          {w}
        </p>
      ))}
      {live && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Button size="sm" variant="outline" className="rounded-full" onClick={onNo}>
            Not now
          </Button>
          <Button size="sm" className="rounded-full bg-saffron font-semibold" onClick={onYes}>
            Yes, place it
          </Button>
        </div>
      )}
    </div>
  );
}

function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <p key={i} className={cn(line.trim() === "" && "h-2")}>
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith("**") && part.endsWith("**") ? <strong key={j}>{part.slice(2, -2)}</strong> : <span key={j}>{part.replace(/^[-*] /, "• ")}</span>,
          )}
        </p>
      ))}
    </>
  );
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const SUGGESTIONS = [
  "Something spicy under ₹300 arriving in 30 minutes, no peanuts, I'm vegetarian",
  "Chicken biryani for two",
  "Something sweet under ₹150",
];

export function GeniePanel({ notes, outbox, hasCart, hasUsuals }: Props) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [hindi, setHindi] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceReady, setVoiceReady] = useState(false);
  const recognition = useRef<RecognitionLike | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const seenNotes = useRef(new Set<string>());
  const lastOutbox = useRef(0);

  useEffect(() => {
    const w = window as unknown as Record<string, unknown>;
    setVoiceReady(Boolean(w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]));
    void api<{ turns: StoredTurn[] }>("/api/chat")
      .then(({ turns }) => {
        const restored: Message[] = [];
        turns.forEach((turn, i) => {
          restored.push({ id: `h${i}u`, role: "user", text: turn.user, tools: [] });
          restored.push({ id: `h${i}a`, role: "assistant", text: turn.assistant, tools: turn.tools });
        });
        setMessages((current) => (current.length === 0 ? restored : current));
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const fresh = notes.filter((n) => !seenNotes.current.has(n.id));
    if (fresh.length === 0) return;
    fresh.forEach((n) => seenNotes.current.add(n.id));
    setMessages((current) => [...current, ...fresh.map((n) => ({ id: n.id, role: "note" as const, text: n.text, tools: [] }))]);
  }, [notes]);

  useEffect(() => {
    if (messages.length === 0) return;
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [messages]);

  const say = useCallback(
    (text: string) => {
      if (!speak || !("speechSynthesis" in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ""));
      utterance.lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : "en-IN";
      window.speechSynthesis.speak(utterance);
    },
    [speak],
  );

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setDraft("");
      const replyId = `a${Date.now()}`;
      setMessages((current) => [...current, { id: `u${Date.now()}`, role: "user", text, tools: [] }, { id: replyId, role: "assistant", text: "", tools: [], streaming: true }]);
      const patch = (fn: (m: Message) => Message) => setMessages((current) => current.map((m) => (m.id === replyId ? fn(m) : m)));
      try {
        const response = await apiFetch("/api/chat", { method: "POST", body: JSON.stringify({ message: text }) });
        if (!response.ok) throw new Error("request failed");
        await readEventStream(response, (data) => {
          const event = data as { type: string; delta?: string; id?: string; name?: string; args?: Record<string, unknown>; ok?: boolean; result?: unknown; ms?: number; text?: string; message?: string };
          if (event.type === "text" && event.delta) {
            patch((m) => ({ ...m, text: m.text + event.delta }));
          } else if (event.type === "tool_start" && event.id && event.name) {
            const tool: ToolView = { id: event.id, name: event.name, args: event.args ?? {} };
            patch((m) => ({ ...m, tools: [...m.tools, tool] }));
          } else if (event.type === "tool_result" && event.id) {
            patch((m) => ({
              ...m,
              tools: m.tools.map((t) => (t.id === event.id ? { ...t, ok: event.ok === true, result: event.result, ...(event.ms !== undefined ? { ms: event.ms } : {}) } : t)),
            }));
            if (event.name === "add_to_cart" || event.name === "place_order") void queryClient.invalidateQueries({ queryKey: ["cart"] });
            if (event.name === "place_order" || event.name === "cancel_order") {
              void queryClient.invalidateQueries({ queryKey: ["orders"] });
              void queryClient.invalidateQueries({ queryKey: ["profile"] });
            }
          } else if (event.type === "done") {
            patch((m) => ({ ...m, streaming: false, text: m.text.trim() || (event.text ?? "") }));
            say(event.text ?? "");
          } else if (event.type === "error") {
            patch((m) => ({ ...m, streaming: false, failed: true, text: event.message ?? "Genie hit a problem. Nothing was ordered." }));
          }
        });
        patch((m) => (m.streaming ? { ...m, streaming: false } : m));
      } catch {
        patch((m) => ({ ...m, streaming: false, failed: true, text: "I could not reach the kitchen just now. Nothing was ordered. Please try again." }));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [queryClient, say],
  );

  useEffect(() => {
    if (outbox && outbox.id !== lastOutbox.current) {
      lastOutbox.current = outbox.id;
      // Mid-reply, keep the request in the message box instead of dropping it.
      if (busyRef.current) setDraft(outbox.text);
      else void send(outbox.text);
    }
  }, [outbox, send]);

  function toggleMic() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as (new () => RecognitionLike) | undefined;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = hindi ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) void send(transcript);
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognition.current = rec;
    setListening(true);
    rec.start();
  }

  async function reset() {
    await api("/api/chat", { method: "DELETE" }).catch(() => undefined);
    setMessages([]);
  }

  const lastId = messages[messages.length - 1]?.id;
  const followUps = [...(hasCart ? ["Make it two"] : []), ...(hasUsuals ? ["Order my usual"] : [])];
  const chips = (list: string[]) => (
    <div className="flex flex-wrap gap-1.5">
      {list.map((s) => (
        <button key={s} type="button" onClick={() => void send(s)} className="max-w-full rounded-2xl border border-border bg-background px-3 py-1.5 text-left text-xs font-medium hover:bg-accent">
          {s}
        </button>
      ))}
    </div>
  );

  return (
    <section aria-label="Genie assistant" className="flex h-full min-h-0 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-card">
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 bg-ink px-4 py-2.5 text-ink-foreground">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-saffron text-primary-foreground">
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold leading-tight">Genie</h2>
            <p className="truncate text-xs text-ink-foreground/70">Asks before it orders. Always.</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" onClick={() => setHindi((v) => !v)} aria-pressed={hindi} aria-label={hindi ? "Voice input language: Hindi. Switch to English" : "Voice input language: English. Switch to Hindi"} title="Voice input language" className="flex h-8 items-center gap-1 rounded-full px-2 text-xs font-semibold hover:bg-ink-foreground/10">
            <Languages className="size-3.5" />
            {hindi ? "हिं" : "EN"}
          </button>
          <button type="button" onClick={() => setSpeak((v) => !v)} aria-pressed={speak} aria-label={speak ? "Turn off spoken replies" : "Read replies aloud"} className="flex size-8 items-center justify-center rounded-full hover:bg-ink-foreground/10">
            {speak ? <Volume2 className="size-4" /> : <VolumeX className="size-4 opacity-60" />}
          </button>
          {messages.length > 0 && (
            <button type="button" onClick={() => void reset()} disabled={busy} className="h-8 rounded-full px-2 text-xs font-semibold hover:bg-ink-foreground/10 disabled:opacity-50">
              New chat
            </button>
          )}
        </div>
      </header>

      <div ref={scroller} data-testid="genie-messages" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="px-1 pt-1">
            <p className="font-display text-xl font-semibold leading-tight">Hello! What are you craving today?</p>
            <p className="mt-1 text-sm text-muted-foreground">Tell me in English or Hinglish. I’ll find it, show you the bill, and wait for your yes.</p>
            <div className="mt-3">{chips([...SUGGESTIONS, ...followUps])}</div>
          </div>
        )}
        {messages.map((m) => {
          if (m.role === "note") {
            return (
              <p key={m.id} className="mx-auto w-fit max-w-full rounded-full bg-accent px-3 py-1 text-center text-xs font-medium text-accent-foreground">
                {m.text}
              </p>
            );
          }
          if (m.role === "user") {
            return (
              <div key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">
                {m.text}
              </div>
            );
          }
          const previews = m.tools.filter((t) => t.ok && t.name === "preview_order");
          const preview = previews[previews.length - 1]?.result as OrderPreview | undefined;
          const placed = m.tools.some((t) => t.ok && t.name === "place_order");
          return (
            <div key={m.id} className="max-w-[94%] space-y-1.5">
              {m.tools.map((t) => (
                <ToolCall key={t.id} tool={t} />
              ))}
              {(m.text || m.streaming) && (
                <div className={cn("w-fit max-w-full space-y-1 rounded-2xl rounded-bl-md bg-secondary px-3.5 py-2 text-sm text-secondary-foreground", m.failed && "bg-chili/10 text-chili")}>
                  {m.text ? (
                    <RichText text={m.text} />
                  ) : (
                    <span className="flex gap-1 py-1.5" aria-label="Genie is thinking">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="genie-dot size-1.5 rounded-full bg-primary" style={{ animationDelay: `${i * 0.15}s` }} />
                      ))}
                    </span>
                  )}
                </div>
              )}
              {preview && !placed && !m.streaming && (
                <PreviewCard preview={preview} live={m.id === lastId && !busy} onYes={() => void send("Yes, place it")} onNo={() => void send("No, don't place it")} />
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-border p-2.5">
        {!busy && messages.length > 0 && hasCart && <div className="mb-2">{chips(followUps)}</div>}
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          {voiceReady && (
            <Button type="button" size="icon" variant={listening ? "default" : "outline"} onClick={toggleMic} aria-label={listening ? "Stop listening" : "Speak your order"} className={cn("size-10 shrink-0 rounded-full", listening && "animate-pulse bg-chili hover:bg-chili")}>
              {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
            </Button>
          )}
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={listening ? "Listening…" : "Tell Genie what you feel like"}
            aria-label="Message Genie"
            maxLength={1000}
            className="h-10 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" size="icon" disabled={busy || draft.trim() === ""} aria-label="Send message" className="size-10 shrink-0 rounded-full bg-saffron">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </form>
      </div>
    </section>
  );
}
