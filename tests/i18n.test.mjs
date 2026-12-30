import test from "node:test";
import assert from "node:assert/strict";
import { ptBR } from "../src/i18n/pt-BR.ts";
import { en } from "../src/i18n/en.ts";
import { formatDisplayDate, resolveLanguage, t } from "../src/i18n/index.ts";

function extractPlaceholders(str) {
  const matches = [...str.matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((m) => m[1]);
  return [...new Set(matches)].sort();
}

test("pt-BR and en dictionaries have 100% key parity", () => {
  const ptKeys = Object.keys(ptBR).sort();
  const enKeys = Object.keys(en).sort();
  assert.deepEqual(enKeys, ptKeys);
});

test("pt-BR and en dictionaries preserve identical {placeholder} tokens", () => {
  for (const key of Object.keys(ptBR)) {
    const ptPlaceholders = extractPlaceholders(ptBR[key]);
    const enPlaceholders = extractPlaceholders(en[key]);
    assert.deepEqual(
      enPlaceholders,
      ptPlaceholders,
      `Placeholder mismatch on key "${key}"`
    );
  }
});

test("resolveLanguage and interpolation work for auto, pt-BR, and en", () => {
  assert.equal(resolveLanguage("auto", "pt-BR"), "pt-BR");
  assert.equal(resolveLanguage("auto", "en-US"), "en");
  assert.equal(resolveLanguage("en", "pt-BR"), "en");
  assert.equal(resolveLanguage("pt-BR", "en"), "pt-BR");

  assert.equal(
    t("pt-BR", "workspace.resultsCount", { count: 7 }),
    "7 registros"
  );
  assert.equal(
    t("en", "workspace.resultsCount", { count: 7 }),
    "7 entries"
  );
});

test("formatDisplayDate formats ISO dates as DD/MM/YYYY in pt-BR and preserves non-ISO strings", () => {
  assert.equal(formatDisplayDate("2026-01-19", "pt-BR"), "19/01/2026");
  assert.equal(formatDisplayDate("2026-01-19T18:30:00Z", "pt-BR"), "19/01/2026");
  assert.equal(formatDisplayDate("2026-01-19", "en"), "2026-01-19");
  assert.equal(formatDisplayDate("19/01/2026", "pt-BR"), "19/01/2026");
  assert.equal(formatDisplayDate(undefined, "pt-BR"), "");
});
