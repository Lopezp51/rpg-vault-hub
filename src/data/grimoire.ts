import {
  countMarkdownWords,
  estimateReadingMinutes,
  filterGmSecrets,
  getSessionBriefMarkdown,
  getSessionChronicleMarkdown,
  hasGmSecrets,
  hasSessionChronicle,
  parseSessionLayers,
} from "./sessionLayers";
import type {
  AnyEntityRecord,
  CampaignRecord,
  EntityType,
  GrimoireBookMode,
  GrimoireClaspStyle,
  GrimoireConfig,
  GrimoireCornerStyle,
  GrimoireEmblem,
  GrimoirePaperStyle,
  ItemRecord,
  LocationRecord,
  LoreRecord,
  MonsterRecord,
  NpcRecord,
  PcRecord,
  SessionLayerMode,
  SessionRecord,
} from "./types";

export interface CoverColorPreset {
  id: "barovia" | "forest" | "arcane" | "crimson" | "obsidian" | "ivory";
  hex: string;
}

export const COVER_COLOR_PRESETS: readonly CoverColorPreset[] = [
  { id: "barovia", hex: "#6b3a1e" },
  { id: "forest", hex: "#244a38" },
  { id: "arcane", hex: "#1b2e4b" },
  { id: "crimson", hex: "#5c1d24" },
  { id: "obsidian", hex: "#1f212b" },
  { id: "ivory", hex: "#735634" },
] as const;

export type GrimoireEmblemCategoryId =
  | "classes"
  | "magic"
  | "relics"
  | "tabletop";

export interface GrimoireEmblemGroup {
  readonly id: GrimoireEmblemCategoryId;
  readonly emblems: readonly GrimoireEmblem[];
}

export const GRIMOIRE_EMBLEM_GROUPS: readonly GrimoireEmblemGroup[] = [
  {
    id: "classes",
    emblems: [
      "axe",
      "paw",
      "dagger",
      "key",
      "sword",
      "crossed-swords",
      "shield",
      "helm",
      "chalice",
      "wings",
    ],
  },
  {
    id: "magic",
    emblems: [
      "flame",
      "lightning",
      "snowflake",
      "rune",
      "star",
      "eye",
      "crystal",
      "potion",
      "hand",
    ],
  },
  {
    id: "relics",
    emblems: ["kanohi-hau", "crossandra", "owl", "dragon", "skull", "feather"],
  },
  {
    id: "tabletop",
    emblems: ["d20", "sun", "moon", "crown", "compass", "book"],
  },
] as const;

export const GRIMOIRE_EMBLEMS: readonly GrimoireEmblem[] =
  GRIMOIRE_EMBLEM_GROUPS.flatMap((g) => g.emblems);

const GRIMOIRE_EMBLEM_SET = new Set<string>(GRIMOIRE_EMBLEMS);

export const GRIMOIRE_CORNER_STYLES: readonly GrimoireCornerStyle[] = [
  "gold",
  "bronze",
  "silver",
  "none",
] as const;

export const GRIMOIRE_CLASP_STYLES: readonly GrimoireClaspStyle[] = [
  "leather-buckle",
  "brass-lock",
  "ribbon",
  "none",
] as const;

export const GRIMOIRE_PAPER_STYLES: readonly GrimoirePaperStyle[] = [
  "aged",
  "parchment",
  "nocturne",
] as const;

export const DEFAULT_GRIMOIRE_CONFIG: GrimoireConfig = {
  coverColor: "#6b3a1e",
  cornerStyle: "gold",
  claspStyle: "leather-buckle",
  emblem: "compass",
  paperStyle: "aged",
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;

function isCornerStyle(value: unknown): value is GrimoireCornerStyle {
  return (
    value === "gold" ||
    value === "bronze" ||
    value === "silver" ||
    value === "none"
  );
}

function isClaspStyle(value: unknown): value is GrimoireClaspStyle {
  return (
    value === "leather-buckle" ||
    value === "brass-lock" ||
    value === "ribbon" ||
    value === "none"
  );
}

function isEmblem(value: unknown): value is GrimoireEmblem {
  return typeof value === "string" && GRIMOIRE_EMBLEM_SET.has(value);
}

function isPaperStyle(value: unknown): value is GrimoirePaperStyle {
  return value === "aged" || value === "parchment" || value === "nocturne";
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (HEX_COLOR_RE.test(trimmed)) {
      return trimmed.toLowerCase();
    }
  }
  return fallback;
}

function sanitizeCoverImageRef(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  let cleaned = value.trim();
  if (!cleaned) return undefined;
  const wikiMatch = cleaned.match(/^!?\[\[([^\]]+)\]\]$/);
  if (wikiMatch) {
    cleaned = (wikiMatch[1].split("|")[0] ?? "").trim();
  }
  const mdMatch = cleaned.match(/^!\[[^\]]*\]\(([^)]+)\)$/);
  if (mdMatch) {
    cleaned = mdMatch[1].trim().replace(/^<|>$/g, "");
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function parseOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true" || lower === "yes" || lower === "sim" || lower === "1") {
      return true;
    }
    if (lower === "false" || lower === "no" || lower === "nao" || lower === "não" || lower === "0") {
      return false;
    }
  }
  return undefined;
}

/**
 * Derives a distinct, harmonious default leather cover binding for campaigns
 * that have not yet saved an explicit `grimoire:` block in YAML frontmatter.
 */
export function deriveCampaignGrimoireFallback(
  campaign: Pick<CampaignRecord, "slug" | "accent" | "role">
): Partial<GrimoireConfig> {
  const accent = campaign.accent?.trim() ?? "";
  if (HEX_COLOR_RE.test(accent)) {
    const r = Number.parseInt(accent.slice(1, 3), 16) / 255;
    const g = Number.parseInt(accent.slice(3, 5), 16) / 255;
    const b = Number.parseInt(accent.slice(5, 7), 16) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let hue = 0;
    if (d > 0.001) {
      if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (max === g) hue = ((b - r) / d + 2) * 60;
      else hue = ((r - g) / d + 4) * 60;
    }

    if (d < 0.08) {
      return {
        coverColor: "#1f212b",
        cornerStyle: "silver",
        emblem: campaign.role === "gm" ? "crown" : "book",
      };
    }
    if (hue >= 130 && hue < 205) {
      return {
        coverColor: "#244a38",
        cornerStyle: "silver",
        claspStyle: "brass-lock",
        emblem: campaign.role === "gm" ? "crown" : "compass",
      };
    }
    if (hue >= 205 && hue < 275) {
      return {
        coverColor: "#1b2e4b",
        cornerStyle: "silver",
        claspStyle: "brass-lock",
        emblem: "moon",
      };
    }
    if (hue >= 275 && hue < 335) {
      return {
        coverColor: "#5c1d24",
        cornerStyle: "gold",
        claspStyle: "ribbon",
        emblem: "crown",
      };
    }
    if (hue >= 335 || hue < 16) {
      return {
        coverColor: "#5c1d24",
        cornerStyle: "gold",
        claspStyle: "leather-buckle",
        emblem: campaign.role === "gm" ? "crown" : "sword",
      };
    }
    return {
      coverColor: "#6b3a1e",
      cornerStyle: "gold",
      claspStyle: "leather-buckle",
      emblem: "compass",
    };
  }

  let hash = 0;
  for (let i = 0; i < campaign.slug.length; i += 1) {
    hash = (hash * 31 + campaign.slug.charCodeAt(i)) >>> 0;
  }
  const preset = COVER_COLOR_PRESETS[hash % COVER_COLOR_PRESETS.length];
  return {
    coverColor: preset.hex,
    cornerStyle: hash % 2 === 0 ? "gold" : "silver",
    emblem: campaign.role === "gm" ? "crown" : "compass",
  };
}

export function resolveCampaignGrimoireConfig(
  campaign: Pick<CampaignRecord, "slug" | "accent" | "role" | "grimoire">
): GrimoireConfig {
  return normalizeGrimoireConfig(
    campaign.grimoire,
    deriveCampaignGrimoireFallback(campaign)
  );
}

/**
 * Derives a distinct, thematic default leather cover binding for player characters
 * based on their class archetype (or deterministic path hash) while honoring explicit YAML.
 */
