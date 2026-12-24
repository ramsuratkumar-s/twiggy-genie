import { Soup } from "lucide-react";

const STARTERS = ["Something spicy under ₹300", "Light Jain lunch", "Dosa for two", "Dessert under ₹150"];

/** The invitation at the top of the home screen; each starter is sent to Genie. */
export function CravingHero({ onPick }: { onPick: (text: string) => void }) {
  return (
    <section aria-labelledby="craving-title" className="mb-6 rounded-3xl border border-border bg-card p-4 shadow-card sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-accent text-primary">
          <Soup className="size-6" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-[0.65rem] font-semibold uppercase tracking-[0.18em] text-primary">Your food concierge</p>
          <h1 id="craving-title" className="mt-1 text-2xl font-semibold leading-tight sm:text-3xl">
            What are you <em className="text-primary">craving today?</em>
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Tell me your budget, tastes and timing. I’ll find a match.</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {STARTERS.map((text) => (
          <button key={text} type="button" onClick={() => onPick(text)} className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium transition hover:border-primary hover:bg-accent sm:text-sm">
            {text}
          </button>
        ))}
      </div>
    </section>
  );
}
