import type { ThemePreset } from "./types";

export interface ThemePalette {
  name: string;
  bgPrimary: string;
  bgSurface: string;
  bgElevated: string;
  textPrimary: string;
  textMuted: string;
  border: string;
  accent: string;
  accentFg: string;
  goldHighlight: string;
}

export const PARCHMENT_LIGHT_PALETTE: ThemePalette = {
  name: "Pergaminho & Sépia",
  bgPrimary: "#F6F0E6",
  bgSurface: "#EFE6D5",
  bgElevated: "#FBF7F0",
  textPrimary: "#3B2417",
  textMuted: "#7A523B",
  border: "#c59c7d",
  accent: "#8e4501",
  accentFg: "#FFF9F2",
  goldHighlight: "#b87a3d",
};

export const ART_DECO_DARK_PALETTE: ThemePalette = {
  name: "Art Déco Dourado",
  bgPrimary: "#070918",
  bgSurface: "#101426",
  bgElevated: "#171c30",
  textPrimary: "#e2dec5",
  textMuted: "#9a988c",
  border: "#2d354f",
  accent: "#c9a259",
  accentFg: "#161311",
  goldHighlight: "#e3c24a",
};

export const CAMPAIGN_ACCENT_SWATCHES: { name: string; hex: string }[] = [
  { name: "Cobre Pergaminho", hex: "#8e4501" },
  { name: "Ouro Art Déco", hex: "#c9a259" },
  { name: "Turquesa Abissal", hex: "#2d6a6a" },
  { name: "Carmesim Baróvia", hex: "#8b2635" },
  { name: "Esmeralda Florestal", hex: "#2f6b4f" },
  { name: "Índigo Arcano", hex: "#4a4e8c" },
  { name: "Ametista Astral", hex: "#6e4280" },
];

export function parseHexColor(
  hex: string
): { r: number; g: number; b: number } | null {
  const trimmed = hex.trim();
  if (!trimmed.startsWith("#")) return null;
  const cleaned = trimmed.slice(1);
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    return { r, g, b };
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    return { r, g, b };
  }
  return null;
}

export function isValidHexColor(hex: string | undefined): hex is string {
  if (!hex) return false;
  return parseHexColor(hex) !== null;
}

/**
 * Computes WCAG 2.1 relative luminance in [0, 1].
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = parseHexColor(hex);
  if (!rgb) return 0;
  const toLinear = (channel: number): number => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b)
  );
}

/**
 * Computes WCAG contrast ratio between two hex colors (1 to 21).
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Picks high-contrast foreground text color (#161311 or #FFFDF9) for any accent hex.
 */
export function getContrastForeground(accentHex: string): string {
  const darkText = "#161311";
  const lightText = "#FFFDF9";
  const contrastDark = getContrastRatio(accentHex, darkText);
  const contrastLight = getContrastRatio(accentHex, lightText);
  return contrastDark >= contrastLight ? darkText : lightText;
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number): string =>
    Math.max(0, Math.min(255, Math.round(n)))
      .toString(16)
      .padStart(2, "0");
  return `#${clamp(r)}${clamp(g)}${clamp(b)}`;
}

function rgbToHsl(
  r: number,
  g: number,
  b: number
): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) {
    return { h: 0, s: 0, l };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  } else if (max === gn) {
    h = ((bn - rn) / d + 2) / 6;
  } else {
    h = ((rn - gn) / d + 4) / 6;
  }
  return { h, s, l };
}

