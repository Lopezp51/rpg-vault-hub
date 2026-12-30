import test from "node:test";
import assert from "node:assert/strict";
import {
  ART_DECO_DARK_PALETTE,
  buildCampaignThemeVars,
  ensureAccessibleAccent,
  getContrastForeground,
  getContrastRatio,
  isValidHexColor,
  PARCHMENT_LIGHT_PALETTE,
} from "../src/data/themes.ts";

test("Parchment Light and Art Déco Dark palettes meet high WCAG contrast", () => {
  const lightContrast = getContrastRatio(
    PARCHMENT_LIGHT_PALETTE.bgPrimary,
    PARCHMENT_LIGHT_PALETTE.textPrimary
  );
  const darkContrast = getContrastRatio(
    ART_DECO_DARK_PALETTE.bgPrimary,
    ART_DECO_DARK_PALETTE.textPrimary
  );
  assert.ok(lightContrast >= 7, `Expected >= 7, got ${lightContrast}`);
  assert.ok(darkContrast >= 10, `Expected >= 10, got ${darkContrast}`);
});

test("getContrastForeground chooses dark text on light accents and light text on dark accents", () => {
  assert.equal(getContrastForeground("#8e4501"), "#FFFDF9");
  assert.equal(getContrastForeground("#2d6a6a"), "#FFFDF9");
  assert.equal(getContrastForeground("#f0d48a"), "#161311");
  assert.equal(getContrastForeground("#c9a259"), "#161311");
});

test("buildCampaignThemeVars respects dynamic toggle and validates hex", () => {
  assert.equal(isValidHexColor("#8e4501"), true);
  assert.equal(isValidHexColor("not-a-color"), false);

  assert.deepEqual(buildCampaignThemeVars("#8e4501", false, false), {});
  assert.deepEqual(buildCampaignThemeVars("bad", true, false), {});

  const vars = buildCampaignThemeVars("#8e4501", true, false);
  assert.equal(vars["--rvh-accent"], "#8e4501");
  assert.equal(vars["--rvh-accent-fg"], "#FFFDF9");
});

test("ensureAccessibleAccent lifts dark accents in Dark Mode to >= 4.8:1 contrast on #27221D", () => {
  const darkSurface = ART_DECO_DARK_PALETTE.bgElevated;
  const darkAccents = ["#2d6a6a", "#8e4501", "#8b2635", "#4a4e8c", "#2f6b4f"];

  for (const hex of darkAccents) {
    const lifted = ensureAccessibleAccent(hex, true);
    const ratio = getContrastRatio(lifted, darkSurface);
    assert.ok(
      ratio >= 4.8,
      `Expected ${hex} -> ${lifted} to reach >= 4.8:1 on ${darkSurface}, got ${ratio.toFixed(2)}`
    );
  }

  // Already accessible accent in dark mode stays unchanged
  assert.equal(ensureAccessibleAccent("#c9a259", true), "#c9a259");

  // Light mode preserves original accent
  assert.equal(ensureAccessibleAccent("#2d6a6a", false), "#2d6a6a");

  // buildCampaignThemeVars preserves rich jewel-tone accents and readable label tokens in dark mode
  const darkVars = buildCampaignThemeVars("#9e1c20", true, true);
  assert.equal(darkVars["--rvh-accent"], "#a51d21");
  assert.equal(darkVars["--rvh-accent-fg"], "#FFFDF9");
  assert.equal(darkVars["--rvh-accent-label"], "#da2f34");
  assert.ok(
    getContrastRatio(darkVars["--rvh-accent"], darkVars["--rvh-accent-fg"]) >= 6.5,
    `Expected high button text contrast on rich accent, got ${darkVars["--rvh-accent"]}`
  );
});
