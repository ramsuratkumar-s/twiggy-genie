import { useEffect, useSyncExternalStore } from "react";
import { LOCALES, LOCALE_NAMES, MESSAGES, isLocale, type Locale } from "@/lib/twiggy/i18n";

// The one selected language, remembered on this device. The server renders English.
const KEY = "twiggy.locale";
const listeners = new Set<() => void>();
let current: Locale | undefined;

function read(): Locale {
  if (!current) {
    try {
      const saved = window.localStorage.getItem(KEY);
      current = isLocale(saved) ? saved : "en";
    } catch {
      current = "en";
    }
  }
  return current;
}

function setLocale(next: Locale) {
  current = next;
  try {
    window.localStorage.setItem(KEY, next);
  } catch {
    // storage blocked: the choice lasts until the page is closed
  }
  listeners.forEach((notify) => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

export function useLocale() {
  const locale = useSyncExternalStore(subscribe, read, (): Locale => "en");
  return { locale, m: MESSAGES[locale] };
}

export function LanguageSelect() {
  const { locale, m } = useLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return (
    <select
      aria-label={m.language}
      data-testid="language-select"
      value={locale}
      onChange={(e) => isLocale(e.target.value) && setLocale(e.target.value)}
      className="h-9 shrink-0 rounded-full border border-input bg-card px-2 text-xs font-semibold text-foreground"
    >
      {LOCALES.map((l) => (
        <option key={l} value={l}>
          {LOCALE_NAMES[l]}
        </option>
      ))}
    </select>
  );
}