function hslToRgb(
  h: number,
  s: number,
  l: number
): { r: number; g: number; b: number } {
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const hue2rgb = (p: number, q: number, tInput: number): number => {
    let t = tInput;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return {
    r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    g: Math.round(hue2rgb(p, q, h) * 255),
    b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  };
}

/**
 * Ensures campaign accent colors remain WCAG AA legible (>= 4.8:1) against
 * elevated dark surfaces (#27221D) in Dark Mode by lifting HSL lightness while
 * preserving the campaign's hue identity.
 */
export function ensureAccessibleAccent(
  hex: string,
  isDark: boolean,
  minContrast = 4.8
): string {
  const rgb = parseHexColor(hex);
  if (!rgb) {
    return isDark ? ART_DECO_DARK_PALETTE.accent : PARCHMENT_LIGHT_PALETTE.accent;
  }
  if (!isDark) {
    return hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
  }

  const surfaceBg = ART_DECO_DARK_PALETTE.bgElevated;
  if (getContrastRatio(hex, surfaceBg) >= minContrast) {
    return hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
  }

  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  // Keep vivid saturation so lifted tones stay rich rather than muddy gray
  const targetSat = s > 0.08 ? Math.max(s, 0.42) : s;
  let candidateL = l;
  let bestHex = hex;

  while (candidateL < 0.88) {
    candidateL = Math.min(0.88, candidateL + 0.02);
    const nextRgb = hslToRgb(h, targetSat, candidateL);
    bestHex = rgbToHex(nextRgb.r, nextRgb.g, nextRgb.b);
    if (getContrastRatio(bestHex, surfaceBg) >= minContrast) {
      return bestHex;
    }
  }

  return bestHex;
}

export function normalizeAccentHex(
  accentHex: string | undefined,
  isDark: boolean
): string {
  if (isValidHexColor(accentHex)) {
    const cleaned = accentHex.trim().startsWith("#")
      ? accentHex.trim()
      : `#${accentHex.trim()}`;
    return cleaned;
  }
  return isDark ? ART_DECO_DARK_PALETTE.accent : PARCHMENT_LIGHT_PALETTE.accent;
}

function computeRichAccentPair(
  normalized: string,
  isDark: boolean
): { richHex: string; labelHex: string } {
  if (!isDark) {
    return { richHex: normalized, labelHex: normalized };
  }
  const rgb = parseHexColor(normalized);
  if (!rgb) {
    return { richHex: normalized, labelHex: normalized };
  }
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const richSat = s > 0.08 ? Math.max(s, 0.58) : s;
  const richLight = Math.min(0.56, Math.max(l, 0.38));
  const richRgb = hslToRgb(h, richSat, richLight);
  const richHex = rgbToHex(richRgb.r, richRgb.g, richRgb.b);

  const labelSat = s > 0.08 ? Math.max(s, 0.62) : s;
  const labelLight = Math.min(0.66, Math.max(l, 0.52));
  const labelRgb = hslToRgb(h, labelSat, labelLight);
  const labelHex = rgbToHex(labelRgb.r, labelRgb.g, labelRgb.b);

  return { richHex, labelHex };
}

/**
 * Single centralized accent theme builder used across the entire plugin
 * (Campaign Workspace, Entity Detail, Character Pane, Character Sheets,
 * Quick Actions, Shelf, and Modals).
 *
 * Preserves rich jewel-tone saturation in Dark Mode (so dark crimson stays
 * deep crimson instead of turning pastel pink) while providing a dedicated
 * `--rvh-accent-label` token for small eyebrow text on dark surfaces.
 */
export function buildCampaignThemeVars(
  accentHex: string | undefined,
  dynamicEnabled: boolean,
  isDark: boolean
): Record<string, string> {
  if (!dynamicEnabled || !isValidHexColor(accentHex)) {
    return {};
  }
  const normalized = normalizeAccentHex(accentHex, isDark);
  const { richHex, labelHex } = computeRichAccentPair(normalized, isDark);
  const fg = getContrastForeground(richHex);
  return {
    "--rvh-accent": richHex,
    "--rvh-accent-fg": fg,
    "--rvh-accent-rich": richHex,
    "--rvh-accent-rich-fg": fg,
    "--rvh-accent-label": labelHex,
    "--rvh-accent-soft": `color-mix(in srgb, ${richHex} ${isDark ? "18%" : "13%"}, transparent)`,
    "--rvh-accent-border": `color-mix(in srgb, ${richHex} ${isDark ? "48%" : "36%"}, transparent)`,
    "--rvh-accent-glow": `color-mix(in srgb, ${richHex} ${isDark ? "24%" : "18%"}, transparent)`,
  };
}

export function getPresetPalette(
  preset: ThemePreset,
  isDark: boolean
): ThemePalette {
  if (preset === "parchment") {
    return isDark ? ART_DECO_DARK_PALETTE : PARCHMENT_LIGHT_PALETTE;
  }
  return isDark ? ART_DECO_DARK_PALETTE : PARCHMENT_LIGHT_PALETTE;
}
