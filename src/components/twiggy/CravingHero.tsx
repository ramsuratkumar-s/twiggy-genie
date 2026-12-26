import { Soup } from "lucide-react";
import { useLocale } from "./LanguageSelect";

/** The invitation at the top of the home screen; each starter is sent to Genie. */
export function CravingHero({ onPick }: { onPick: (text: string) => void }) {
  const { m } = useLocale();
  return (
    <section aria-labelledby="craving-title" className="mb-6 rounded-3xl border border-border bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-primary">
          <Soup className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-primary">{m.eyebrow}</p>
          <h1 id="craving-title" className="mt-1 text-2xl font-semibold leading-tight sm:text-3xl">
            {m.cravingStart} <em className="text-primary">{m.cravingAccent}</em>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{m.heroHelp}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {m.starters.map((text) => (
          <button key={text} type="button" onClick={() => onPick(text)} className="rounded-full border border-border bg-background px-3 py-1.5 text-left text-xs font-medium transition hover:border-primary hover:bg-accent sm:text-sm">
            {text}
          </button>
        ))}
      </div>
    </section>
  );
}
