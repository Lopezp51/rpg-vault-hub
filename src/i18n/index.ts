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
