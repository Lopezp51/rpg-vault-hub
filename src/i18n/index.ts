import { en } from "./en";
import { ptBR, type TranslationKey } from "./pt-BR";

export type LanguageSetting = "auto" | "pt-BR" | "en";
export type ResolvedLanguage = "pt-BR" | "en";

export type { TranslationKey };

const DICTIONARIES: Record<ResolvedLanguage, Record<TranslationKey, string>> = {
  "pt-BR": ptBR,
  en,
};

export function resolveLanguage(
  setting: LanguageSetting,
  obsidianLocale?: string
): ResolvedLanguage {
  if (setting === "pt-BR" || setting === "en") {
    return setting;
  }
  const locale = (obsidianLocale ?? "").toLowerCase();
  if (locale.startsWith("pt")) {
    return "pt-BR";
  }
  if (locale.startsWith("en")) {
    return "en";
  }
  return "pt-BR";
}

export function t(
  lang: ResolvedLanguage,
  key: TranslationKey,
  params?: Record<string, string | number>
): string {
  const dict = DICTIONARIES[lang] ?? ptBR;
  let template = dict[key] ?? ptBR[key] ?? key;
  if (params) {
    for (const [paramKey, value] of Object.entries(params)) {
      template = template.replaceAll(`{${paramKey}}`, String(value));
    }
  }
  return template;
}

export function getDictionary(lang: ResolvedLanguage): Record<TranslationKey, string> {
  return DICTIONARIES[lang] ?? ptBR;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/;

/**
 * Formats ISO `YYYY-MM-DD` dates for display (`DD/MM/YYYY` in `pt-BR`,
 * keeping ISO `YYYY-MM-DD` in `en`). Non-ISO strings are returned untouched.
 */
export function formatDisplayDate(
  rawDate: string | undefined,
  lang: ResolvedLanguage = "pt-BR"
): string {
  if (!rawDate) return "";
  const trimmed = rawDate.trim();
  const match = trimmed.match(ISO_DATE_RE);
  if (!match) return trimmed;
  const [, year, month, day] = match;
  if (lang === "pt-BR") {
    return `${day}/${month}/${year}`;
  }
  return `${year}-${month}-${day}`;
}