export function deriveCharacterGrimoireFallback(
  pc: Pick<PcRecord, "path" | "title" | "className" | "factions" | "isMine">
): Partial<GrimoireConfig> {
  const cls = (pc.className ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (/\b(cleric|clerig|priest|sacerdot|oracul|oracle)/.test(cls)) {
    return {
      coverColor: "#735634",
      cornerStyle: "gold",
      claspStyle: "leather-buckle",
      emblem: "sun",
    };
  }
  if (/\b(paladin|templari|cavaleir|knight)/.test(cls)) {
    return {
      coverColor: "#6b3a1e",
      cornerStyle: "gold",
      claspStyle: "brass-lock",
      emblem: "shield",
    };
  }
  if (/\b(wizard|mago|maga|sorcerer|feiticeir|warlock|brux|arcan)/.test(cls)) {
    return {
      coverColor: "#1b2e4b",
      cornerStyle: "silver",
      claspStyle: "brass-lock",
      emblem: /\b(wizard|mago|maga)\b/.test(cls) ? "book" : "moon",
    };
  }
  if (/\b(barbarian|barbar|fighter|guerreir|monk|mong|blood hunter)/.test(cls)) {
    return {
      coverColor: "#5c1d24",
      cornerStyle: "bronze",
      claspStyle: "leather-buckle",
      emblem: "sword",
    };
  }
  if (/\b(druid|ranger|patrulheir|guardi|cacador|hunter)/.test(cls)) {
    return {
      coverColor: "#244a38",
      cornerStyle: "bronze",
      claspStyle: "ribbon",
      emblem: "compass",
    };
  }
  if (/\b(rogue|ladin|assassin|bard|artificer|artific)/.test(cls)) {
    return {
      coverColor: "#1f212b",
      cornerStyle: "silver",
      claspStyle: "brass-lock",
      emblem: /\bbard/.test(cls) ? "crown" : "compass",
    };
  }
  if (/\b(necromanc|death|mort|shadow|sombra)/.test(cls)) {
    return {
      coverColor: "#1f212b",
      cornerStyle: "silver",
      claspStyle: "brass-lock",
      emblem: "skull",
    };
  }

  const seed = pc.path || pc.title || "character";
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const preset = COVER_COLOR_PRESETS[hash % COVER_COLOR_PRESETS.length];
  const emblem = GRIMOIRE_EMBLEMS[hash % GRIMOIRE_EMBLEMS.length];
  const corners: GrimoireCornerStyle[] = ["gold", "bronze", "silver"];
  return {
    coverColor: preset.hex,
    cornerStyle: corners[hash % corners.length],
    claspStyle: hash % 2 === 0 ? "leather-buckle" : "ribbon",
    emblem,
  };
}

export function resolveCharacterGrimoireConfig(
  pc: Pick<
    PcRecord,
    "path" | "title" | "className" | "factions" | "isMine" | "grimoire"
  >
): GrimoireConfig {
  return normalizeGrimoireConfig(
    pc.grimoire,
    deriveCharacterGrimoireFallback(pc)
  );
}

/**
 * Derives an independent literary binding for a character's Chronicle Book.
 * Inherits the character's emblem, leather hue, and paper style from `grimoire`
 * without copying the Diary's `coverImage`, so both books can have distinct covers.
 */
export function resolveCharacterChronicleGrimoireConfig(
  pc: Pick<
    PcRecord,
    | "path"
    | "title"
    | "className"
    | "factions"
    | "isMine"
    | "grimoire"
    | "chronicleGrimoire"
  >
): GrimoireConfig {
  const baseFallback = deriveCharacterGrimoireFallback(pc);
  const inheritedFallback: Partial<GrimoireConfig> = {
    ...baseFallback,
    ...(pc.grimoire
      ? {
          coverColor: pc.grimoire.coverColor,
          cornerStyle: pc.grimoire.cornerStyle,
          claspStyle: pc.grimoire.claspStyle,
          emblem: pc.grimoire.emblem,
          paperStyle: pc.grimoire.paperStyle,
        }
      : {}),
  };
  return normalizeGrimoireConfig(pc.chronicleGrimoire, inheritedFallback);
}

/**
 * Normalizes a raw `grimoire` YAML frontmatter object into a valid `GrimoireConfig`.
 */
export function normalizeGrimoireConfig(
  raw: unknown,
  fallback?: Partial<GrimoireConfig>
): GrimoireConfig {
  const input =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : ({} as Record<string, unknown>);

  const baseCover = sanitizeHexColor(
    fallback?.coverColor,
    DEFAULT_GRIMOIRE_CONFIG.coverColor
  );

  const rawCover = input.coverColor ?? input.cover_color ?? input.color;
  const rawCorner = input.cornerStyle ?? input.corner_style ?? input.corners;
  const rawClasp = input.claspStyle ?? input.clasp_style ?? input.clasp;
  const rawEmblem = input.emblem ?? input.symbol;
  const rawPaper = input.paperStyle ?? input.paper_style ?? input.paper;

  const rawCoverImage =
    input.coverImage ?? input.cover_image ?? input.coverArt ?? input.image;
  const coverImage =
    sanitizeCoverImageRef(rawCoverImage) ??
    sanitizeCoverImageRef(fallback?.coverImage);

  const rawShowText = parseOptionalBoolean(
    input.coverImageShowText ?? input.cover_image_show_text
  );
  const rawShowSpine = parseOptionalBoolean(
    input.coverImageShowSpine ?? input.cover_image_show_spine
  );
  const rawShowFittings = parseOptionalBoolean(
    input.coverImageShowFittings ?? input.cover_image_show_fittings
  );

  const normalized: GrimoireConfig = {
    coverColor: sanitizeHexColor(rawCover, baseCover),
    cornerStyle: isCornerStyle(rawCorner)
      ? rawCorner
      : fallback?.cornerStyle ?? DEFAULT_GRIMOIRE_CONFIG.cornerStyle,
    claspStyle: isClaspStyle(rawClasp)
      ? rawClasp
      : fallback?.claspStyle ?? DEFAULT_GRIMOIRE_CONFIG.claspStyle,
    emblem: isEmblem(rawEmblem)
      ? rawEmblem
      : fallback?.emblem ?? DEFAULT_GRIMOIRE_CONFIG.emblem,
    paperStyle: isPaperStyle(rawPaper)
      ? rawPaper
      : fallback?.paperStyle ?? DEFAULT_GRIMOIRE_CONFIG.paperStyle,
  };

  if (coverImage) {
    normalized.coverImage = coverImage;
    normalized.coverImageShowText =
      rawShowText ?? fallback?.coverImageShowText ?? true;
    normalized.coverImageShowSpine =
      rawShowSpine ?? fallback?.coverImageShowSpine ?? true;
    normalized.coverImageShowFittings =
      rawShowFittings ?? fallback?.coverImageShowFittings ?? false;
  } else {
    if (rawShowText !== undefined) {
      normalized.coverImageShowText = rawShowText;
    }
    if (rawShowSpine !== undefined) {
      normalized.coverImageShowSpine = rawShowSpine;
    }
    if (rawShowFittings !== undefined) {
      normalized.coverImageShowFittings = rawShowFittings;
    }
  }

  return normalized;
}

export function serializeGrimoireConfig(
  config: GrimoireConfig
): Record<string, string | boolean> {
  const normalized = normalizeGrimoireConfig(config);
  const out: Record<string, string | boolean> = {
    coverColor: normalized.coverColor,
    cornerStyle: normalized.cornerStyle,
    claspStyle: normalized.claspStyle,
    emblem: normalized.emblem,
    paperStyle: normalized.paperStyle,
  };
  if (normalized.coverImage) {
    out.coverImage = normalized.coverImage;
    out.coverImageShowText = normalized.coverImageShowText ?? true;
    out.coverImageShowSpine = normalized.coverImageShowSpine ?? true;
    out.coverImageShowFittings = normalized.coverImageShowFittings ?? false;
  }
  return out;
}

/**
 * Checks whether a Markdown string contains inline spoiler spans (`||secret||`).
 */
export function hasInlineSpoilers(markdown: string): boolean {
  return /\|\|([^|\r\n]+?)\|\|/.test(markdown);
}

/**
 * Pure helper to transform inline `||spoiler||` spans in Markdown.
 * - `reveal = true`: unwraps `||secret||` to plain `secret`.
 * - `reveal = false`: masks secret characters for safe plain-text contexts.
 */
export function transformInlineSpoilers(
  markdown: string,
  reveal = false
): string {
  return markdown.replace(/\|\|([^|\r\n]+?)\|\|/g, (_match, inner: string) => {
    if (reveal) return inner;
    return `[SPOILER: ${inner}]`;
  });
}

/**
 * Extracts all `> [!gm-secret]` callout blocks from a Markdown body so they can
 * be revealed on demand inside the Grimoire without mutating the source note.
 */
export function extractGmSecretBlocks(markdownBody: string): string {
  const lines = markdownBody.replace(/\r\n/g, "\n").split("\n");
  const blocks: string[] = [];
  let current: string[] = [];
  let capturing = false;
  let inCodeFence = false;

  for (const line of lines) {
    if (!capturing && /^\s*(```|~~~)/.test(line)) {
      inCodeFence = !inCodeFence;
    }

    if (!inCodeFence && /^\s*>\s*\[!gm-secret\b[^\]]*\]/i.test(line)) {
      if (current.length > 0) {
        blocks.push(current.join("\n"));
      }
      current = [line];
      capturing = true;
      continue;
    }

    if (capturing) {
      if (/^\s*>/.test(line)) {
        current.push(line);
        continue;
      }
      blocks.push(current.join("\n"));
      current = [];
      capturing = false;
    }
  }

  if (current.length > 0) {
    blocks.push(current.join("\n"));
  }

  return blocks.join("\n\n").trim();
}

interface MarkdownBlock {
  kind: "heading" | "callout" | "code" | "list" | "table" | "paragraph" | "hr";
  text: string;
}

function splitMarkdownIntoAtomicBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines
    if (line.trim() === "") {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^\s*(```+|~~~+)/);
    if (fenceMatch) {
      const fence = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const buf: string[] = [line];
      i += 1;
      while (i < lines.length) {
        buf.push(lines[i]);
        const closeRe = new RegExp(`^\\s*${fence}{${fenceLen},}\\s*$`);
        i += 1;
        if (closeRe.test(buf[buf.length - 1])) break;
      }
      blocks.push({ kind: "code", text: buf.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ kind: "hr", text: line.trim() });
      i += 1;
      continue;
    }

    // Heading
    if (/^\s*#{1,6}\s+/.test(line)) {
      blocks.push({ kind: "heading", text: line.trimEnd() });
      i += 1;
      continue;
    }

    // Callout / Blockquote (keep intact!)
    if (/^\s*>/.test(line)) {
      const buf: string[] = [line];
      i += 1;
      while (i < lines.length && /^\s*>/.test(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "callout", text: buf.join("\n") });
      continue;
    }

    // Table
    if (/^\s*\|.+\|/.test(line)) {
      const buf: string[] = [line];
      i += 1;
      while (i < lines.length && /^\s*\|.+\|/.test(lines[i])) {
        buf.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "table", text: buf.join("\n") });
      continue;
    }

    // List item block (grouped per top-level item so long lists can paginate cleanly)
    if (/^\s*([-*+]|\d+[.)])\s+/.test(line)) {
      const buf: string[] = [line];
      i += 1;
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        (/^\s{2,}/.test(lines[i]) ||
          (!/^\s*([-*+]|\d+[.)])\s+/.test(lines[i]) &&
            !/^\s*(#{1,6}\s+|>\s*|```|~~~|\|)/.test(lines[i])))
      ) {
        buf.push(lines[i]);
        i += 1;
      }
      blocks.push({ kind: "list", text: buf.join("\n") });
      continue;
    }

    // Standard paragraph
    const buf: string[] = [line];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^\s*(#{1,6}\s+|>\s*|```|~~~|\||([-*+]|\d+[.)])\s+|([-*_])(\s*\1){2,}\s*$)/.test(
        lines[i]
      )
    ) {
      buf.push(lines[i]);
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: buf.join("\n") });
  }

  return blocks;
}

function splitLongParagraphBySentences(
  text: string,
  maxChars: number
): string[] {
  if (text.length <= maxChars) return [text];

  // Split at sentence endings followed by whitespace, preserving abbreviations gracefully
  const sentences = text.split(/(?<=[.!?…])\s+/);
  if (sentences.length <= 1) return [text];

  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (current && candidate.length > maxChars) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) {
    chunks.push(current.trim());
  }
  return chunks.length > 0 ? chunks : [text];
}

/**
 * Paginates Markdown into sequential book pages (Model B) without breaking
 * callouts, code blocks, or sentences mid-way, and avoiding orphaned headings.
 */
