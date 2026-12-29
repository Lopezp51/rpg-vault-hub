import { normalizeEntityName } from "./schema";
import type {
  AnyEntityRecord,
  EntityType,
  SessionLayerMode,
  SessionRecord,
} from "./types";

export interface ParsedSessionLayers {
  all: string;
  notes?: string;
  summary?: string;
  full?: string;
  hasLayers: boolean;
  availableLayers: SessionLayerMode[];
}

export interface PageMentionGroup {
  type: EntityType;
  entities: AnyEntityRecord[];
}

export interface PageMentionsResult {
  all: AnyEntityRecord[];
  byType: Partial<Record<EntityType, AnyEntityRecord[]>>;
  groups: PageMentionGroup[];
  totalCount: number;
}

export interface SessionActGroup {
  act: string | null;
  sessions: SessionRecord[];
}

const IMAGE_EXTENSIONS_RE = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i;

function normalizeHeadingLabel(heading: string): string {
  return heading
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyLayerHeading(
  headingText: string
): "notes" | "summary" | "full" | null {
  const norm = normalizeHeadingLabel(headingText);
  if (
    norm === "anotacoes de sessao" ||
    norm === "anotacoes da sessao" ||
    norm === "anotacoes" ||
    norm === "session notes" ||
    norm === "notes"
  ) {
    return "notes";
  }
  if (
    norm === "resumo da sessao" ||
    norm === "resumo de sessao" ||
    norm === "resumo" ||
    norm === "session summary" ||
    norm === "summary"
  ) {
    return "summary";
  }
  if (
    norm === "sessao completa" ||
    norm === "narrativa completa" ||
    norm === "full session" ||
    norm === "full narrative"
  ) {
    return "full";
  }
  return null;
}

/**
 * Extracts the 3 editorial session layers (Notes / Summary / Full Session)
 * from a session Markdown body without mutating the source note.
 */
export function parseSessionLayers(markdownBody: string): ParsedSessionLayers {
  const normalized = markdownBody.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const buffers: Record<"notes" | "summary" | "full", string[]> = {
    notes: [],
    summary: [],
    full: [],
  };
  const found: Record<"notes" | "summary" | "full", boolean> = {
    notes: false,
    summary: false,
    full: false,
  };

  let activeLayer: "notes" | "summary" | "full" | null = null;
  let inCodeFence = false;

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inCodeFence = !inCodeFence;
    }

    if (!inCodeFence) {
      const h2Match = line.match(/^##\s+(.+?)\s*#*\s*$/);
      if (h2Match) {
        const layer = classifyLayerHeading(h2Match[1]);
        if (layer) {
          activeLayer = layer;
          found[layer] = true;
          buffers[layer].push(line);
          continue;
        }
        activeLayer = null;
        continue;
      }

      if (/^#\s+/.test(line)) {
        activeLayer = null;
        continue;
      }
    }

    if (activeLayer) {
      buffers[activeLayer].push(line);
    }
  }

  const notes = found.notes ? buffers.notes.join("\n").trim() : undefined;
  const summary = found.summary ? buffers.summary.join("\n").trim() : undefined;
  const full = found.full ? buffers.full.join("\n").trim() : undefined;

  const availableLayers: SessionLayerMode[] = [];
  if (full) availableLayers.push("full");
  if (summary) availableLayers.push("summary");
  if (notes) availableLayers.push("notes");

  const hasLayers = availableLayers.length > 0;
  if (hasLayers) {
    availableLayers.push("all");
  }

  return {
    all: normalized.trim(),
    notes,
    summary,
    full,
    hasLayers,
    availableLayers,
  };
}

export function getSessionLayerMarkdown(
  parsed: ParsedSessionLayers,
  mode: SessionLayerMode
): string {
  switch (mode) {
    case "full":
      return parsed.full ?? parsed.all;
    case "summary":
      return parsed.summary ?? parsed.all;
    case "notes":
      return parsed.notes ?? parsed.all;
    case "all":
    default:
      return parsed.all;
  }
}

export type SessionBriefMode = "brief" | "summary" | "notes";

/**
 * Strips the leading `## ...` heading line from an extracted layer section.
 */
