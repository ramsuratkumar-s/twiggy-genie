import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, CircleAlert, Loader2, Mic, MicOff, Send, Sparkles, Volume2, VolumeX, Wrench } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { api, apiFetch, readEventStream } from "@/lib/twiggy/api";
import { SPEECH_LANG, localizeWarning, speechLangFor, type Messages } from "@/lib/twiggy/i18n";
import type { CartLine, OrderPreview } from "@/lib/twiggy/types";
import { cn } from "@/lib/utils";
import { rupees } from "./bits";
import { LanguageSelect, useLocale } from "./LanguageSelect";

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

function toolSummary(t: ToolView, m: Messages): { title: string; detail: string } {
  const r = obj(t.result);
  const pending = t.ok === undefined;
  if (t.ok === false) {
    const message = String(obj(r["error"])["message"] ?? m.stepDidNotWork);
    const blocked = t.name === "add_to_cart" || t.name === "place_order" || t.name === "preview_order";
    return { title: blocked ? m.blocked : m.stepFailed, detail: message };
  }
  switch (t.name) {
    case "search_restaurants": {
      const bits: string[] = [];
      const a = t.args;
      if (a["query"]) bits.push(`“${String(a["query"])}”`);
      if (a["cuisine"]) bits.push(String(a["cuisine"]));
      if (a["veg_only"]) bits.push(m.vegOnly);
      if (a["min_spice"]) bits.push(`spice ${String(a["min_spice"])}+`);
      if (a["max_spice"]) bits.push(`spice up to ${String(a["max_spice"])}`);
      if (a["max_price"]) bits.push(`up to ₹${String(a["max_price"])}`);
      if (a["max_eta_minutes"]) bits.push(`within ${String(a["max_eta_minutes"])} min`);
      if (Array.isArray(a["exclude_allergens"]) && a["exclude_allergens"].length) bits.push(`no ${a["exclude_allergens"].join(", ")}`);
      return {
        title: pending ? m.searching : m.searched(Number(r["count"] ?? 0)),
        detail: bits.join(" · ") || m.everything,
      };
    }
    case "get_menu":
      return { title: pending ? m.reading : m.readMenu(String(obj(r["restaurant"])["name"] ?? t.args["restaurant_id"])), detail: "" };
    case "add_to_cart": {
      const items = (obj(r["cart"])["items"] ?? []) as CartLine[];
      const line = items.find((i) => i.dish_id === String(t.args["dish_id"]).toUpperCase());
      const qty = Number(t.args["quantity"] ?? 1);
      if (pending) return { title: m.updatingCart, detail: "" };
      if (!line) return { title: m.removedDish, detail: m.cartNow(rupees(Number(obj(r["cart"])["total"] ?? 0))) };
      return {
        title: t.args["mode"] === "set" ? m.setQty(line.name, line.quantity) : m.added(qty, line.name),
        detail: m.cartNow(rupees(Number(obj(r["cart"])["total"] ?? 0))),
      };
    }
    case "view_cart":
      return { title: pending ? m.checkingCart : m.checkedCart, detail: "" };
    case "preview_order":
      return { title: pending ? m.preparingBill : m.preparedBill(rupees(Number(r["total"] ?? 0))), detail: pending ? "" : m.arrivesIn(String(r["eta_minutes"])) };
    case "place_order":
      return { title: pending ? m.placing : m.placed(String(obj(r["order"])["order_id"] ?? "")), detail: "" };
    case "track_order":
      return { title: pending ? m.checkingOrder : m.checkedOrder(String(obj(r["order"])["order_id"] ?? "")), detail: pending ? "" : (m.status[String(obj(r["order"])["status"])] ?? "") };
    case "cancel_order":
      return { title: pending ? m.cancelling : m.cancelledOrder(String(obj(r["order"])["order_id"] ?? "")), detail: "" };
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
  const { m } = useLocale();
  const { title, detail } = toolSummary(tool, m);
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
          {m.tool}: <code className="font-mono text-foreground">{tool.name}</code>
          {tool.ms !== undefined && <span className="font-normal"> · {tool.ms} ms</span>}
        </p>
        <p className="mt-1.5 font-semibold text-muted-foreground">{m.askedFor}</p>
        <pre className="mt-0.5 max-h-32 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-card p-2 font-mono text-[0.68rem] leading-snug">{readable(tool.args)}</pre>
        {tool.result !== undefined && (
          <>
            <p className="mt-1.5 font-semibold text-muted-foreground">{m.gotBack}</p>
            <pre className="mt-0.5 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-card p-2 font-mono text-[0.68rem] leading-snug">{readable(tool.result)}</pre>
          </>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}

function PreviewCard({ preview, live, onYes, onNo }: { preview: OrderPreview; live: boolean; onYes: () => void; onNo: () => void }) {
  const { m } = useLocale();
  return (

    <div className="rounded-2xl border border-primary/30 bg-card p-3 shadow-card">
      <p className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-primary">{m.previewTitle(preview.restaurant.name)}</p>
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
        <span className="text-xs text-muted-foreground">{m.totalAbout(preview.eta_minutes)}</span>
        <span className="font-display text-xl font-semibold">{rupees(preview.total)}</span>
      </div>
      {preview.warnings.map((w) => (
        <p key={w} className="mt-1 text-xs text-chili">
          {localizeWarning(m, w)}
        </p>
      ))}
      {live && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Button size="sm" variant="outline" className="rounded-full" onClick={onNo}>
            {m.notNow}
          </Button>
          <Button size="sm" className="rounded-full bg-saffron font-semibold" onClick={onYes}>
            {m.yesPhrase}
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
  onerror: ((event: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
}

type VoiceNotice = "reviewTranscript" | "voiceUnsupported" | "micBlocked" | "noMic" | "noSpeech" | "voiceFailed" | "ttsUnsupported" | "ttsNoVoice" | "ttsFailed";

const VOICE_ERRORS: Record<string, VoiceNotice> = { "not-allowed": "micBlocked", "service-not-allowed": "micBlocked", "audio-capture": "noMic", "no-speech": "noSpeech" };

export function GeniePanel({ notes, outbox, hasCart, hasUsuals }: Props) {
  const queryClient = useQueryClient();
  const { locale, m } = useLocale();
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const [notice, setNotice] = useState<VoiceNotice | null>(null);
  const speakRef = useRef(false);
  speakRef.current = speak;
  const recognition = useRef<RecognitionLike | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const busyRef = useRef(false);
  const seenNotes = useRef(new Set<string>());
  const lastOutbox = useRef(0);

  useEffect(() => {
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

  /** Drops a running recognition so a late result cannot refill the box or keep the mic open. */
  const dropMic = useCallback(() => {
    const rec = recognition.current;
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.stop();
    recognition.current = null;
    setListening(false);
  }, []);

  const say = useCallback(
    (text: string) => {
      if (!("speechSynthesis" in window)) return setNotice("ttsUnsupported");
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text.replace(/\*\*/g, ""));
      utterance.lang = speechLangFor(text, locale);
      const voices = synth.getVoices();
      const wanted = utterance.lang.slice(0, 2);
      const voice = voices.find((v) => v.lang.replace("_", "-") === utterance.lang) ?? voices.find((v) => v.lang.startsWith(wanted));
      if (voice) utterance.voice = voice;
      else if (voices.length > 0) setNotice("ttsNoVoice");
      utterance.onerror = (e) => {
        if (e.error !== "interrupted" && e.error !== "canceled") setNotice("ttsFailed");
      };
      synth.speak(utterance);
    },
    [locale],
  );

  // A change of language or leaving the screen ends any listening and speaking.
  useEffect(
    () => () => {
      dropMic();
      window.speechSynthesis?.cancel();
    },
    [locale, dropMic],
  );

  function toggleSpeak() {
    const next = !speak;
    setSpeak(next);
    setNotice(null);
    // Speaking from the click itself unlocks audio on phones and doubles as a sound check.
    if (next) say(m.speakingOn);
    else window.speechSynthesis?.cancel();
  }

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      const words = m;
      if (!text || busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      dropMic();
      setNotice(null);
      setDraft("");
      const replyId = `a${Date.now()}`;
      setMessages((current) => [...current, { id: `u${Date.now()}`, role: "user", text, tools: [] }, { id: replyId, role: "assistant", text: "", tools: [], streaming: true }]);
      const patch = (fn: (m: Message) => Message) => setMessages((current) => current.map((m) => (m.id === replyId ? fn(m) : m)));
      try {
        const response = await apiFetch("/api/chat", { method: "POST", body: JSON.stringify({ message: text, locale }) });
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
            if (speakRef.current) say(event.text ?? "");
          } else if (event.type === "error") {
            patch((m) => ({ ...m, streaming: false, failed: true, text: m.tools.some((t) => t.ok && t.name === "place_order") ? words.placedProblem : words.genieProblem }));
          }
        });
        patch((m) => (m.streaming ? { ...m, streaming: false } : m));
      } catch {
        patch((m) => ({ ...m, streaming: false, failed: true, text: words.unreachable }));
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [queryClient, say, dropMic, locale, m],
  );

  useEffect(() => {
    if (outbox && outbox.id !== lastOutbox.current) {
      lastOutbox.current = outbox.id;
      // Mid-reply, keep the request in the message box instead of dropping it.
      if (busyRef.current) setDraft(outbox.text);
      else void send(outbox.text);
    }
  }, [outbox, send]);

  // Speech only fills the message box. The user reviews it and presses Send; a transcript
  // is never sent, and never counts as consent, on its own.
  function toggleMic() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w["SpeechRecognition"] ?? w["webkitSpeechRecognition"]) as (new () => RecognitionLike) | undefined;
    if (!Ctor) return setNotice("voiceUnsupported");
    window.speechSynthesis?.cancel();
    setNotice(null);
    const rec = new Ctor();
    rec.lang = SPEECH_LANG[locale];
    rec.interimResults = true;
    rec.onresult = (event) => {
      const heard = Array.from(event.results, (r) => r[0]?.transcript ?? "").join("").trim();
      if (!heard) return;
      setDraft(heard);
      setNotice("reviewTranscript");
    };
    rec.onend = () => setListening(false);
    rec.onerror = (event) => {
      setListening(false);
      if (event.error !== "aborted") setNotice(VOICE_ERRORS[event.error ?? ""] ?? "voiceFailed");
    };
    recognition.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setNotice("voiceFailed");
    }
  }

  async function reset() {
    await api("/api/chat", { method: "DELETE" }).catch(() => undefined);
    setMessages([]);
  }

  const lastId = messages[messages.length - 1]?.id;
  const followUps = [...(hasCart ? [m.makeTwo] : []), ...(hasUsuals ? [m.orderUsual] : [])];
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
            <p className="truncate text-xs text-ink-foreground/70">{m.asksFirst}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <LanguageSelect />
          <button type="button" onClick={toggleSpeak} aria-pressed={speak} aria-label={speak ? m.stopReading : m.readAloud} title={speak ? m.stopReading : m.readAloud} className="flex size-8 items-center justify-center rounded-full hover:bg-ink-foreground/10">
            {speak ? <Volume2 className="size-4" /> : <VolumeX className="size-4 opacity-60" />}
          </button>
          {messages.length > 0 && (
            <button type="button" onClick={() => void reset()} disabled={busy} className="h-8 rounded-full px-2 text-xs font-semibold hover:bg-ink-foreground/10 disabled:opacity-50">
              {m.newChat}
            </button>
          )}
        </div>
      </header>

      <div ref={scroller} data-testid="genie-messages" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="px-1 pt-1">
            <p className="font-display text-xl font-semibold leading-tight">{m.hello}</p>
            <p className="mt-1 text-sm text-muted-foreground">{m.chatIntro}</p>
            <div className="mt-3">{chips([...m.suggestions, ...followUps])}</div>
          </div>
        )}
        {messages.map((msg, index) => {
          if (msg.role === "note") {
            return (
              <p key={msg.id} className="mx-auto w-fit max-w-full rounded-full bg-accent px-3 py-1 text-center text-xs font-medium text-accent-foreground">
                {msg.text}
              </p>
            );
          }
          if (msg.role === "user") {
            return (
              <div key={msg.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">
                {msg.text}
              </div>
            );
          }
          const previews = msg.tools.filter((t) => t.ok && t.name === "preview_order");
          const preview = previews[previews.length - 1]?.result as OrderPreview | undefined;
          const placed = msg.tools.some((t) => t.ok && t.name === "place_order");
          // The server asked for a second yes: offer it for the preview shown just before.
          const asked = msg.tools.find((t) => !t.ok && t.name === "place_order" && obj(obj(t.result)["error"])["code"] === "SECOND_APPROVAL_REQUIRED");
          const earlier = asked
            ? (messages
                .slice(0, index)
                .flatMap((x) => x.tools)
                .filter((t) => t.ok && t.name === "preview_order")
                .map((t) => t.result as OrderPreview)
                .find((p) => p.confirmation_id === asked.args["confirmation_id"]))
            : undefined;
          return (
            <div key={msg.id} className="max-w-[94%] space-y-1.5">
              {msg.tools.map((t) => (
                <ToolCall key={t.id} tool={t} />
              ))}
              {(msg.text || msg.streaming) && (
                <div className={cn("w-fit max-w-full space-y-1 rounded-2xl rounded-bl-md bg-secondary px-3.5 py-2 text-sm text-secondary-foreground", msg.failed && "bg-chili/10 text-chili")}>
                  {msg.text ? (
                    <RichText text={msg.text} />
                  ) : (
                    <span className="flex gap-1 py-1.5" aria-label={m.thinking}>
                      {[0, 1, 2].map((i) => (
                        <span key={i} className="genie-dot size-1.5 rounded-full bg-primary" style={{ animationDelay: `${i * 0.15}s` }} />
                      ))}
                    </span>
                  )}
                </div>
              )}
              {preview && !placed && !msg.streaming && (
                <PreviewCard preview={preview} live={msg.id === lastId && !busy} onYes={() => void send(m.yesPhrase)} onNo={() => void send(m.noPhrase)} />
              )}
              {earlier && msg.id === lastId && !busy && !msg.streaming && (
                <div className="rounded-2xl border border-primary/30 bg-card p-3 shadow-card">
                  <p className="text-xs font-medium">{m.secondAsk(rupees(earlier.total))}</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <Button size="sm" variant="outline" className="rounded-full" onClick={() => void send(m.noPhrase)}>
                      {m.notNow}
                    </Button>
                    <Button size="sm" className="h-auto min-h-8 whitespace-normal rounded-full bg-saffron font-semibold" onClick={() => void send(m.yesPhrase)}>
                      {m.yesPhrase}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="border-t border-border p-2.5">
        {!busy && messages.length > 0 && hasCart && <div className="mb-2">{chips(followUps)}</div>}
        {notice && (
          <p role="status" data-testid="voice-notice" className="mb-1.5 px-1 text-xs text-muted-foreground">
            {m[notice]}
          </p>
        )}
        <form
          className="flex items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          <Button type="button" size="icon" variant={listening ? "default" : "outline"} onClick={toggleMic} aria-label={listening ? m.stopListening : m.speakOrder} title={listening ? m.stopListening : m.speakOrder} className={cn("size-10 shrink-0 rounded-full", listening && "animate-pulse bg-chili hover:bg-chili")}>
            {listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
          </Button>
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={listening ? m.listening : m.placeholder}
            aria-label={m.messageLabel}
            maxLength={1000}
            className="h-10 min-w-0 flex-1 rounded-full border border-input bg-background px-4 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button type="submit" size="icon" disabled={busy || draft.trim() === ""} aria-label={m.send} className="size-10 shrink-0 rounded-full bg-saffron">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </Button>
        </form>
      </div>
    </section>
  );
}