export function paginateMarkdownIntoPages(
  markdown: string,
  maxCharsPerPage = 1250
): string[] {
  const trimmed = markdown.replace(/\r\n/g, "\n").trim();
  if (!trimmed) return [];

  const limit = Math.max(240, Math.floor(maxCharsPerPage));
  const rawBlocks = splitMarkdownIntoAtomicBlocks(trimmed);
  if (rawBlocks.length === 0) return [];

  // Expand overly long standalone paragraphs into sentence-safe sub-paragraphs
  const blocks: MarkdownBlock[] = [];
  for (const block of rawBlocks) {
    if (block.kind === "paragraph" && block.text.length > limit) {
      const subParts = splitLongParagraphBySentences(block.text, limit);
      for (const part of subParts) {
        blocks.push({ kind: "paragraph", text: part });
      }
    } else {
      blocks.push(block);
    }
  }

  // Glue headings to their immediate next block so a heading is never orphaned at page bottom
  const units: string[] = [];
  for (let i = 0; i < blocks.length; i += 1) {
    const cur = blocks[i];
    if (cur.kind === "heading" && i + 1 < blocks.length) {
      const next = blocks[i + 1];
      const combined = `${cur.text}\n\n${next.text}`;
      // Only glue if combined fits comfortably (or is smaller than 1.35x limit)
      if (combined.length <= Math.round(limit * 1.35)) {
        units.push(combined);
        i += 1;
        continue;
      }
    }
    units.push(cur.text);
  }

  const pages: string[] = [];
  let currentParts: string[] = [];
  let currentLength = 0;

  for (const unit of units) {
    const separatorLen = currentParts.length > 0 ? 2 : 0;
    const projected = currentLength + separatorLen + unit.length;

    if (currentParts.length > 0 && projected > limit) {
      pages.push(currentParts.join("\n\n").trim());
      currentParts = [unit];
      currentLength = unit.length;
    } else {
      currentParts.push(unit);
      currentLength = projected;
    }
  }

  if (currentParts.length > 0) {
    pages.push(currentParts.join("\n\n").trim());
  }

  return pages;
}

export type GrimoireSectionId =
  | "cover"
  | "toc"
  | "dossier"
  | "tales"
  | "quotes"
  | "reminders"
  | "notes"
  | "sessions"
  | "npcs"
  | "locations"
  | "lore"
  | "items"
  | "party"
  | "bestiary";

export type GrimoirePageKind =
  | "cover"
  | "toc"
  | "session-page"
  | "chronicle-chapter"
  | "entity-profile"
  | "entity-lore"
  | "satellite-page";

export type ChronicleChapterKind = "prologue" | "tale" | "chapter" | "session";

export interface GrimoireTocEntry {
  id: string;
  section: Exclude<GrimoireSectionId, "cover" | "toc">;
  title: string;
  subtitle?: string;
  pageNumber: number;
  pageId: string;
  entityPath: string;
  chapterNumber?: number;
  chapterKind?: ChronicleChapterKind;
  wordCount?: number;
  readingMinutes?: number;
  isSpoiler?: boolean;
  isGmOnly?: boolean;
}

export interface GrimoireTocSectionGroup {
  section: Exclude<GrimoireSectionId, "cover" | "toc">;
  entries: GrimoireTocEntry[];
}

export interface GrimoirePage {
  id: string;
  kind: GrimoirePageKind;
  section: GrimoireSectionId;
  /** Sequential printed page number (0 for Cover & TOC frontmatter, 1..N for content) */
  pageNumber: number;
  /** Roman numeral for frontmatter TOC pages ("i", "ii") */
  romanNumeral?: string;
  title: string;
  runningHeader?: string;
  entityPath?: string;
  entityType?: EntityType;
  entity?: AnyEntityRecord;
  satelliteKind?: "quotes" | "reminders" | "notes";
  sessionNumber?: number;
  chapterNumber?: number;
  chapterKind?: ChronicleChapterKind;
  chapterDate?: string;
  chapterSubtitle?: string;
  isChapterOpener?: boolean;
  hasFullChronicle?: boolean;
  wordCount?: number;
  readingMinutes?: number;
  partIndex?: number;
  partTotal?: number;
  markdown?: string;
  tocGroups?: GrimoireTocSectionGroup[];
  tocColumnIndex?: number;
  isSpoiler?: boolean;
  isGmOnly?: boolean;
  hasHiddenGmSecrets?: boolean;
  hiddenGmSecretsMarkdown?: string;
}

export interface GrimoireSpread {
  index: number;
  isCover: boolean;
  section: GrimoireSectionId;
  left: GrimoirePage | null;
  right: GrimoirePage | null;
}

export interface GrimoireTabDescriptor {
  id: string;
  section: GrimoireSectionId;
  count: number;
  firstPageId: string;
  color: string;
  label?: string;
  chapterNumber?: number;
  entityPath?: string;
}

export interface GrimoireBook {
  mode: GrimoireBookMode;
  ownerKind?: "campaign" | "character";
  campaign?: CampaignRecord;
  character?: PcRecord;
  config: GrimoireConfig;
  pages: GrimoirePage[];
  tocGroups: GrimoireTocSectionGroup[];
  tabs: GrimoireTabDescriptor[];
  totalContentPages: number;
  totalChapters: number;
  totalWords: number;
  totalReadingMinutes: number;
  entityPathToPageId: Record<string, string>;
  entityNameToPageId: Record<string, string>;
}

export interface BuildCharacterGrimoireOptions {
  campaign?: CampaignRecord;
  campaignSessions?: SessionRecord[];
  satelliteBodies?: Record<string, string>;
  gmViewEnabled?: boolean;
  maxCharsPerPage?: number;
}

export interface BuildCharacterChronicleOptions {
  campaign?: CampaignRecord;
  campaignSessions?: SessionRecord[];
  chapterBodies?: Record<string, string>;
  gmViewEnabled?: boolean;
  maxCharsPerPage?: number;
}

export interface BuildGrimoireBookInput {
  sessions: SessionRecord[];
  npcs: NpcRecord[];
  locations: LocationRecord[];
  lore: LoreRecord[];
  items: ItemRecord[];
  pcs: PcRecord[];
  monsters?: MonsterRecord[];
}

export interface BuildGrimoireBookOptions {
  mode?: GrimoireBookMode;
  gmViewEnabled?: boolean;
  layerMode?: SessionLayerMode;
  maxCharsPerPage?: number;
  /** Keep gm_only notes in the book behind a spoiler veil instead of hiding them */
  includeVeiledGmOnly?: boolean;
}

export const SECTION_TAB_COLORS: Record<GrimoireSectionId, string> = {
  cover: "#6b3a1e",
  toc: "#6f4e2e",
  dossier: "#4a3b69",
  tales: "#7a2e3e",
  quotes: "#7a3b4e",
  reminders: "#2b5954",
  notes: "#5c4a32",
  sessions: "#9c3d28",
  npcs: "#3d6347",
  locations: "#3d637d",
  lore: "#6b4570",
  items: "#76510e",
  party: "#1f635e",
  bestiary: "#6e2432",
};

const CHRONICLE_CHAPTER_TAB_COLORS: readonly string[] = [
  "#84351c",
  "#5e4628",
  "#6e2432",
  "#3d5a47",
  "#354e66",
  "#633f66",
];

