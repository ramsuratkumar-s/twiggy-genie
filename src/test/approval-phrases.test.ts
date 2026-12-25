import { describe, expect, it } from "vitest";

import { LOCALES, MESSAGES } from "@/lib/twiggy/i18n";
import { isExplicitApproval } from "@/lib/twiggy/rules";

// The confirmation buttons send these phrases: only the yes one may approve an order.
describe("localized confirmation phrases", () => {
  it.each(LOCALES)("%s: yes approves, no does not", (locale) => {
    expect(isExplicitApproval(MESSAGES[locale].yesPhrase)).toBe(true);
    expect(isExplicitApproval(MESSAGES[locale].noPhrase)).toBe(false);
  });

  it.each(["yes, but make it two", "haan, par do kar do", "ஆம், ஆனால் இரண்டாக மாற்று", "ஆர்டர் செய்ய வேண்டாம்"])("refuses %j", (reply) => {
    expect(isExplicitApproval(reply)).toBe(false);
  });
});