export function stripSectionHeading(sectionMarkdown: string): string {
  const lines = sectionMarkdown.replace(/\r\n/g, "\n").split("\n");
  let idx = 0;
  while (idx < lines.length && lines[idx].trim() === "") idx += 1;
  if (idx < lines.length && /^##\s+/.test(lines[idx])) {
    return lines.slice(idx + 1).join("\n").trim();
  }
  return sectionMarkdown.trim();
}

/**
 * Returns the tabletop brief content (Notes + Summary ONLY, strictly omitting
 * `## Sessão Completa` so RPG Hub & Cadernos stay fast and scannable).
 * For legacy notes that have no layer headings at all, falls back to `parsed.all`.
 */
export function getSessionBriefMarkdown(
  parsed: ParsedSessionLayers,
  mode: SessionBriefMode = "brief"
): string {
  if (!parsed.hasLayers) {
    return parsed.all;
  }

  if (mode === "summary") {
    return parsed.summary ?? parsed.notes ?? "";
  }
  if (mode === "notes") {
    return parsed.notes ?? parsed.summary ?? "";
  }

  const parts: string[] = [];
  if (parsed.notes) parts.push(parsed.notes);
  if (parsed.summary) parts.push(parsed.summary);
  return parts.join("\n\n").trim();
}

/**
 * Returns ONLY the literary narrative body inside `## Sessão Completa`
 * (without the `## Sessão Completa` heading itself), or empty string if absent.
 */
export function getSessionChronicleMarkdown(
  parsed: ParsedSessionLayers
): string {
  if (!parsed.full) return "";
  return stripSectionHeading(parsed.full);
}

/**
 * Checks whether a parsed session has meaningful literary prose in `## Sessão Completa`.
 */
export function hasSessionChronicle(parsed: ParsedSessionLayers): boolean {
  return getSessionChronicleMarkdown(parsed).length > 0;
}

/**
 * Counts approximate readable words in Markdown text.
 */
export function countMarkdownWords(markdown: string): number {
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[\[[^\]]+\]\]/g, " ")
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/[#>*_`~[\]()]/g, " ")
    .trim();
  if (!stripped) return 0;
  return stripped.split(/\s+/).filter(Boolean).length;
}

/**
 * Estimates reading time in whole minutes (minimum 1 minute for non-empty prose).
 */
export function estimateReadingMinutes(wordCount: number, wpm = 200): number {
  if (wordCount <= 0) return 0;
  return Math.max(1, Math.round(wordCount / Math.max(80, wpm)));
}

/**
 * Checks whether a Markdown body contains any `> [!gm-secret]` callout blocks.
 */