function normalizeLookupName(value: string): string {
  const trimmed = value.trim();
  const embedMatch = trimmed.match(/^!?\[\[([^\]]+)\]\]$/);
  const inner = embedMatch ? embedMatch[1] : trimmed;
  const clean = (inner.split("|")[0] ?? inner).split("#")[0] ?? inner;
  return clean
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function stripLeadingTitleHeading(markdown: string, title: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let idx = 0;
  while (idx < lines.length && lines[idx].trim() === "") idx += 1;
  if (idx < lines.length) {
    const h1 = lines[idx].match(/^#\s+(.+)$/);
    if (h1) {
      const normH1 = normalizeLookupName(h1[1]);
      const normTitle = normalizeLookupName(title);
      if (
        normH1 === normTitle ||
        normH1.includes(normTitle) ||
        normTitle.includes(normH1)
      ) {
        return lines.slice(idx + 1).join("\n").trim();
      }
    }
  }
  return markdown.trim();
}

function toRoman(num: number): string {
  const map: [number, string][] = [
    [10, "x"],
    [9, "ix"],
    [5, "v"],
    [4, "iv"],
    [1, "i"],
  ];
  let n = Math.max(1, Math.floor(num));
  let out = "";
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function splitTocIntoTwoColumns(
  groups: GrimoireTocSectionGroup[]
): [GrimoireTocSectionGroup[], GrimoireTocSectionGroup[]] {
  const totalWeight = groups.reduce((acc, g) => acc + 2 + g.entries.length, 0);
  const half = Math.ceil(totalWeight / 2);

  const left: GrimoireTocSectionGroup[] = [];
  const right: GrimoireTocSectionGroup[] = [];
  let leftWeight = 0;

  for (const group of groups) {
    const weight = 2 + group.entries.length;
    if (left.length === 0 || leftWeight + weight <= half + 2) {
      left.push(group);
      leftWeight += weight;
    } else {
      right.push(group);
    }
  }

  return [left, right];
}

function splitTocEntriesIntoTwoColumns(
  group: GrimoireTocSectionGroup
): [GrimoireTocSectionGroup[], GrimoireTocSectionGroup[]] {
  if (group.entries.length <= 12) {
    return [[group], []];
  }
  const mid = Math.ceil(group.entries.length / 2);
  return [
    [{ section: group.section, entries: group.entries.slice(0, mid) }],
    [{ section: group.section, entries: group.entries.slice(mid) }],
  ];
}

function selectChapterBookmarkIndices(total: number, maxTabs = 9): number[] {
  if (total <= 0) return [];
  if (total <= maxTabs) {
    return Array.from({ length: total }, (_, idx) => idx);
  }
  const indices = new Set<number>([0, total - 1]);
  const step = (total - 1) / (maxTabs - 1);
  for (let i = 1; i < maxTabs - 1; i += 1) {
    indices.add(Math.round(i * step));
  }
  return Array.from(indices).sort((a, b) => a - b);
}

const INLINE_PROLOGUE_HEADING_RE =
  /^##\s+(?:pr[oó]logo|prologue|origem|origin|backstory|hist[oó]ria(?:\s*&\s*conceito)?|biografia|conto(?:\s+inicial)?)\s*$/i;

/**
 * Extracts an optional Prologue / Origin literary section directly from a PC's
 * main Markdown note (e.g. `## Prólogo`, `## Origem`, `## Backstory`, `## História`).
 * Requires at least 8 words so empty template stubs never create blank chapters.
 */
export function extractCharacterPrologueFromBody(
  rawBody: string
): { title: string; markdown: string } | null {
  if (!rawBody || !rawBody.trim()) return null;
  const lines = rawBody.replace(/\r\n/g, "\n").split("\n");
  let startIdx = -1;
  let headingTitle = "";

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (INLINE_PROLOGUE_HEADING_RE.test(trimmed)) {
      startIdx = i + 1;
      headingTitle = trimmed.replace(/^##\s+/, "").trim();
      break;
    }
  }
  if (startIdx < 0) return null;

  const collected: string[] = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    if (/^##\s+/.test(lines[i].trim())) break;
    collected.push(lines[i]);
  }
  const markdown = collected.join("\n").trim();
  if (countMarkdownWords(markdown) < 8) return null;
  return { title: headingTitle, markdown };
}

/**
 * Computes combined literary statistics for a Character's Book:
 * solo Origin/Prologue/Tales chapters + linked campaign Chronicle chapters.
 */
export function computeCharacterChronicleStats(
  pc: Pick<PcRecord, "rawBody" | "bookChapters">,
  campaignSessions: SessionRecord[],
  gmViewEnabled = false
): {
  soloCount: number;
  campaignChapterCount: number;
  chapterCount: number;
  totalWords: number;
  readingMinutes: number;
} {
  let soloCount = 0;
  let soloWords = 0;
  let hasStandalonePrologue = false;

  for (const ch of pc.bookChapters ?? []) {
    if (!gmViewEnabled && ch.gmOnly && !ch.spoiler) continue;
    if (ch.kind === "prologue") hasStandalonePrologue = true;
    soloCount += 1;
    soloWords += Math.max(0, ch.wordCount || 0);
  }

  if (!hasStandalonePrologue) {
    const inlinePrologue = extractCharacterPrologueFromBody(pc.rawBody);
    if (inlinePrologue) {
      const visible = filterGmSecrets(inlinePrologue.markdown, !gmViewEnabled);
      const words = countMarkdownWords(visible);
      if (words > 0) {
        soloCount += 1;
        soloWords += words;
      }
    }
  }

  const campaignStats = computeChronicleStats(campaignSessions, gmViewEnabled);
  const totalWords = soloWords + campaignStats.totalWords;
  return {
    soloCount,
    campaignChapterCount: campaignStats.chapterCount,
    chapterCount: soloCount + campaignStats.chapterCount,
    totalWords,
    readingMinutes: estimateReadingMinutes(totalWords),
  };
}

/**
 * Computes literary chronicle statistics (chapters with `## Sessão Completa`,
 * total words, estimated reading minutes) for a campaign's sessions.
 */
export function computeChronicleStats(
  sessions: SessionRecord[],
  gmViewEnabled = false
): {
  chapterCount: number;
  totalWords: number;
  readingMinutes: number;
} {
  let chapterCount = 0;
  let totalWords = 0;

  for (const session of sessions) {
    if (!gmViewEnabled && session.gmOnly && !session.spoiler) continue;
    const parsed = parseSessionLayers(session.rawBody);
    const fullBody = getSessionChronicleMarkdown(parsed);
    if (!fullBody) continue;
    const visible = filterGmSecrets(fullBody, !gmViewEnabled);
    const words = countMarkdownWords(visible);
    if (words === 0) continue;
    chapterCount += 1;
    totalWords += words;
  }

  return {
    chapterCount,
    totalWords,
    readingMinutes: estimateReadingMinutes(totalWords),
  };
}

/**
 * Builds the complete sequential Grimoire Book for a campaign:
 * - `mode: "notebook"` (Cadernos): Cover -> 2-page TOC -> Brief Sessions (Notes + Summary ONLY) -> 2-page Entity Spreads.
 * - `mode: "chronicle"` (Crônica): Cover -> 2-page Chapter TOC -> Continuous Literary Chapters (`## Sessão Completa` ONLY).
 */
export function buildGrimoireBook(
  campaign: CampaignRecord,
  entities: BuildGrimoireBookInput,
  options: BuildGrimoireBookOptions = {}
): GrimoireBook {
  const mode: GrimoireBookMode = options.mode ?? "notebook";
  const gmViewEnabled = options.gmViewEnabled ?? campaign.role === "gm";
  const layerMode = options.layerMode ?? "all";
  const maxCharsPerPage =
    options.maxCharsPerPage ?? (mode === "chronicle" ? 1560 : 1480);
  const includeVeiledGmOnly = options.includeVeiledGmOnly ?? false;
  const hideSecrets = !gmViewEnabled;

  const config = resolveCampaignGrimoireConfig(campaign);

  const allowEntity = (entity: AnyEntityRecord): boolean => {
    if (gmViewEnabled) return true;
    // Notes explicitly flagged `spoiler: true` remain accessible behind a click-to-reveal veil
    if (entity.spoiler) return true;
    if (entity.gmOnly) return includeVeiledGmOnly;
    return true;
  };

  const sortedSessions = [...entities.sessions]
    .filter(allowEntity)
    .sort((a, b) => a.number - b.number || a.title.localeCompare(b.title));

  const contentPages: GrimoirePage[] = [];
  const tocGroups: GrimoireTocSectionGroup[] = [];
  const entityPathToPageId: Record<string, string> = {};
  const entityNameToPageId: Record<string, string> = {};

  let nextPageNumber = 1;
  let totalWords = 0;
  let totalChapters = 0;

  const registerEntityLookup = (entity: AnyEntityRecord, pageId: string): void => {
    if (!entityPathToPageId[entity.path]) {
      entityPathToPageId[entity.path] = pageId;
    }
    const normTitle = normalizeLookupName(entity.title);
    const normFile = normalizeLookupName(entity.fileName);
    if (normTitle && !entityNameToPageId[normTitle]) {
      entityNameToPageId[normTitle] = pageId;
    }
    if (normFile && !entityNameToPageId[normFile]) {
      entityNameToPageId[normFile] = pageId;
    }
  };

  // =========================================================================
  // CHRONICLE MODE (Crônica Literária — ONLY Cover + Chapter TOC + Sessão Completa)
  // =========================================================================
  if (mode === "chronicle") {
    const chapterEntries: GrimoireTocEntry[] = [];
    const chapterBookmarkRecords: {
      chapterNumber: number;
      firstPageId: string;
      entityPath: string;
      title: string;
    }[] = [];

    for (const session of sortedSessions) {
      const parsedLayers = parseSessionLayers(session.rawBody);
      const chronicleRaw = getSessionChronicleMarkdown(parsedLayers);
      if (!chronicleRaw) continue;

      const pageHasGmSecret = hasGmSecrets(chronicleRaw);
      const secretBlocks = pageHasGmSecret
        ? extractGmSecretBlocks(chronicleRaw)
        : "";
      const visibleMd = stripLeadingTitleHeading(
        filterGmSecrets(chronicleRaw, hideSecrets),
        session.title
      );
      if (!visibleMd) continue;

      totalChapters += 1;
      const chapterNum = session.number > 0 ? session.number : totalChapters;
      const numLabel = String(chapterNum).padStart(2, "0");
      const words = countMarkdownWords(visibleMd);
      const readingMinutes = estimateReadingMinutes(words);
      totalWords += words;

      const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
      const safeChunks = chunks.length > 0 ? chunks : [visibleMd];

      const firstPageNumber = nextPageNumber;
      const firstPageId = `chapter:${session.path}:0`;
      registerEntityLookup(session, firstPageId);

      const runningHeader = `${numLabel} · ${session.title.toUpperCase()}`;

      safeChunks.forEach((chunk, idx) => {
        const pageId = `chapter:${session.path}:${idx}`;
        contentPages.push({
          id: pageId,
          kind: "chronicle-chapter",
          section: "sessions",
          pageNumber: nextPageNumber,
          title: session.title,
          runningHeader,
          entityPath: session.path,
          entityType: "session",
          entity: session,
          sessionNumber: session.number,
          chapterNumber: chapterNum,
          chapterKind: "session",
          chapterDate: session.date,
          isChapterOpener: idx === 0,
          hasFullChronicle: true,
          wordCount: words,
          readingMinutes,
          partIndex: idx,
          partTotal: safeChunks.length,
          markdown: chunk,
          isSpoiler: Boolean(session.spoiler),
          isGmOnly: session.gmOnly,
          hasHiddenGmSecrets:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
          hiddenGmSecretsMarkdown:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
              ? secretBlocks
              : undefined,
        });
        nextPageNumber += 1;
      });

      chapterEntries.push({
        id: `toc:${firstPageId}`,
        section: "sessions",
        title: session.title,
        subtitle: session.date || session.act,
        pageNumber: firstPageNumber,
        pageId: firstPageId,
        entityPath: session.path,
        chapterNumber: chapterNum,
        chapterKind: "session",
        wordCount: words,
        readingMinutes,
        isSpoiler: Boolean(session.spoiler),
        isGmOnly: session.gmOnly,
      });

      chapterBookmarkRecords.push({
        chapterNumber: chapterNum,
        firstPageId,
        entityPath: session.path,
        title: session.title,
      });
    }

    if (chapterEntries.length > 0) {
      tocGroups.push({ section: "sessions", entries: chapterEntries });
    }

    const coverPage: GrimoirePage = {
      id: "grimoire:cover",
      kind: "cover",
      section: "cover",
      pageNumber: 0,
      title: campaign.title,
    };

    const [tocLeftGroups, tocRightGroups] =
      tocGroups.length === 1
        ? splitTocEntriesIntoTwoColumns(tocGroups[0])
        : [[], []];

    const tocPageLeft: GrimoirePage = {
      id: "grimoire:toc:0",
      kind: "toc",
      section: "toc",
      pageNumber: 0,
      romanNumeral: toRoman(1),
      title: campaign.title,
      tocGroups: tocLeftGroups,
      tocColumnIndex: 0,
    };

    const tocPageRight: GrimoirePage = {
      id: "grimoire:toc:1",
      kind: "toc",
      section: "toc",
      pageNumber: 0,
      romanNumeral: toRoman(2),
      title: campaign.title,
      tocGroups: tocRightGroups,
      tocColumnIndex: 1,
    };

    const pages: GrimoirePage[] = [
      coverPage,
      tocPageLeft,
      tocPageRight,
      ...contentPages,
    ];

    const tabs: GrimoireTabDescriptor[] = [
      {
        id: "cover",
        section: "cover",
        count: 1,
        firstPageId: coverPage.id,
        color: config.coverColor,
      },
      {
        id: "toc",
        section: "toc",
        count: chapterEntries.length,
        firstPageId: tocPageLeft.id,
        color: SECTION_TAB_COLORS.toc,
      },
    ];

    const bookmarkIndices = selectChapterBookmarkIndices(
      chapterBookmarkRecords.length,
      9
    );
    bookmarkIndices.forEach((recIdx, colorIdx) => {
      const rec = chapterBookmarkRecords[recIdx];
      tabs.push({
        id: `chapter:${rec.entityPath}`,
        section: "sessions",
        count: 1,
        firstPageId: rec.firstPageId,
        color:
          CHRONICLE_CHAPTER_TAB_COLORS[
            colorIdx % CHRONICLE_CHAPTER_TAB_COLORS.length
          ],
        label: `Cap. ${String(rec.chapterNumber).padStart(2, "0")}`,
        chapterNumber: rec.chapterNumber,
        entityPath: rec.entityPath,
      });
    });

    return {
      mode,
      ownerKind: "campaign",
      campaign,
      config,
      pages,
      tocGroups,
      tabs,
      totalContentPages: contentPages.length,
      totalChapters,
      totalWords,
      totalReadingMinutes: estimateReadingMinutes(totalWords),
      entityPathToPageId,
      entityNameToPageId,
    };
  }

  // =========================================================================
  // NOTEBOOK MODE (Cadernos — Brief Sessions + Full Campaign Encyclopedia)
  // =========================================================================
  const sortedNpcs = [...entities.npcs]
    .filter(allowEntity)
    .sort((a, b) => a.title.localeCompare(b.title));

  const sortedLocations = [...entities.locations]
    .filter(allowEntity)
    .sort((a, b) => a.title.localeCompare(b.title));

  const sortedLore = [...entities.lore]
    .filter(allowEntity)
    .sort((a, b) => a.title.localeCompare(b.title));

  const sortedItems = [...entities.items]
    .filter(allowEntity)
    .sort((a, b) => a.title.localeCompare(b.title));

  const sortedPcs = [...entities.pcs]
    .filter(allowEntity)
    .sort((a, b) => {
      if (a.isMine !== b.isMine) return a.isMine ? -1 : 1;
      return a.title.localeCompare(b.title);
    });

  const sortedMonsters = [...(entities.monsters ?? [])]
    .filter(allowEntity)
    .sort((a, b) => a.title.localeCompare(b.title));

  // 1. Sessions (Model B multi-page pagination — ONLY Notes + Summary, NEVER Sessão Completa)
  if (sortedSessions.length > 0) {
    const entries: GrimoireTocEntry[] = [];
    for (const session of sortedSessions) {
      const parsedLayers = parseSessionLayers(session.rawBody);
      const briefMode =
        layerMode === "summary"
          ? "summary"
          : layerMode === "notes"
          ? "notes"
          : "brief";
      const selectedLayerMd = getSessionBriefMarkdown(parsedLayers, briefMode);
      const hasFull = hasSessionChronicle(parsedLayers);
      if (hasFull) {
        totalChapters += 1;
      }

      const pageHasGmSecret = hasGmSecrets(selectedLayerMd);
      const secretBlocks = pageHasGmSecret
        ? extractGmSecretBlocks(selectedLayerMd)
        : "";
      const visibleMd = stripLeadingTitleHeading(
        filterGmSecrets(selectedLayerMd, hideSecrets),
        session.title
      );

      const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
      const safeChunks = chunks.length > 0 ? chunks : [""];
      const numLabel = String(session.number || 0).padStart(2, "0");
      const runningHeader = `${numLabel} / ${session.title.toUpperCase()}`;

      const firstPageNumber = nextPageNumber;
      const firstPageId = `session:${session.path}:0`;
      registerEntityLookup(session, firstPageId);

      safeChunks.forEach((chunk, idx) => {
        const pageId = `session:${session.path}:${idx}`;
        contentPages.push({
          id: pageId,
          kind: "session-page",
          section: "sessions",
          pageNumber: nextPageNumber,
          title: session.title,
          runningHeader,
          entityPath: session.path,
          entityType: "session",
          entity: session,
          sessionNumber: session.number,
          hasFullChronicle: hasFull,
          partIndex: idx,
          partTotal: safeChunks.length,
          markdown: chunk,
          isSpoiler: Boolean(session.spoiler),
          isGmOnly: session.gmOnly,
          hasHiddenGmSecrets:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
          hiddenGmSecretsMarkdown:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
              ? secretBlocks
              : undefined,
        });
        nextPageNumber += 1;
      });

      entries.push({
        id: `toc:${firstPageId}`,
        section: "sessions",
        title: `${numLabel} · ${session.title}`,
        subtitle: session.act || session.date,
        pageNumber: firstPageNumber,
        pageId: firstPageId,
        entityPath: session.path,
        isSpoiler: Boolean(session.spoiler),
        isGmOnly: session.gmOnly,
      });
    }
    tocGroups.push({ section: "sessions", entries });
  }

  // Helper to build 2-page facing entity spreads (Left: Profile, Right: Lore + continuation)
  const appendEntitySection = (
    section: Exclude<GrimoireSectionId, "cover" | "toc" | "sessions">,
    list: AnyEntityRecord[],
    runningPrefix: string
  ): void => {
    if (list.length === 0) return;
    const entries: GrimoireTocEntry[] = [];

    for (const entity of list) {
      const firstPageNumber = nextPageNumber;
      const profilePageId = `entity:${entity.path}:profile`;
      registerEntityLookup(entity, profilePageId);

      // Page Left: Profile + Portrait + Quick Sheet + Connections
      contentPages.push({
        id: profilePageId,
        kind: "entity-profile",
        section,
        pageNumber: nextPageNumber,
        title: entity.title,
        runningHeader: `${runningPrefix} · ${entity.title.toUpperCase()}`,
        entityPath: entity.path,
        entityType: entity.type,
        entity,
        isSpoiler: Boolean(entity.spoiler),
        isGmOnly: entity.gmOnly,
      });
      nextPageNumber += 1;

      // Page Right (+ continuation if long): Biography / Markdown Body
      const pageHasGmSecret = hasGmSecrets(entity.rawBody);
      const secretBlocks = pageHasGmSecret
        ? extractGmSecretBlocks(entity.rawBody)
        : "";
      const visibleMd = stripLeadingTitleHeading(
        filterGmSecrets(entity.rawBody, hideSecrets),
        entity.title
      );
      const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
      const safeChunks = chunks.length > 0 ? chunks : [""];

      safeChunks.forEach((chunk, idx) => {
        const lorePageId = `entity:${entity.path}:lore:${idx}`;
        contentPages.push({
          id: lorePageId,
          kind: "entity-lore",
          section,
          pageNumber: nextPageNumber,
          title: entity.title,
          runningHeader: `${runningPrefix} · ${entity.title.toUpperCase()}`,
          entityPath: entity.path,
          entityType: entity.type,
          entity,
          partIndex: idx,
          partTotal: safeChunks.length,
          markdown: chunk,
          isSpoiler: Boolean(entity.spoiler),
          isGmOnly: entity.gmOnly,
          hasHiddenGmSecrets:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
          hiddenGmSecretsMarkdown:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
              ? secretBlocks
              : undefined,
        });
        nextPageNumber += 1;
      });

      let subtitle: string | undefined;
      if (entity.type === "npc") subtitle = entity.role || entity.location;
      else if (entity.type === "location") subtitle = entity.parent;
      else if (entity.type === "lore") subtitle = entity.category;
      else if (entity.type === "item") subtitle = entity.rarity || entity.holder;
      else if (entity.type === "pc") subtitle = entity.className || entity.player;
      else if (entity.type === "monster") {
        subtitle = entity.creatureType || entity.cr;
      }

      entries.push({
        id: `toc:${profilePageId}`,
        section,
        title: entity.title,
        subtitle,
        pageNumber: firstPageNumber,
        pageId: profilePageId,
        entityPath: entity.path,
        isSpoiler: Boolean(entity.spoiler),
        isGmOnly: entity.gmOnly,
      });
    }

    tocGroups.push({ section, entries });
  };

  appendEntitySection("npcs", sortedNpcs, "NPC");
  appendEntitySection("locations", sortedLocations, "LOCAL");
  appendEntitySection("lore", sortedLore, "LORE");
  appendEntitySection("items", sortedItems, "ITEM");
  appendEntitySection("party", sortedPcs, "GRUPO");
  appendEntitySection("bestiary", sortedMonsters, "BESTIÁRIO");

  // Build Cover + 2-Page TOC Frontmatter
  const coverPage: GrimoirePage = {
    id: "grimoire:cover",
    kind: "cover",
    section: "cover",
    pageNumber: 0,
    title: campaign.title,
  };

  const [tocLeftGroups, tocRightGroups] = splitTocIntoTwoColumns(tocGroups);

  const tocPageLeft: GrimoirePage = {
    id: "grimoire:toc:0",
    kind: "toc",
    section: "toc",
    pageNumber: 0,
    romanNumeral: toRoman(1),
    title: campaign.title,
    tocGroups: tocLeftGroups,
    tocColumnIndex: 0,
  };

  const tocPageRight: GrimoirePage = {
    id: "grimoire:toc:1",
    kind: "toc",
    section: "toc",
    pageNumber: 0,
    romanNumeral: toRoman(2),
    title: campaign.title,
    tocGroups: tocRightGroups,
    tocColumnIndex: 1,
  };

  const pages: GrimoirePage[] = [
    coverPage,
    tocPageLeft,
    tocPageRight,
    ...contentPages,
  ];

  // Build Sticky Tabs (auto-hiding empty sections)
  const tabs: GrimoireTabDescriptor[] = [
    {
      id: "cover",
      section: "cover",
      count: 1,
      firstPageId: coverPage.id,
      color: config.coverColor,
    },
    {
      id: "toc",
      section: "toc",
      count: tocGroups.reduce((sum, g) => sum + g.entries.length, 0),
      firstPageId: tocPageLeft.id,
      color: SECTION_TAB_COLORS.toc,
    },
  ];

  const sectionCounts: [Exclude<GrimoireSectionId, "cover" | "toc">, number][] = [
    ["sessions", sortedSessions.length],
    ["npcs", sortedNpcs.length],
    ["locations", sortedLocations.length],
    ["lore", sortedLore.length],
    ["items", sortedItems.length],
    ["party", sortedPcs.length],
    ["bestiary", sortedMonsters.length],
  ];

  for (const [secId, count] of sectionCounts) {
    if (count === 0) continue;
    const firstPage = contentPages.find((p) => p.section === secId);
    if (!firstPage) continue;
    tabs.push({
      id: secId,
      section: secId,
      count,
      firstPageId: firstPage.id,
      color: SECTION_TAB_COLORS[secId],
    });
  }

  return {
    mode,
    ownerKind: "campaign",
    campaign,
    config,
    pages,
    tocGroups,
    tabs,
    totalContentPages: contentPages.length,
    totalChapters,
    totalWords,
    totalReadingMinutes: estimateReadingMinutes(totalWords),
    entityPathToPageId,
    entityNameToPageId,
  };
}

/**
 * Builds a complete sequential 3D Grimoire Journal for a Player Character (PC):
 * Cover -> 2-page TOC -> Dossier & Backstory (profile + lore) -> Satellite Notes
 * (Quotes, Reminders, Notes) -> Campaign Sessions (brief notes + summary with Chronicle link).
 */
export function buildCharacterGrimoireBook(
  pc: PcRecord,
  options: BuildCharacterGrimoireOptions = {}
): GrimoireBook {
  const campaign = options.campaign;
  const gmViewEnabled =
    options.gmViewEnabled ?? (campaign ? campaign.role === "gm" : false);
  const hideSecrets = !gmViewEnabled;
  const maxCharsPerPage = options.maxCharsPerPage ?? 1480;
  const satelliteBodies = options.satelliteBodies ?? {};
  const config = resolveCharacterGrimoireConfig(pc);

  const contentPages: GrimoirePage[] = [];
  const tocGroups: GrimoireTocSectionGroup[] = [];
  const entityPathToPageId: Record<string, string> = {};
  const entityNameToPageId: Record<string, string> = {};

  let nextPageNumber = 1;
  let totalWords = 0;
  let totalChapters = 0;

  const registerLookup = (
    path: string,
    title: string,
    fileName: string,
    pageId: string
  ): void => {
    if (!entityPathToPageId[path]) {
      entityPathToPageId[path] = pageId;
    }
    const normTitle = normalizeLookupName(title);
    const normFile = normalizeLookupName(fileName);
    if (normTitle && !entityNameToPageId[normTitle]) {
      entityNameToPageId[normTitle] = pageId;
    }
    if (normFile && !entityNameToPageId[normFile]) {
      entityNameToPageId[normFile] = pageId;
    }
  };

  // 1. Dossier & Backstory (Left: entity-profile, Right+: entity-lore from pc.rawBody)
  {
    const firstPageNumber = nextPageNumber;
    const profilePageId = `entity:${pc.path}:profile`;
    registerLookup(pc.path, pc.title, pc.fileName, profilePageId);

    contentPages.push({
      id: profilePageId,
      kind: "entity-profile",
      section: "dossier",
      pageNumber: nextPageNumber,
      title: pc.title,
      runningHeader: `DOSSIÊ · ${pc.title.toUpperCase()}`,
      entityPath: pc.path,
      entityType: "pc",
      entity: pc,
      isSpoiler: Boolean(pc.spoiler),
      isGmOnly: pc.gmOnly,
    });
    nextPageNumber += 1;

    const bodyHasGmSecret = hasGmSecrets(pc.rawBody);
    const secretBlocks = bodyHasGmSecret
      ? extractGmSecretBlocks(pc.rawBody)
      : "";
    const visibleMd = stripLeadingTitleHeading(
      filterGmSecrets(pc.rawBody, hideSecrets),
      pc.title
    );
    totalWords += countMarkdownWords(visibleMd);

    const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
    const safeChunks = chunks.length > 0 ? chunks : [""];

    safeChunks.forEach((chunk, idx) => {
      const lorePageId = `entity:${pc.path}:lore:${idx}`;
      contentPages.push({
        id: lorePageId,
        kind: "entity-lore",
        section: "dossier",
        pageNumber: nextPageNumber,
        title: pc.title,
        runningHeader: `DOSSIÊ · ${pc.title.toUpperCase()}`,
        entityPath: pc.path,
        entityType: "pc",
        entity: pc,
        partIndex: idx,
        partTotal: safeChunks.length,
        markdown: chunk,
        isSpoiler: Boolean(pc.spoiler),
        isGmOnly: pc.gmOnly,
        hasHiddenGmSecrets:
          hideSecrets && bodyHasGmSecret && idx === safeChunks.length - 1,
        hiddenGmSecretsMarkdown:
          hideSecrets && bodyHasGmSecret && idx === safeChunks.length - 1
            ? secretBlocks
            : undefined,
      });
      nextPageNumber += 1;
    });

    tocGroups.push({
      section: "dossier",
      entries: [
        {
          id: `toc:${profilePageId}`,
          section: "dossier",
          title: pc.title,
          subtitle: pc.className || pc.player,
          pageNumber: firstPageNumber,
          pageId: profilePageId,
          entityPath: pc.path,
          isSpoiler: Boolean(pc.spoiler),
          isGmOnly: pc.gmOnly,
        },
      ],
    });
  }

  // 2. Satellite Notes (Quotes, Reminders, Notes) whose content exists in satelliteBodies
  const satelliteKindsOrder: ("quotes" | "reminders" | "notes")[] = [
    "quotes",
    "reminders",
    "notes",
  ];
  const satelliteCounts: Record<"quotes" | "reminders" | "notes", number> = {
    quotes: 0,
    reminders: 0,
    notes: 0,
  };
  const satelliteRunningPrefix: Record<"quotes" | "reminders" | "notes", string> =
    {
      quotes: "QUOTES",
      reminders: "LEMBRETES",
      notes: "ANOTAÇÕES",
    };

  for (const kind of satelliteKindsOrder) {
    const matching = pc.satelliteNotes
      .filter((note) => note.kind === kind)
      .sort((a, b) => a.title.localeCompare(b.title));
    if (matching.length === 0) continue;

    const entries: GrimoireTocEntry[] = [];

    for (const sat of matching) {
      const rawBody = satelliteBodies[sat.path];
      if (!rawBody || !rawBody.trim()) continue;

      const noteHasGmSecret = hasGmSecrets(rawBody);
      const secretBlocks = noteHasGmSecret
        ? extractGmSecretBlocks(rawBody)
        : "";
      const visibleMd = stripLeadingTitleHeading(
        filterGmSecrets(rawBody, hideSecrets),
        sat.title
      );
      if (!visibleMd) continue;

      totalWords += countMarkdownWords(visibleMd);
      const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
      const safeChunks = chunks.length > 0 ? chunks : [visibleMd];

      const firstPageNumber = nextPageNumber;
      const firstPageId = `satellite:${sat.path}:0`;
      registerLookup(sat.path, sat.title, sat.fileName, firstPageId);

      const runningHeader = `${satelliteRunningPrefix[kind]} · ${sat.title.toUpperCase()}`;

      safeChunks.forEach((chunk, idx) => {
        contentPages.push({
          id: `satellite:${sat.path}:${idx}`,
          kind: "satellite-page",
          section: kind,
          satelliteKind: kind,
          pageNumber: nextPageNumber,
          title: sat.title,
          runningHeader,
          entityPath: sat.path,
          partIndex: idx,
          partTotal: safeChunks.length,
          markdown: chunk,
          hasHiddenGmSecrets:
            hideSecrets && noteHasGmSecret && idx === safeChunks.length - 1,
          hiddenGmSecretsMarkdown:
            hideSecrets && noteHasGmSecret && idx === safeChunks.length - 1
              ? secretBlocks
              : undefined,
        });
        nextPageNumber += 1;
      });

      satelliteCounts[kind] += 1;
      entries.push({
        id: `toc:${firstPageId}`,
        section: kind,
        title: sat.title,
        pageNumber: firstPageNumber,
        pageId: firstPageId,
        entityPath: sat.path,
      });
    }

    if (entries.length > 0) {
      tocGroups.push({ section: kind, entries });
    }
  }

  // 3. Campaign Sessions (chronological brief notes + summary with Chronicle link)
  const visibleSessions = [...(options.campaignSessions ?? [])]
    .filter((s) => gmViewEnabled || Boolean(s.spoiler) || !s.gmOnly)
    .sort((a, b) => a.number - b.number || a.title.localeCompare(b.title));

  if (visibleSessions.length > 0) {
    const entries: GrimoireTocEntry[] = [];
    for (const session of visibleSessions) {
      const parsedLayers = parseSessionLayers(session.rawBody);
      const selectedLayerMd = getSessionBriefMarkdown(parsedLayers, "brief");
      const hasFull = hasSessionChronicle(parsedLayers);
      if (hasFull) {
        totalChapters += 1;
      }

      const pageHasGmSecret = hasGmSecrets(selectedLayerMd);
      const secretBlocks = pageHasGmSecret
        ? extractGmSecretBlocks(selectedLayerMd)
        : "";
      const visibleMd = stripLeadingTitleHeading(
        filterGmSecrets(selectedLayerMd, hideSecrets),
        session.title
      );
      totalWords += countMarkdownWords(visibleMd);

      const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
      const safeChunks = chunks.length > 0 ? chunks : [""];
      const numLabel = String(session.number || 0).padStart(2, "0");
      const runningHeader = `${numLabel} / ${session.title.toUpperCase()}`;

      const firstPageNumber = nextPageNumber;
      const firstPageId = `session:${session.path}:0`;
      registerLookup(session.path, session.title, session.fileName, firstPageId);

      safeChunks.forEach((chunk, idx) => {
        contentPages.push({
          id: `session:${session.path}:${idx}`,
          kind: "session-page",
          section: "sessions",
          pageNumber: nextPageNumber,
          title: session.title,
          runningHeader,
          entityPath: session.path,
          entityType: "session",
          entity: session,
          sessionNumber: session.number,
          hasFullChronicle: hasFull,
          partIndex: idx,
          partTotal: safeChunks.length,
          markdown: chunk,
          isSpoiler: Boolean(session.spoiler),
          isGmOnly: session.gmOnly,
          hasHiddenGmSecrets:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
          hiddenGmSecretsMarkdown:
            hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
              ? secretBlocks
              : undefined,
        });
        nextPageNumber += 1;
      });

      entries.push({
        id: `toc:${firstPageId}`,
        section: "sessions",
        title: `${numLabel} · ${session.title}`,
        subtitle: session.act || session.date,
        pageNumber: firstPageNumber,
        pageId: firstPageId,
        entityPath: session.path,
        isSpoiler: Boolean(session.spoiler),
        isGmOnly: session.gmOnly,
      });
    }

    if (entries.length > 0) {
      tocGroups.push({ section: "sessions", entries });
    }
  }

  // Cover + 2-page TOC
  const coverPage: GrimoirePage = {
    id: "grimoire:cover",
    kind: "cover",
    section: "cover",
    pageNumber: 0,
    title: pc.title,
  };

  const [tocLeftGroups, tocRightGroups] = splitTocIntoTwoColumns(tocGroups);

  const tocPageLeft: GrimoirePage = {
    id: "grimoire:toc:0",
    kind: "toc",
    section: "toc",
    pageNumber: 0,
    romanNumeral: toRoman(1),
    title: pc.title,
    tocGroups: tocLeftGroups,
    tocColumnIndex: 0,
  };

  const tocPageRight: GrimoirePage = {
    id: "grimoire:toc:1",
    kind: "toc",
    section: "toc",
    pageNumber: 0,
    romanNumeral: toRoman(2),
    title: pc.title,
    tocGroups: tocRightGroups,
    tocColumnIndex: 1,
  };

  const pages: GrimoirePage[] = [
    coverPage,
    tocPageLeft,
    tocPageRight,
    ...contentPages,
  ];

  const tabs: GrimoireTabDescriptor[] = [
    {
      id: "cover",
      section: "cover",
      count: 1,
      firstPageId: coverPage.id,
      color: config.coverColor,
    },
    {
      id: "toc",
      section: "toc",
      count: tocGroups.reduce((sum, g) => sum + g.entries.length, 0),
      firstPageId: tocPageLeft.id,
      color: SECTION_TAB_COLORS.toc,
    },
  ];

  const charSectionCounts: [
    Exclude<GrimoireSectionId, "cover" | "toc">,
    number
  ][] = [
    ["dossier", 1],
    ["quotes", satelliteCounts.quotes],
    ["reminders", satelliteCounts.reminders],
    ["notes", satelliteCounts.notes],
    ["sessions", visibleSessions.length],
  ];

  for (const [secId, count] of charSectionCounts) {
    if (count === 0) continue;
    const firstPage = contentPages.find((p) => p.section === secId);
    if (!firstPage) continue;
    tabs.push({
      id: secId,
      section: secId,
      count,
      firstPageId: firstPage.id,
      color: SECTION_TAB_COLORS[secId],
    });
  }

  return {
    mode: "notebook",
    ownerKind: "character",
    campaign,
    character: pc,
    config,
    pages,
    tocGroups,
    tabs,
    totalContentPages: contentPages.length,
    totalChapters,
    totalWords,
    totalReadingMinutes: estimateReadingMinutes(totalWords),
    entityPathToPageId,
    entityNameToPageId,
  };
}

/**
 * Builds a Character's Literary Chronicle Book (Hybrid Format):
 * Cover (independent `chronicle_grimoire` config) -> 2-page Table of Chapters ->
 * Optional Prologue & Solo Tales/Chapters -> Campaign Chronicle Chapters (`## Sessão Completa`).
 */
export function buildCharacterChronicleBook(
  pc: PcRecord,
  options: BuildCharacterChronicleOptions = {}
): GrimoireBook {
  const campaign = options.campaign;
  const gmViewEnabled =
    options.gmViewEnabled ?? (campaign ? campaign.role === "gm" : false);
  const hideSecrets = !gmViewEnabled;
  const maxCharsPerPage = options.maxCharsPerPage ?? 1560;
  const chapterBodies = options.chapterBodies ?? {};
  const config = resolveCharacterChronicleGrimoireConfig(pc);

  const contentPages: GrimoirePage[] = [];
  const tocGroups: GrimoireTocSectionGroup[] = [];
  const entityPathToPageId: Record<string, string> = {};
  const entityNameToPageId: Record<string, string> = {};

  let nextPageNumber = 1;
  let totalWords = 0;
  let totalChapters = 0;

  const bookmarkRecords: {
    label: string;
    section: "tales" | "sessions";
    firstPageId: string;
    entityPath: string;
    chapterNumber?: number;
  }[] = [];

  const registerLookup = (
    path: string,
    title: string,
    fileName: string,
    pageId: string
  ): void => {
    if (!entityPathToPageId[path]) {
      entityPathToPageId[path] = pageId;
    }
    const normTitle = normalizeLookupName(title);
    const normFile = normalizeLookupName(fileName);
    if (normTitle && !entityNameToPageId[normTitle]) {
      entityNameToPageId[normTitle] = pageId;
    }
    if (normFile && !entityNameToPageId[normFile]) {
      entityNameToPageId[normFile] = pageId;
    }
  };

  // 1. Solo Prologue & Tales / Solo Chapters
  const taleEntries: GrimoireTocEntry[] = [];
  const visibleSoloChapters = (pc.bookChapters ?? []).filter(
    (ch) => gmViewEnabled || Boolean(ch.spoiler) || !ch.gmOnly
  );
  const hasStandalonePrologue = visibleSoloChapters.some(
    (ch) => ch.kind === "prologue"
  );

  // Optional inline Prologue from PC's main note (only when no standalone prologue file exists)
  if (!hasStandalonePrologue) {
    const inlinePrologue = extractCharacterPrologueFromBody(pc.rawBody);
    if (inlinePrologue) {
      const pageHasGmSecret = hasGmSecrets(inlinePrologue.markdown);
      const secretBlocks = pageHasGmSecret
        ? extractGmSecretBlocks(inlinePrologue.markdown)
        : "";
      const visibleMd = filterGmSecrets(inlinePrologue.markdown, hideSecrets);
      if (visibleMd.trim()) {
        totalChapters += 1;
        const words = countMarkdownWords(visibleMd);
        const readingMinutes = estimateReadingMinutes(words);
        totalWords += words;

        const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
        const safeChunks = chunks.length > 0 ? chunks : [visibleMd];
        const firstPageNumber = nextPageNumber;
        const firstPageId = `chapter:${pc.path}#prologue:0`;

        safeChunks.forEach((chunk, idx) => {
          contentPages.push({
            id: `chapter:${pc.path}#prologue:${idx}`,
            kind: "chronicle-chapter",
            section: "tales",
            pageNumber: nextPageNumber,
            title: inlinePrologue.title,
            runningHeader: inlinePrologue.title.toUpperCase(),
            entityPath: pc.path,
            entityType: "pc",
            entity: pc,
            chapterKind: "prologue",
            isChapterOpener: idx === 0,
            hasFullChronicle: true,
            wordCount: words,
            readingMinutes,
            partIndex: idx,
            partTotal: safeChunks.length,
            markdown: chunk,
            isSpoiler: Boolean(pc.spoiler),
            isGmOnly: pc.gmOnly,
            hasHiddenGmSecrets:
              hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
            hiddenGmSecretsMarkdown:
              hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
                ? secretBlocks
                : undefined,
          });
          nextPageNumber += 1;
        });

        taleEntries.push({
          id: `toc:${firstPageId}`,
          section: "tales",
          title: inlinePrologue.title,
          pageNumber: firstPageNumber,
          pageId: firstPageId,
          entityPath: pc.path,
          chapterKind: "prologue",
          wordCount: words,
          readingMinutes,
          isSpoiler: Boolean(pc.spoiler),
          isGmOnly: pc.gmOnly,
        });

        bookmarkRecords.push({
          label: "Pról.",
          section: "tales",
          firstPageId,
          entityPath: pc.path,
        });
      }
    }
  }

  let taleCounter = 0;
  for (const ch of visibleSoloChapters) {
    const rawBody = chapterBodies[ch.path];
    if (!rawBody || !rawBody.trim()) continue;

    const pageHasGmSecret = hasGmSecrets(rawBody);
    const secretBlocks = pageHasGmSecret ? extractGmSecretBlocks(rawBody) : "";
    const visibleMd = stripLeadingTitleHeading(
      filterGmSecrets(rawBody, hideSecrets),
      ch.title
    );
    if (!visibleMd) continue;

    totalChapters += 1;
    let displayNum: number | undefined;
    if (ch.kind !== "prologue") {
      taleCounter += 1;
      displayNum =
        ch.order !== undefined && ch.order > 0 ? ch.order : taleCounter;
    }

    const words = countMarkdownWords(visibleMd);
    const readingMinutes = estimateReadingMinutes(words);
    totalWords += words;

    const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
    const safeChunks = chunks.length > 0 ? chunks : [visibleMd];
    const firstPageNumber = nextPageNumber;
    const firstPageId = `chapter:${ch.path}:0`;
    registerLookup(ch.path, ch.title, ch.fileName, firstPageId);

    const numLabel =
      displayNum !== undefined ? String(displayNum).padStart(2, "0") : "";
    const runningHeader = numLabel
      ? `${numLabel} · ${ch.title.toUpperCase()}`
      : ch.title.toUpperCase();

    safeChunks.forEach((chunk, idx) => {
      contentPages.push({
        id: `chapter:${ch.path}:${idx}`,
        kind: "chronicle-chapter",
        section: "tales",
        pageNumber: nextPageNumber,
        title: ch.title,
        runningHeader,
        entityPath: ch.path,
        chapterNumber: displayNum,
        chapterKind: ch.kind,
        chapterDate: ch.date,
        chapterSubtitle: ch.subtitle || ch.act,
        isChapterOpener: idx === 0,
        hasFullChronicle: true,
        wordCount: words,
        readingMinutes,
        partIndex: idx,
        partTotal: safeChunks.length,
        markdown: chunk,
        isSpoiler: Boolean(ch.spoiler),
        isGmOnly: Boolean(ch.gmOnly),
        hasHiddenGmSecrets:
          hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
        hiddenGmSecretsMarkdown:
          hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
            ? secretBlocks
            : undefined,
      });
      nextPageNumber += 1;
    });

    taleEntries.push({
      id: `toc:${firstPageId}`,
      section: "tales",
      title: ch.title,
      subtitle: ch.date || ch.subtitle || ch.act,
      pageNumber: firstPageNumber,
      pageId: firstPageId,
      entityPath: ch.path,
      chapterNumber: displayNum,
      chapterKind: ch.kind,
      wordCount: words,
      readingMinutes,
      isSpoiler: Boolean(ch.spoiler),
      isGmOnly: Boolean(ch.gmOnly),
    });

    bookmarkRecords.push({
      label:
        ch.kind === "prologue"
          ? "Pról."
          : `${ch.kind === "tale" ? "Conto" : "Cap."} ${numLabel}`,
      section: "tales",
      firstPageId,
      entityPath: ch.path,
      chapterNumber: displayNum,
    });
  }

  if (taleEntries.length > 0) {
    tocGroups.push({ section: "tales", entries: taleEntries });
  }

  // 2. Campaign Chronicle Chapters (`## Sessão Completa`)
  const sortedSessions = [...(options.campaignSessions ?? [])]
    .filter((s) => gmViewEnabled || Boolean(s.spoiler) || !s.gmOnly)
    .sort((a, b) => a.number - b.number || a.title.localeCompare(b.title));

  const sessionEntries: GrimoireTocEntry[] = [];
  let campaignChapterCounter = 0;

  for (const session of sortedSessions) {
    const parsedLayers = parseSessionLayers(session.rawBody);
    const chronicleRaw = getSessionChronicleMarkdown(parsedLayers);
    if (!chronicleRaw) continue;

    const pageHasGmSecret = hasGmSecrets(chronicleRaw);
    const secretBlocks = pageHasGmSecret
      ? extractGmSecretBlocks(chronicleRaw)
      : "";
    const visibleMd = stripLeadingTitleHeading(
      filterGmSecrets(chronicleRaw, hideSecrets),
      session.title
    );
    if (!visibleMd) continue;

    totalChapters += 1;
    campaignChapterCounter += 1;
    const chapterNum =
      session.number > 0 ? session.number : campaignChapterCounter;
    const numLabel = String(chapterNum).padStart(2, "0");
    const words = countMarkdownWords(visibleMd);
    const readingMinutes = estimateReadingMinutes(words);
    totalWords += words;

    const chunks = paginateMarkdownIntoPages(visibleMd, maxCharsPerPage);
    const safeChunks = chunks.length > 0 ? chunks : [visibleMd];

    const firstPageNumber = nextPageNumber;
    const firstPageId = `chapter:${session.path}:0`;
    registerLookup(session.path, session.title, session.fileName, firstPageId);

    const runningHeader = `${numLabel} · ${session.title.toUpperCase()}`;

    safeChunks.forEach((chunk, idx) => {
      contentPages.push({
        id: `chapter:${session.path}:${idx}`,
        kind: "chronicle-chapter",
        section: "sessions",
        pageNumber: nextPageNumber,
        title: session.title,
        runningHeader,
        entityPath: session.path,
        entityType: "session",
        entity: session,
        sessionNumber: session.number,
        chapterNumber: chapterNum,
        chapterKind: "session",
        chapterDate: session.date,
        isChapterOpener: idx === 0,
        hasFullChronicle: true,
        wordCount: words,
        readingMinutes,
        partIndex: idx,
        partTotal: safeChunks.length,
        markdown: chunk,
        isSpoiler: Boolean(session.spoiler),
        isGmOnly: session.gmOnly,
        hasHiddenGmSecrets:
          hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1,
        hiddenGmSecretsMarkdown:
          hideSecrets && pageHasGmSecret && idx === safeChunks.length - 1
            ? secretBlocks
            : undefined,
      });
      nextPageNumber += 1;
    });

    sessionEntries.push({
      id: `toc:${firstPageId}`,
      section: "sessions",
      title: session.title,
      subtitle: session.date || session.act,
      pageNumber: firstPageNumber,
      pageId: firstPageId,
      entityPath: session.path,
      chapterNumber: chapterNum,
      chapterKind: "session",
      wordCount: words,
      readingMinutes,
      isSpoiler: Boolean(session.spoiler),
      isGmOnly: session.gmOnly,
    });

    bookmarkRecords.push({
      label: `Cap. ${numLabel}`,
      section: "sessions",
      firstPageId,
      entityPath: session.path,
      chapterNumber: chapterNum,
    });
  }

  if (sessionEntries.length > 0) {
    tocGroups.push({ section: "sessions", entries: sessionEntries });
  }

  // Cover + 2-page TOC
  const coverPage: GrimoirePage = {
    id: "grimoire:cover",
    kind: "cover",
    section: "cover",
    pageNumber: 0,
    title: pc.title,
  };

  const [tocLeftGroups, tocRightGroups] =
    tocGroups.length === 1
      ? splitTocEntriesIntoTwoColumns(tocGroups[0])
      : tocGroups.length > 1
      ? splitTocIntoTwoColumns(tocGroups)
      : [[], []];

  const tocPageLeft: GrimoirePage = {
    id: "grimoire:toc:0",
    kind: "toc",
    section: "toc",
    pageNumber: 0,
    romanNumeral: toRoman(1),
    title: pc.title,
    tocGroups: tocLeftGroups,
    tocColumnIndex: 0,
  };

  const tocPageRight: GrimoirePage = {
    id: "grimoire:toc:1",
    kind: "toc",
    section: "toc",
    pageNumber: 0,
    romanNumeral: toRoman(2),
    title: pc.title,
    tocGroups: tocRightGroups,
    tocColumnIndex: 1,
  };

  const pages: GrimoirePage[] = [
    coverPage,
    tocPageLeft,
    tocPageRight,
    ...contentPages,
  ];

  const tabs: GrimoireTabDescriptor[] = [
    {
      id: "cover",
      section: "cover",
      count: 1,
      firstPageId: coverPage.id,
      color: config.coverColor,
    },
    {
      id: "toc",
      section: "toc",
      count: taleEntries.length + sessionEntries.length,
      firstPageId: tocPageLeft.id,
      color: SECTION_TAB_COLORS.toc,
    },
  ];

  const bookmarkIndices = selectChapterBookmarkIndices(
    bookmarkRecords.length,
    9
  );
  bookmarkIndices.forEach((recIdx, colorIdx) => {
    const rec = bookmarkRecords[recIdx];
    tabs.push({
      id: `chapter:${rec.firstPageId}`,
      section: rec.section,
      count: 1,
      firstPageId: rec.firstPageId,
      color:
        CHRONICLE_CHAPTER_TAB_COLORS[
          colorIdx % CHRONICLE_CHAPTER_TAB_COLORS.length
        ],
      label: rec.label,
      chapterNumber: rec.chapterNumber,
      entityPath: rec.entityPath,
    });
  });

  return {
    mode: "chronicle",
    ownerKind: "character",
    campaign,
    character: pc,
    config,
    pages,
    tocGroups,
    tabs,
    totalContentPages: contentPages.length,
    totalChapters,
    totalWords,
    totalReadingMinutes: estimateReadingMinutes(totalWords),
    entityPathToPageId,
    entityNameToPageId,
  };
}

export interface GrimoireSpreadsResult {
  spreads: GrimoireSpread[];
  pageIdToSpreadIndex: Record<string, number>;
  tabSpreadIndex: Partial<Record<GrimoireSectionId, number>>;
}

/**
 * Groups Grimoire pages into physical spreads:
 * - Desktop (`singlePageMode = false`): Cover alone, then `[left, right]` 2-page spreads,
 *   ensuring `entity-profile` always opens on the LEFT page facing its `entity-lore` on the RIGHT.
 * - Tablet/Mobile (`singlePageMode = true`): 1 page per spread with no blank filler leaves.
 */
export function buildGrimoireSpreads(
  pages: GrimoirePage[],
  singlePageMode: boolean
): GrimoireSpreadsResult {
  const spreads: GrimoireSpread[] = [];
  const pageIdToSpreadIndex: Record<string, number> = {};
  const tabSpreadIndex: Partial<Record<GrimoireSectionId, number>> = {};

  if (pages.length === 0) {
    return { spreads, pageIdToSpreadIndex, tabSpreadIndex };
  }

  const recordSpread = (spread: GrimoireSpread): void => {
    const idx = spreads.length;
    spread.index = idx;
    spreads.push(spread);
    if (spread.left) {
      pageIdToSpreadIndex[spread.left.id] = idx;
      if (tabSpreadIndex[spread.left.section] === undefined) {
        tabSpreadIndex[spread.left.section] = idx;
      }
    }
    if (spread.right) {
      pageIdToSpreadIndex[spread.right.id] = idx;
      if (tabSpreadIndex[spread.right.section] === undefined) {
        tabSpreadIndex[spread.right.section] = idx;
      }
    }
  };

  let cursor = 0;

  // Spread 0: Cover (always standalone closed book)
  if (pages[0]?.kind === "cover") {
    recordSpread({
      index: 0,
      isCover: true,
      section: "cover",
      left: pages[0],
      right: null,
    });
    cursor = 1;
  }

  if (singlePageMode) {
    for (let i = cursor; i < pages.length; i += 1) {
      const page = pages[i];
      // Skip empty second TOC page in single-page mode
      if (
        page.kind === "toc" &&
        page.tocColumnIndex === 1 &&
        (!page.tocGroups || page.tocGroups.length === 0)
      ) {
        continue;
      }
      recordSpread({
        index: 0,
        isCover: false,
        section: page.section,
        left: page,
        right: null,
      });
    }
    return { spreads, pageIdToSpreadIndex, tabSpreadIndex };
  }

  // Desktop 2-page open book spreads
  while (cursor < pages.length) {
    const left = pages[cursor];
    const next = pages[cursor + 1] ?? null;

    // Never place an entity-profile on the right page; keep facing [profile | lore] pairs aligned
    if (next && next.kind === "entity-profile") {
      recordSpread({
        index: 0,
        isCover: false,
        section: left.section,
        left,
        right: null,
      });
      cursor += 1;
      continue;
    }

    // Never pair a TOC page with a non-TOC page
    if (left.kind === "toc" && next && next.kind !== "toc") {
      recordSpread({
        index: 0,
        isCover: false,
        section: left.section,
        left,
        right: null,
      });
      cursor += 1;
      continue;
    }

    recordSpread({
      index: 0,
      isCover: false,
      section: left.section,
      left,
      right: next,
    });
    cursor += next ? 2 : 1;
  }

  return { spreads, pageIdToSpreadIndex, tabSpreadIndex };
}

/**
 * Resolves the spread index corresponding to a previously active `pageId`
 * after spreads are rebuilt (e.g. resizing between desktop 2-page and tablet 1-page,
 * toggling session layers, or switching GM view). Prevents teleporting to the wrong page.
 */
export function resolveAnchoredSpreadIndex(
  activePageId: string | null | undefined,
  spreadsResult: GrimoireSpreadsResult,
  fallbackIndex: number
): number {
  const total = spreadsResult.spreads.length;
  if (total === 0) return 0;

  if (activePageId) {
    const exact = spreadsResult.pageIdToSpreadIndex[activePageId];
    if (exact !== undefined) return exact;

    if (activePageId.startsWith("grimoire:toc:")) {
      const tocIdx =
        spreadsResult.pageIdToSpreadIndex["grimoire:toc:0"] ??
        spreadsResult.tabSpreadIndex.toc;
      if (tocIdx !== undefined) return tocIdx;
    }

    // If a paginated chunk index shifted due to maxCharsPerPage change on resize,
    // match the closest chunk for the same entity/session/chapter path.
    const chunkMatch = activePageId.match(
      /^((?:session|chapter|satellite):.+:|entity:.+:lore:)(\d+)$/
    );
    if (chunkMatch) {
      const prefix = chunkMatch[1];
      const desiredChunk = Number.parseInt(chunkMatch[2], 10);
      let bestSpreadIdx: number | undefined;
      let bestDelta = Number.POSITIVE_INFINITY;

      for (const [candidateId, sIdx] of Object.entries(
        spreadsResult.pageIdToSpreadIndex
      )) {
        if (!candidateId.startsWith(prefix)) continue;
        const suffix = Number.parseInt(candidateId.slice(prefix.length), 10);
        if (Number.isNaN(suffix)) continue;
        const delta = Math.abs(suffix - desiredChunk);
        if (delta < bestDelta) {
          bestDelta = delta;
          bestSpreadIdx = sIdx;
        }
      }

      if (bestSpreadIdx !== undefined) return bestSpreadIdx;

      if (prefix.startsWith("entity:") && prefix.endsWith(":lore:")) {
        const profileId = `${prefix.slice(0, -":lore:".length)}:profile`;
        const profileIdx = spreadsResult.pageIdToSpreadIndex[profileId];
        if (profileIdx !== undefined) return profileIdx;
      }
    }
  }

  return Math.max(0, Math.min(total - 1, fallbackIndex));
}