export function hasGmSecrets(markdownBody: string): boolean {
  return /^\s*>\s*\[!gm-secret\b/im.test(markdownBody);
}

/**
 * When `hideSecrets` is true, strips all `> [!gm-secret]` callout blocks and
 * their continuous blockquote lines while keeping the rest of the Markdown intact.
 */
export function filterGmSecrets(
  markdownBody: string,
  hideSecrets: boolean
): string {
  if (!hideSecrets) return markdownBody;

  const lines = markdownBody.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let skippingSecret = false;
  let inCodeFence = false;

  for (const line of lines) {
    if (!skippingSecret && /^\s*(```|~~~)/.test(line)) {
      inCodeFence = !inCodeFence;
    }

    if (!inCodeFence && /^\s*>\s*\[!gm-secret\b[^\]]*\]/i.test(line)) {
      skippingSecret = true;
      continue;
    }

    if (skippingSecret) {
      if (/^\s*>/.test(line)) {
        continue;
      }
      skippingSecret = false;
      // Avoid leaving a doubled blank line right after a removed block
      if (line.trim() === "" && out.length > 0 && out[out.length - 1].trim() === "") {
        continue;
      }
    }

    out.push(line);
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const MENTION_TYPE_ORDER: EntityType[] = [
  "npc",
  "pc",
  "location",
  "lore",
  "item",
  "monster",
  "session",
];

/**
 * Extracts all `[[wikilinks]]` (excluding `![[embeds]]`) from a page's Markdown
 * and resolves them against the campaign's entities, deduplicated and grouped by type.
 */
export function extractPageMentions(
  markdownBody: string,
  campaignEntities: AnyEntityRecord[],
  excludePath?: string
): PageMentionsResult {
  const byNormName = new Map<string, AnyEntityRecord[]>();
  for (const entity of campaignEntities) {
    if (excludePath && entity.path === excludePath) continue;
    const keys = [
      normalizeEntityName(entity.title),
      normalizeEntityName(entity.fileName),
    ];
    for (const key of keys) {
      if (!key) continue;
      const list = byNormName.get(key) ?? [];
      if (!list.some((e) => e.path === entity.path)) {
        list.push(entity);
        byNormName.set(key, list);
      }
    }
  }

  const seenPaths = new Set<string>();
  const resolved: AnyEntityRecord[] = [];
  const regex = /(!)?\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(markdownBody)) !== null) {
    // Skip image/file embeds ![[...]]
    if (match[1] === "!") continue;

    const inner = match[2].trim();
    if (!inner) continue;
    const target = inner.split("|")[0].split("#")[0].trim();
    if (!target || IMAGE_EXTENSIONS_RE.test(target)) continue;

    const norm = normalizeEntityName(target);
    const candidates = byNormName.get(norm);
    if (!candidates || candidates.length === 0) continue;

    for (const entity of candidates) {
      if (seenPaths.has(entity.path)) continue;
      seenPaths.add(entity.path);
      resolved.push(entity);
    }
  }

  const byType: Partial<Record<EntityType, AnyEntityRecord[]>> = {};
  for (const entity of resolved) {
    const bucket = byType[entity.type] ?? [];
    bucket.push(entity);
    byType[entity.type] = bucket;
  }

  const groups: PageMentionGroup[] = [];
  for (const type of MENTION_TYPE_ORDER) {
    const entities = byType[type];
    if (entities && entities.length > 0) {
      entities.sort((a, b) => a.title.localeCompare(b.title));
      groups.push({ type, entities });
    }
  }

  return {
    all: resolved,
    byType,
    groups,
    totalCount: resolved.length,
  };
}

/**
 * Extracts deduplicated image references from session cover/gallery and page embeds.
 */
export function extractPageImageRefs(
  markdownBody: string,
  cover?: string,
  gallery: string[] = []
): string[] {
  const refs: string[] = [];
  const pushUnique = (ref: string | undefined): void => {
    if (!ref) return;
    const clean = ref.trim();
    if (!clean || refs.includes(clean)) return;
    refs.push(clean);
  };

  pushUnique(cover);
  for (const g of gallery) pushUnique(g);

  const embedRegex = /!\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null;
  while ((match = embedRegex.exec(markdownBody)) !== null) {
    const target = match[1].split("|")[0].trim();
    if (IMAGE_EXTENSIONS_RE.test(target)) {
      pushUnique(target);
    }
  }

  const mdImgRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
  while ((match = mdImgRegex.exec(markdownBody)) !== null) {
    const target = match[1].trim().replace(/^<|>$/g, "");
    if (IMAGE_EXTENSIONS_RE.test(target)) {
      pushUnique(target);
    }
  }

  return refs;
}

/**
 * Groups sessions chronologically by `act` when acts are present,
 * or into a single chronological list sorted by `number` ASC.
 */
export function groupSessionsByAct(
  sessions: SessionRecord[]
): SessionActGroup[] {
  const sorted = [...sessions].sort(
    (a, b) => a.number - b.number || a.title.localeCompare(b.title)
  );

  const hasAnyAct = sorted.some((s) => Boolean(s.act && s.act.trim().length > 0));
  if (!hasAnyAct) {
    return sorted.length > 0 ? [{ act: null, sessions: sorted }] : [];
  }

  const groups: SessionActGroup[] = [];
  const byActKey = new Map<string, SessionActGroup>();

  for (const session of sorted) {
    const actLabel = session.act?.trim() || "";
    const key = actLabel.toLowerCase();
    let group = byActKey.get(key);
    if (!group) {
      group = { act: actLabel || null, sessions: [] };
      byActKey.set(key, group);
      groups.push(group);
    }
    group.sessions.push(session);
  }

  return groups;
}
