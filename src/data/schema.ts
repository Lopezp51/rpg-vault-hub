import {
  normalizeCombatState,
  normalizeTrackers,
} from "./characterTrackers";
import { normalizeGrimoireConfig } from "./grimoire";
import { countMarkdownWords } from "./sessionLayers";
import type {
  AnyEntityRecord,
  CampaignRecord,
  CampaignRole,
  CampaignStatus,
  CharacterBookChapter,
  CharacterBookChapterKind,
  Dnd5eSheetSummary,
  EntityType,
  ItemRecord,
  LocationRecord,
  LocationType,
  LoreRecord,
  MonsterRecord,
  NpcRecord,
  NpcStatus,
  PcRecord,
  SessionRecord,
  WeightUnit,
} from "./types";

export interface RawNoteInput {
  path: string;
  fileName: string;
  folder: string;
  mtime: number;
  frontmatter?: Record<string, unknown> | null;
  body: string;
  fallbackCampaignName?: string;
}

const KNOWN_FRONTMATTER_KEYS = new Set([
  "type",
  "tipo",
  "title",
  "titulo",
  "título",
  "name",
  "nome",
  "campaign",
  "campanha",
  "campaigns",
  "campanhas",
  "system",
  "sistema",
  "role",
  "papel",
  "funcao",
  "função",
  "status",
  "estado",
  "setting",
  "cenario",
  "cenário",
  "cover",
  "capa",
  "image",
  "imagem",
  "banner",
  "gallery",
  "galeria",
  "accent",
  "cor",
  "started",
  "inicio",
  "início",
  "tags",
  "number",
  "numero",
  "número",
  "sessao",
  "sessão",
  "act",
  "ato",
  "chapter",
  "capitulo",
  "capítulo",
  "date",
  "data",
  "locations",
  "locais",
  "location",
  "local",
  "localizacao",
  "localização",
  "fica em",
  "parent",
  "playlist",
  "map",
  "mapa",
  "gm_only",
  "gm-only",
  "somente_mestre",
  "spoiler",
  "spoilers",
  "grimoire",
  "grimorio",
  "grimório",
  "chronicle_grimoire",
  "book_grimoire",
  "livro_grimorio",
  "cronica_grimorio",
  "book",
  "livro",
  "order",
  "ordem",
  "factions",
  "faction",
  "afiliacao",
  "afiliação",
  "afiliacoes",
  "afiliações",
  "faccoes",
  "facções",
  "lore de",
  "player",
  "jogador",
  "class",
  "classe",
  "level",
  "nivel",
  "nível",
  "is_mine",
  "meu_personagem",
  "stats",
  "location_type",
  "tipo_local",
  "category",
  "categoria",
  "related",
  "relacionados",
  "holder",
  "está com/em",
  "esta com/em",
  "posse",
  "item de",
  "rarity",
  "raridade",
  "weight",
  "peso",
  "weight_unit",
  "unidade_peso",
  "unidade de peso",
  "value",
  "valor",
  "price",
  "preco",
  "preço",
  "stat",
  "bonus",
  "bônus",
  "slot",
  "espaco",
  "espaço",
  "attunement",
  "sintonizacao",
  "sintonização",
  "charges",
  "charges_reset",
  "backpack_for",
  "mochila_de",
  "creature_type",
  "tipo_criatura",
  "cr",
  "nd",
  "sessões de",
  "sessoes de",
  "apareceu em",
  "character_sheet",
  "character_id",
  "character_name",
  "character_level",
  "character_edition",
  "character_status",
  "character_campaign",
  "sheet_note",
  "ficha",
  "ficha_nota",
  "sheet_for",
  "combat",
  "combate",
  "trackers",
  "cargas",
  "reservas",
  "race",
  "raca",
  "raça",
  "subclass",
  "subclasse",
  "alignment",
  "alinhamento",
  "initiative",
  "iniciativa",
  "spell_dc",
  "cd_magia",
]);

export function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function slugify(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "unnamed";
}

export function normalizeEntityName(name: string): string {
  return stripWikilink(name)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function stripWikilink(value: string): string {
  const trimmed = value.trim();
  const embedMatch = trimmed.match(/^!?\[\[([^\]]+)\]\]$/);
  const inner = embedMatch ? embedMatch[1] : trimmed;
  // Handle [[Target#Heading|Alias]] -> Target
  const withoutAlias = inner.split("|")[0] ?? inner;
  const withoutHeading = withoutAlias.split("#")[0] ?? withoutAlias;
  return withoutHeading.trim();
}

export function formatWikilinkDisplay(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/^!?\[\[([^\]]+)\]\]$/);
  if (!match) return trimmed;
  const inner = match[1];
  const parts = inner.split("|");
  if (parts.length > 1 && parts[1].trim().length > 0) {
    return parts[1].trim();
  }
  return (parts[0].split("#")[0] ?? parts[0]).trim();
}

export function toWikilink(name: string): string {
  const clean = stripWikilink(name);
  return clean ? `[[${clean}]]` : "";
}

export function extractWikilinksFromText(text: string): string[] {
  const results: string[] = [];
  const seen = new Set<string>();
  const regex = /(!?)\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null = null;
  while ((match = regex.exec(text)) !== null) {
    const isEmbed = match[1] === "!";
    const target = stripWikilink(`[[${match[2]}]]`);
    if (!target) continue;
    // Skip obvious image/media file embeds
    if (
      isEmbed &&
      /\.(png|jpe?g|webp|gif|svg|avif|bmp|mp3|wav|ogg|mp4|pdf)$/i.test(target)
    ) {
      continue;
    }
    const norm = normalizeEntityName(target);
    if (!seen.has(norm)) {
      seen.add(norm);
      results.push(target);
    }
  }
  return results;
}

export function stripYamlFrontmatter(content: string): string {
  const match = content.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/);
  return match ? content.slice(match[0].length) : content;
}

export function extractBodyExcerpt(body: string, maxLength = 220): string {
  const cleaned = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/%%[\s\S]*?%%/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[\[[^\]]+\]\]/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2")
    .replace(/\[\[([^\]]+)\]\]/g, "$1")
    .replace(/^#\s+[^\r\n]+(\r?\n|$)/gm, " ")
    .replace(/^#{2,6}\s+/gm, "")
    .replace(/^>\s*\[![^\]]+\]\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, maxLength - 1).trimEnd()}…`;
}

export function cleanImageRef(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const wikiEmbed = trimmed.match(/^!?\[\[([^\]]+)\]\]$/);
  if (wikiEmbed) {
    const target = (wikiEmbed[1].split("|")[0] ?? "").trim();
    return target || undefined;
  }
  const mdImage = trimmed.match(/^!\[[^\]]*\]\(([^)]+)\)$/);
  if (mdImage) {
    const target = mdImage[1].trim().replace(/^<|>$/g, "");
    return target || undefined;
  }
  return trimmed;
}

const IMAGE_EXT_REGEX = /\.(png|jpe?g|webp|gif|svg|avif|bmp)(\?.*)?$/i;

export function parseWeightUnit(raw: unknown): WeightUnit | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return undefined;
  if (/^(kg|kgs|kilo|kilos|quilo|quilos|kilograma|kilogramas|quilograma|quilogramas)$/.test(cleaned)) {
    return "kg";
  }
  if (/^(lb|lbs|libra|libras|pound|pounds)$/.test(cleaned)) {
    return "lb";
  }
  return undefined;
}

/**
 * Parses a frontmatter `weight`/`peso` value that may be either a bare number
 * (optionally paired with `weight_unit`/`unidade_peso`) or a string containing
 * an embedded unit such as `"6 lb"`, `"2,5 kg"`, `"500 g"`, or `"1.5 lbs"`.
 * Grams (`g`/`gr`/`gramas`) are automatically normalized to kilograms (`kg`).
 */
export function parseWeightField(
  rawWeight: unknown,
  rawUnit?: unknown
): { weight?: number; weightUnit?: WeightUnit } {
  const explicitUnit = parseWeightUnit(rawUnit);

  if (typeof rawWeight === "number") {
    if (!Number.isFinite(rawWeight) || rawWeight < 0) return {};
    return {
      weight: Math.round(rawWeight * 100) / 100,
      weightUnit: explicitUnit,
    };
  }

  if (typeof rawWeight !== "string") return {};
  const trimmed = rawWeight.trim();
  if (!trimmed) return {};

  const match = trimmed.match(/^([+-]?\d+(?:[.,]\d+)?)\s*([a-zA-ZÀ-ÿ.]*)$/);
  if (!match) {
    const fallback = asNumber(trimmed);
    return fallback !== undefined && fallback >= 0
      ? { weight: Math.round(fallback * 100) / 100, weightUnit: explicitUnit }
      : {};
  }

  const numeric = Number(match[1].replace(",", "."));
  if (!Number.isFinite(numeric) || numeric < 0) return {};

  const suffix = (match[2] ?? "").replace(/\.+$/, "").trim().toLowerCase();
  if (/^(g|gr|grama|gramas|gram|grams)$/.test(suffix)) {
    return {
      weight: Math.round((numeric / 1000) * 1000) / 1000,
      weightUnit: "kg",
    };
  }

  const inlineUnit = parseWeightUnit(suffix);
  return {
    weight: Math.round(numeric * 100) / 100,
    weightUnit: inlineUnit ?? explicitUnit,
  };
}

export function extractImagesFromBody(body: string): string[] {
  const images: string[] = [];
  const seen = new Set<string>();

  const addImage = (ref: string | undefined): void => {
    if (!ref) return;
    const cleaned = cleanImageRef(ref);
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      images.push(cleaned);
    }
  };

  // 1. Check ```media-slider``` blocks first (common in legacy RPG notes)
  const sliderRegex = /```media-slider[^\n]*\n([\s\S]*?)```/gi;
  let sliderMatch: RegExpExecArray | null = null;
  while ((sliderMatch = sliderRegex.exec(body)) !== null) {
    const block = sliderMatch[1];
    const embedMatches = block.matchAll(/!?\[\[([^\]]+)\]\]/g);
    for (const m of embedMatches) {
      const target = (m[1].split("|")[0] ?? "").trim();
      if (IMAGE_EXT_REGEX.test(target)) addImage(target);
    }
    const mdMatches = block.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g);
    for (const m of mdMatches) {
      addImage(m[1].trim());
    }
  }

  // 2. Standard Obsidian image embeds ![[path.png]]
  const wikiEmbedRegex = /!\[\[([^\]]+)\]\]/g;
  let match: RegExpExecArray | null = null;
  while ((match = wikiEmbedRegex.exec(body)) !== null) {
    const target = (match[1].split("|")[0] ?? "").trim();
    if (IMAGE_EXT_REGEX.test(target)) {
      addImage(target);
    }
  }

  // 3. Standard Markdown images ![alt](path.png)
  const mdImgRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
  while ((match = mdImgRegex.exec(body)) !== null) {
    const target = match[1].trim().replace(/^<|>$/g, "");
    if (target) addImage(target);
  }

  return images;
}

function getField(
  fm: Record<string, unknown>,
  aliases: string[]
): unknown {
  for (const alias of aliases) {
    if (alias in fm && fm[alias] !== undefined && fm[alias] !== null) {
      return fm[alias];
    }
  }
  // Normalized case/diacritic insensitive lookup
  const normalizedTargets = new Set(aliases.map(normalizeKey));
  for (const [k, v] of Object.entries(fm)) {
    if (v === undefined || v === null) continue;
    if (normalizedTargets.has(normalizeKey(k))) {
      return v;
    }
  }
  return undefined;
}

function asString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return undefined;
}

function asNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Number(value.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function asBoolean(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    return lower === "true" || lower === "sim" || lower === "yes" || lower === "1";
  }
  if (typeof value === "number") return value !== 0;
  return false;
}

function asStringArray(value: unknown, cleanLinks = false): string[] {
  const rawItems: string[] = [];
  if (Array.isArray(value)) {
    for (const item of value) {
      const s = asString(item);
      if (s) rawItems.push(s);
    }
  } else if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed) {
      // Split by comma only if not inside [[...]]
      const parts = trimmed.split(/,(?![^[]*\]\])/g);
      for (const p of parts) {
        const s = p.trim();
        if (s) rawItems.push(s);
      }
    }
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawItems) {
    const normalized = cleanLinks ? stripWikilink(item) : item.trim();
    if (!normalized) continue;
    const key = normalized.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(normalized);
    }
  }
  return out;
}

export function parseNpcStatus(value: unknown): NpcStatus {
  const raw = asString(value);
  if (!raw) return "unknown";
  if (raw.includes("💓") || raw.includes("❤") || raw.includes("💚") || raw.includes("🟢")) {
    return "alive";
  }
  if (raw.includes("☠") || raw.includes("💀") || raw.includes("⚰") || raw.includes("🔴")) {
    return "dead";
  }
  if (raw.includes("📿") || raw.includes("✨") || raw.includes("👑") || raw.includes("🌟")) {
    return "deity";
  }
  if (raw.includes("👻") || raw.includes("🌫")) {
    return "missing";
  }
  if (raw.includes("❓") || raw.includes("❔")) {
    return "unknown";
  }

  const norm = normalizeKey(raw);
  if (norm === "alive" || norm === "vivo" || norm === "viva" || norm === "ativo" || norm === "ativa") {
    return "alive";
  }
  if (norm === "dead" || norm === "morto" || norm === "morta" || norm === "falecido" || norm === "falecida") {
    return "dead";
  }
  if (norm === "deity" || norm === "divindade" || norm === "deus" || norm === "deusa" || norm === "imortal") {
    return "deity";
  }
  if (norm === "missing" || norm === "desaparecido" || norm === "desaparecida" || norm === "sumido" || norm === "sumida") {
    return "missing";
  }
  return "unknown";
}

export function parseCampaignRole(value: unknown): CampaignRole {
  const norm = normalizeKey(asString(value) ?? "");
  if (norm === "gm" || norm === "dm" || norm === "mestre" || norm === "narrador") {
    return "gm";
  }
  return "player";
}

export function parseCampaignStatus(value: unknown): CampaignStatus {
  const norm = normalizeKey(asString(value) ?? "");
  if (norm === "paused" || norm === "pausada" || norm === "hiato") return "paused";
  if (norm === "completed" || norm === "concluida" || norm === "finalizada" || norm === "encerrada") {
    return "completed";
  }
  if (norm === "planned" || norm === "planejada" || norm === "futura") return "planned";
  return "active";
}

export function parseLocationType(value: unknown): LocationType {
  const norm = normalizeKey(asString(value) ?? "");
  if (norm === "region" || norm === "regiao" || norm === "reino" || norm === "continente") {
    return "region";
  }
  if (norm === "city" || norm === "cidade" || norm === "vila" || norm === "vilarejo" || norm === "town" || norm === "village") {
    return "city";
  }
  if (norm === "dungeon" || norm === "masmorra" || norm === "caverna" || norm === "ruina" || norm === "ruinas") {
    return "dungeon";
  }
  if (norm === "landmark" || norm === "marco" || norm === "ponto" || norm === "monumento") {
    return "landmark";
  }
  if (norm === "building" || norm === "edificacao" || norm === "taverna" || norm === "templo" || norm === "castelo" || norm === "local") {
    return "building";
  }
  return "building";
}

const PC_BOOK_SUBFOLDER_RE =
  /^(capitulos|chapters|contos|tales|cartas|letters|livro|book|historia|origem|prologo|prologue)$/;

const PC_BOOK_EXPLICIT_TYPES = new Set([
  "chapter",
  "capitulo",
  "conto",
  "tale",
  "prologue",
  "prologo",
  "letter",
  "carta",
  "backstory",
  "origem",
]);

function isInsideDedicatedPcFolder(lowerFolder: string): boolean {
  return /(^|\/)(pcs|personagens|grupo|party)\/[^/]+(\/|$)/.test(lowerFolder);
}

function isPcBookSubfolderPath(lowerFolder: string): boolean {
  return /(^|\/)(pcs|personagens|grupo|party)\/[^/]+\/(capitulos|chapters|contos|tales|cartas|letters|livro|book|historia|origem|prologo|prologue)(\/|$)/.test(
    lowerFolder
  );
}

export function parseEntityType(
  fm: Record<string, unknown>,
  fileName: string,
  folder: string
): EntityType | null {
  const lowerFolder = normalizeKey(folder);
  const inPcFolder = isInsideDedicatedPcFolder(lowerFolder);
  const rawType = asString(getField(fm, ["type", "tipo"]));
  if (rawType) {
    const norm = normalizeKey(rawType);
    if (
      norm === "sheet" ||
      norm === "ficha" ||
      norm === "character-sheet" ||
      norm === "backpack" ||
      norm === "mochila" ||
      norm === "inventory" ||
      norm === "inventario"
    ) {
      return null;
    }
    // Solo literary chapters/tales/prologues inside a PC's folder belong to that PC's Book,
    // not to the campaign's Sessions collection.
    if (inPcFolder && PC_BOOK_EXPLICIT_TYPES.has(norm)) {
      return null;
    }
    if (
      norm === "conto" ||
      norm === "tale" ||
      norm === "prologue" ||
      norm === "prologo" ||
      norm === "letter" ||
      norm === "carta"
    ) {
      return null;
    }
    if (norm === "campaign" || norm === "campanha") return "campaign";
    if (norm === "session" || norm === "sessao" || norm === "chapter" || norm === "capitulo") {
      return "session";
    }
    if (norm === "npc" || norm === "pdm") return "npc";
    if (norm === "pc" || norm === "pj" || norm === "character" || norm === "personagem") {
      return "pc";
    }
    if (norm === "location" || norm === "local" || norm === "lugar" || norm === "cidade" || norm === "regiao") {
      return "location";
    }
    if (norm === "lore" || norm === "faction" || norm === "faccao" || norm === "organizacao") {
      return "lore";
    }
    if (norm === "item" || norm === "objeto" || norm === "artefato" || norm === "equipamento") {
      return "item";
    }
    if (norm === "monster" || norm === "monstro" || norm === "criatura" || norm === "besta") {
      return "monster";
    }
  }

  // Solo book notes inside a dedicated PC folder (e.g. `book: true` or `PCs/Cassandra/Capitulos/...`)
  if (
    inPcFolder &&
    (isPcBookSubfolderPath(lowerFolder) ||
      asBoolean(getField(fm, ["book", "livro"])))
  ) {
    return null;
  }

  // Dedicated character sheet or backpack notes are satellites, not standalone entities
  if (
    asString(getField(fm, ["sheet_for", "backpack_for", "mochila_de"]))
  ) {
    return null;
  }

  // Fallback heuristics for legacy or automated-dnd-character-sheet notes
  if (asString(getField(fm, ["character_sheet"])) || asString(getField(fm, ["character_id"]))) {
    return "pc";
  }

  const lowerFile = normalizeKey(fileName);
  if (lowerFile === "_campanha" || lowerFile === "_campaign") return "campaign";

  // Bilingual legacy frontmatter hints
  if (getField(fm, ["Sessões de", "sessoes de"]) !== undefined) return "session";
  if (getField(fm, ["Item de", "Está com/em", "esta com/em"]) !== undefined) return "item";
  if (getField(fm, ["Lore de"]) !== undefined) return "lore";
  if (getField(fm, ["Fica em"]) !== undefined) return "location";

  if (/(^|\/)(sessoes|sessions|capitulos|chapters)(\/|$)/.test(lowerFolder)) return "session";
  if (/(^|\/)(npcs)(\/|$)/.test(lowerFolder)) return "npc";
  if (/(^|\/)(pcs|personagens|grupo|party)(\/|$)/.test(lowerFolder)) {
    const segments = lowerFolder.split("/").filter(Boolean);
    const lastSegment = segments[segments.length - 1] ?? "";
    const isDirectPcFolder = /^(pcs|personagens|grupo|party)$/.test(lastSegment);
    // Inside a dedicated PC subfolder (e.g., PCs/Seraphina/), only the matching main note
    // (or notes with explicit type/character_sheet) is a PC; siblings like Quotes/Lembretes are satellite notes.
    if (isDirectPcFolder || lastSegment === lowerFile) {
      return "pc";
    }
    return null;
  }
  if (/(^|\/)(locais|locations|lugares)(\/|$)/.test(lowerFolder)) return "location";
  if (/(^|\/)(lore|faccoes|factions)(\/|$)/.test(lowerFolder)) return "lore";
  if (/(^|\/)(itens|items|tesouros)(\/|$)/.test(lowerFolder)) return "item";
  if (/(^|\/)(bestiario|bestiary|monstros|monsters)(\/|$)/.test(lowerFolder)) return "monster";

  return null;
}

export function formatSessionFileName(
  sessionNumber: number,
  prefix = "Sessão"
): string {
  const safeNum = Math.max(1, Math.floor(sessionNumber));
  const padded = String(safeNum).padStart(2, "0");
  return `${prefix} ${padded}`;
}

export function parseSessionNumber(
  fm: Record<string, unknown>,
  fileName: string
): number {
  const direct = asNumber(getField(fm, ["number", "numero", "número", "sessao", "sessão"]));
  if (direct !== undefined && direct > 0) return Math.floor(direct);
  const match = fileName.match(/(\d+)/);
  if (match) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return 0;
}

function buildGalleryAndCover(
  fm: Record<string, unknown>,
  body: string
): { cover?: string; gallery: string[] } {
  const coverRaw = asString(getField(fm, ["cover", "capa", "image", "imagem", "banner"]));
  const explicitCover = coverRaw ? cleanImageRef(coverRaw) : undefined;
  const fmGallery = asStringArray(getField(fm, ["gallery", "galeria"]))
    .map((item) => cleanImageRef(item))
    .filter((item): item is string => Boolean(item));
  const bodyImages = extractImagesFromBody(body);

  const gallery: string[] = [];
  const seen = new Set<string>();
  const pushImg = (img: string | undefined): void => {
    if (!img) return;
    const key = img.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      gallery.push(img);
    }
  };

  pushImg(explicitCover);
  for (const img of fmGallery) pushImg(img);
  for (const img of bodyImages) pushImg(img);

  return {
    cover: explicitCover ?? gallery[0],
    gallery,
  };
}

function extractExtraKeys(fm: Record<string, unknown>): string[] {
  const extras: string[] = [];
  for (const key of Object.keys(fm)) {
    if (!KNOWN_FRONTMATTER_KEYS.has(normalizeKey(key))) {
      extras.push(key);
    }
  }
  return extras;
}

function extractDnd5eFrontmatterSummary(
  fm: Record<string, unknown>
): Dnd5eSheetSummary | undefined {
  const characterId = asString(getField(fm, ["character_id"]));
  const sheetType = asString(getField(fm, ["character_sheet"]));
  if (!characterId && !sheetType) return undefined;

  return {
    characterId: characterId ?? "",
    name: asString(getField(fm, ["character_name"])),
    level: asNumber(getField(fm, ["character_level", "level", "nivel", "nível"])),
    classSummary: asString(getField(fm, ["class", "classe"])),
    edition: asString(getField(fm, ["character_edition"])),
    status: asString(getField(fm, ["character_status"])),
    source: "frontmatter",
  };
}

export function parseEntityFromNote(input: RawNoteInput): AnyEntityRecord | null {
  const fm = input.frontmatter ?? {};
  const entityType = parseEntityType(fm, input.fileName, input.folder);
  if (!entityType) return null;

  const rawBody = stripYamlFrontmatter(input.body);
  const { cover, gallery } = buildGalleryAndCover(fm, rawBody);
  const tags = asStringArray(getField(fm, ["tags"])).map((tag) =>
    tag.replace(/^#/, "")
  );
  const gmOnly = asBoolean(getField(fm, ["gm_only", "gm-only", "somente_mestre"]));
  const spoiler = asBoolean(getField(fm, ["spoiler", "spoilers"]));
  const wikilinks = extractWikilinksFromText(rawBody);
  const bodyExcerpt = extractBodyExcerpt(rawBody);
  const extraFrontmatterKeys = extractExtraKeys(fm);

  const rawCampaignField = getField(fm, [
    "campaign",
    "campanha",
    "character_campaign",
    "Sessões de",
    "sessoes de",
    "Lore de",
    "Item de",
  ]);
  const campaignFromFm = asString(rawCampaignField)
    ? stripWikilink(asString(rawCampaignField) ?? "")
    : undefined;

  const titleFromFm = asString(
    getField(fm, ["title", "titulo", "título", "name", "nome", "character_name"])
  );
  const baseTitle = titleFromFm ?? input.fileName;

  const campaignName =
    entityType === "campaign"
      ? baseTitle
      : campaignFromFm ?? input.fallbackCampaignName ?? "";
  const campaignSlug = campaignName ? slugify(campaignName) : "";

  const base = {
    id: input.path,
    path: input.path,
    fileName: input.fileName,
    folder: input.folder,
    title: baseTitle,
    campaign: campaignName,
    campaignSlug,
    cover,
    gallery,
    gmOnly,
    spoiler: spoiler || undefined,
    tags,
    mtime: input.mtime,
    bodyExcerpt,
    rawBody,
    wikilinks,
    extraFrontmatterKeys,
  };

  switch (entityType) {
    case "campaign": {
      const rawGrimoire = getField(fm, ["grimoire", "grimorio", "grimório"]);
      const grimoire =
        rawGrimoire && typeof rawGrimoire === "object" && !Array.isArray(rawGrimoire)
          ? normalizeGrimoireConfig(rawGrimoire)
          : undefined;
      const record: CampaignRecord = {
        ...base,
        type: "campaign",
        slug: slugify(baseTitle),
        campaign: baseTitle,
        campaignSlug: slugify(baseTitle),
        system: asString(getField(fm, ["system", "sistema"])) ?? "RPG",
        role: parseCampaignRole(getField(fm, ["role", "papel"])),
        status: parseCampaignStatus(getField(fm, ["status", "estado"])),
        setting: asString(getField(fm, ["setting", "cenario", "cenário"])) ?? "",
        accent: asString(getField(fm, ["accent", "cor"])),
        started: asString(getField(fm, ["started", "inicio", "início", "date", "data"])),
        folderPath: input.folder,
        grimoire,
      };
      return record;
    }

    case "session": {
      const locations = asStringArray(
        getField(fm, ["locations", "locais", "location", "local", "localizacao", "localização"]),
        true
      );
      const record: SessionRecord = {
        ...base,
        type: "session",
        number: parseSessionNumber(fm, input.fileName),
        act: asString(getField(fm, ["act", "ato"])),
        chapter: asString(getField(fm, ["chapter", "capitulo", "capítulo"])),
        date: asString(getField(fm, ["date", "data"])),
        locations,
        playlist: asString(getField(fm, ["playlist"])),
        map: cleanImageRef(asString(getField(fm, ["map", "mapa"])) ?? ""),
      };
      return record;
    }

    case "npc": {
      const rawLoc = asString(
        getField(fm, ["location", "local", "localizacao", "localização", "fica em"])
      );
      const factions = asStringArray(
        getField(fm, [
          "factions",
          "faction",
          "afiliacao",
          "afiliação",
          "afiliacoes",
          "afiliações",
          "faccoes",
          "facções",
        ]),
        true
      );
      const record: NpcRecord = {
        ...base,
        type: "npc",
        status: parseNpcStatus(getField(fm, ["status", "estado"])),
        location: rawLoc ? stripWikilink(rawLoc) : undefined,
        factions,
        role: asString(getField(fm, ["role", "papel", "funcao", "função"])),
      };
      return record;
    }

    case "pc": {
      const factions = asStringArray(
        getField(fm, [
          "factions",
          "faction",
          "afiliacao",
          "afiliação",
          "faccoes",
          "facções",
        ]),
        true
      );
      const rawStats = getField(fm, ["stats"]);
      let stats: Record<string, string | number> | undefined;
      if (rawStats && typeof rawStats === "object" && !Array.isArray(rawStats)) {
        const cleanStats: Record<string, string | number> = {};
        for (const [k, v] of Object.entries(rawStats as Record<string, unknown>)) {
          if (typeof v === "string" || typeof v === "number") {
            cleanStats[k] = v;
          }
        }
        if (Object.keys(cleanStats).length > 0) {
          stats = cleanStats;
        }
      }

      const sheetSummary = extractDnd5eFrontmatterSummary(fm);
      const parsedLevel = asNumber(
        getField(fm, ["level", "nivel", "nível", "character_level"])
      );
      const rawCombat = getField(fm, ["combat", "combate"]);
      const rawTrackers = getField(fm, ["trackers", "cargas", "reservas"]);
      const topRace = asString(getField(fm, ["race", "raca", "raça"]));
      const topSubclass = asString(getField(fm, ["subclass", "subclasse"]));
      const topAlignment = asString(getField(fm, ["alignment", "alinhamento"]));
      const topInitiative = asString(getField(fm, ["initiative", "iniciativa"]));
      const topSpellDc = asNumber(getField(fm, ["spell_dc", "cd_magia"]));

      const mergedCombatInput: Record<string, unknown> =
        rawCombat && typeof rawCombat === "object" && !Array.isArray(rawCombat)
          ? { ...(rawCombat as Record<string, unknown>) }
          : {};
      if (topRace && !mergedCombatInput.race) mergedCombatInput.race = topRace;
      if (topSubclass && !mergedCombatInput.subclass) {
        mergedCombatInput.subclass = topSubclass;
      }
      if (topAlignment && !mergedCombatInput.alignment) {
        mergedCombatInput.alignment = topAlignment;
      }
      if (topInitiative && !mergedCombatInput.initiative) {
        mergedCombatInput.initiative = topInitiative;
      }
      if (topSpellDc !== undefined && mergedCombatInput.spellDc === undefined) {
        mergedCombatInput.spellDc = topSpellDc;
      }

      const hasExplicitCombat =
        Object.keys(mergedCombatInput).length > 0 || Boolean(sheetSummary);
      const combat = hasExplicitCombat
        ? normalizeCombatState(mergedCombatInput, sheetSummary, parsedLevel)
        : undefined;
      const trackers = normalizeTrackers(rawTrackers);
      const rawGrimoire = getField(fm, ["grimoire", "grimorio", "grimório"]);
      const grimoire =
        rawGrimoire &&
        typeof rawGrimoire === "object" &&
        !Array.isArray(rawGrimoire)
          ? normalizeGrimoireConfig(rawGrimoire)
          : undefined;
      const rawChronicleGrimoire = getField(fm, [
        "chronicle_grimoire",
        "book_grimoire",
        "livro_grimorio",
        "cronica_grimorio",
      ]);
      const chronicleGrimoire =
        rawChronicleGrimoire &&
        typeof rawChronicleGrimoire === "object" &&
        !Array.isArray(rawChronicleGrimoire)
          ? normalizeGrimoireConfig(rawChronicleGrimoire)
          : undefined;

      const record: PcRecord = {
        ...base,
        type: "pc",
        player: asString(getField(fm, ["player", "jogador"])),
        className: asString(getField(fm, ["class", "classe"])),
        level: parsedLevel,
        status: parseNpcStatus(getField(fm, ["status", "estado"]) ?? "alive"),
        factions,
        isMine: asBoolean(getField(fm, ["is_mine", "meu_personagem"])),
        stats,
        sheetNoteRef: asString(getField(fm, ["sheet_note", "ficha", "ficha_nota"])),
        characterSheet: asString(getField(fm, ["character_sheet"])),
        characterId: asString(getField(fm, ["character_id"])),
        sheetSummary,
        combat,
        trackers: trackers.length > 0 ? trackers : undefined,
        satelliteNotes: [],
        bookChapters: [],
        grimoire,
        chronicleGrimoire,
      };
      return record;
    }

    case "location": {
      const rawParent = asString(
        getField(fm, ["parent", "fica em", "location", "localizacao", "localização"])
      );
      const record: LocationRecord = {
        ...base,
        type: "location",
        locationType: parseLocationType(getField(fm, ["location_type", "tipo_local"])),
        parent: rawParent ? stripWikilink(rawParent) : undefined,
        map: cleanImageRef(asString(getField(fm, ["map", "mapa"])) ?? ""),
      };
      return record;
    }

    case "lore": {
      const related = asStringArray(
        getField(fm, ["related", "relacionados", "factions", "afiliacao", "afiliação"]),
        true
      );
      const record: LoreRecord = {
        ...base,
        type: "lore",
        category: asString(getField(fm, ["category", "categoria"])),
        related,
      };
      return record;
    }

    case "item": {
      const rawHolder = asString(
        getField(fm, ["holder", "está com/em", "esta com/em", "posse", "location", "localizacao", "localização"])
      );
      const rawReset = normalizeKey(
        asString(getField(fm, ["charges_reset"])) ?? ""
      );
      const chargesReset: ItemRecord["chargesReset"] =
        rawReset === "short" || rawReset === "curto"
          ? "short"
          : rawReset === "long" || rawReset === "longo"
          ? "long"
          : rawReset === "dawn" || rawReset === "amanhecer"
          ? "dawn"
          : rawReset === "manual"
          ? "manual"
          : undefined;
      const parsedWeight = parseWeightField(
        getField(fm, ["weight", "peso"]),
        getField(fm, ["weight_unit", "unidade_peso", "unidade de peso"])
      );
      const record: ItemRecord = {
        ...base,
        type: "item",
        holder: rawHolder ? stripWikilink(rawHolder) : undefined,
        rarity: asString(getField(fm, ["rarity", "raridade"])),
        category: asString(getField(fm, ["category", "categoria"])),
        weight: parsedWeight.weight,
        weightUnit: parsedWeight.weightUnit,
        value: asString(getField(fm, ["value", "valor", "price", "preco", "preço"])),
        stat: asString(getField(fm, ["stat", "bonus", "bônus"])),
        slot: asString(getField(fm, ["slot", "espaco", "espaço"])),
        attunement:
          getField(fm, ["attunement", "sintonizacao", "sintonização"]) !== undefined
            ? asBoolean(getField(fm, ["attunement", "sintonizacao", "sintonização"]))
            : undefined,
        charges: asNumber(getField(fm, ["charges", "cargas"])),
        chargesReset,
        isGlobal: !base.campaignSlug || undefined,
      };
      return record;
    }

    case "monster": {
      const campaigns = asStringArray(
        getField(fm, ["campaigns", "campanhas", "campaign", "campanha"]),
        true
      );
      const record: MonsterRecord = {
        ...base,
        type: "monster",
        system: asString(getField(fm, ["system", "sistema"])),
        creatureType: asString(getField(fm, ["creature_type", "tipo_criatura"])),
        cr: asString(getField(fm, ["cr", "nd"])),
        campaigns,
      };
      return record;
    }
  }
}

export interface CanonicalFrontmatterInput {
  type: EntityType;
  title?: string;
  campaign?: string;
  system?: string;
  role?: string;
  campaignRole?: CampaignRole;
  status?: string;
  setting?: string;
  accent?: string;
  started?: string;
  number?: number;
  act?: string;
  chapter?: string;
  date?: string;
  locations?: string[];
  location?: string;
  factions?: string[];
  player?: string;
  className?: string;
  level?: number;
  isMine?: boolean;
  locationType?: LocationType;
  parent?: string;
  category?: string;
  related?: string[];
  holder?: string;
  rarity?: string;
  creatureType?: string;
  cr?: string;
  campaigns?: string[];
  cover?: string;
  gallery?: string[];
  gmOnly?: boolean;
  tags?: string[];
}

export function buildCanonicalFrontmatter(
  input: CanonicalFrontmatterInput
): Record<string, unknown> {
  const fm: Record<string, unknown> = {
    type: input.type,
  };

  if (input.title) fm.title = input.title;
  if (input.type !== "campaign" && input.type !== "monster" && input.campaign) {
    fm.campaign = input.campaign;
  }

  switch (input.type) {
    case "campaign":
      fm.system = input.system || "D&D 5e";
      fm.role = input.campaignRole || "player";
      fm.status = input.status || "active";
      if (input.setting) fm.setting = input.setting;
      if (input.accent) fm.accent = input.accent;
      if (input.started) fm.started = input.started;
      break;
    case "session":
      if (input.number !== undefined) fm.number = input.number;
      if (input.act) fm.act = input.act;
      if (input.chapter) fm.chapter = input.chapter;
      if (input.date) fm.date = input.date;
      if (input.locations && input.locations.length > 0) {
        fm.locations = input.locations.map(toWikilink);
      }
      break;
    case "npc":
      fm.status = input.status || "alive";
      if (input.role) fm.role = input.role;
      if (input.location) fm.location = toWikilink(input.location);
      if (input.factions && input.factions.length > 0) {
        fm.factions = input.factions.map(toWikilink);
      }
      break;
    case "pc":
      if (input.player) fm.player = input.player;
      if (input.className) fm.class = input.className;
      if (input.level !== undefined) fm.level = input.level;
      fm.status = input.status || "alive";
      if (input.factions && input.factions.length > 0) {
        fm.factions = input.factions.map(toWikilink);
      }
      if (input.isMine) fm.is_mine = true;
      break;
    case "location":
      fm.location_type = input.locationType || "building";
      if (input.parent) fm.parent = toWikilink(input.parent);
      break;
    case "lore":
      if (input.category) fm.category = input.category;
      if (input.related && input.related.length > 0) {
        fm.related = input.related.map(toWikilink);
      }
      break;
    case "item":
      if (input.holder) fm.holder = toWikilink(input.holder);
      if (input.rarity) fm.rarity = input.rarity;
      if (input.category) fm.category = input.category;
      break;
    case "monster":
      if (input.system) fm.system = input.system;
      if (input.creatureType) fm.creature_type = input.creatureType;
      if (input.cr) fm.cr = input.cr;
      if (input.campaigns && input.campaigns.length > 0) {
        fm.campaigns = input.campaigns;
      }
      break;
  }

  if (input.cover) fm.cover = input.cover;
  if (input.gallery && input.gallery.length > 0) fm.gallery = input.gallery;
  if (input.gmOnly) fm.gm_only = true;
  if (input.tags && input.tags.length > 0) fm.tags = input.tags;

  return fm;
}

function escapeYamlString(str: string): string {
  if (/^[a-zA-Z0-9 _.-]+$/.test(str) && !/^(true|false|null|yes|no)$/i.test(str)) {
    return str;
  }
  return `"${str.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function serializeFrontmatter(fm: Record<string, unknown>): string {
  const lines: string[] = ["---"];
  for (const [key, value] of Object.entries(fm)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      lines.push(`${key}:`);
      for (const item of value) {
        if (typeof item === "string") {
          lines.push(`  - ${escapeYamlString(item)}`);
        } else {
          lines.push(`  - ${String(item)}`);
        }
      }
    } else if (typeof value === "string") {
      lines.push(`${key}: ${escapeYamlString(value)}`);
    } else if (typeof value === "number" || typeof value === "boolean") {
      lines.push(`${key}: ${String(value)}`);
    }
  }
  lines.push("---");
  return lines.join("\n");
}

export interface CharacterBookChapterInput {
  path: string;
  fileName: string;
  folder: string;
  pcFolder: string;
  frontmatter?: Record<string, unknown> | null;
  body: string;
  mtime: number;
}

const PROLOGUE_NAME_RE =
  /^(?:0+\s*[-._]\s*)?(prologo|prologue|origem|origin|backstory|historia|biografia)(?:\b|$)/;
const TALE_NAME_RE = /^(?:\d+\s*[-._]\s*)?(conto|tale|carta|letter)(?:\b|$)/;
const CHAPTER_NAME_RE =
  /^(?:\d+\s*[-._]\s*)?(capitulo|chapter)(?:\b|$)/;

/**
 * Classifies whether a note inside a character's dedicated folder is a solo
 * literary chapter, tale, letter, or prologue belonging to the Character's Book.
 */
export function classifyCharacterBookChapter(
  input: CharacterBookChapterInput
): CharacterBookChapter | null {
  const fm = input.frontmatter ?? {};
  const lowerFile = normalizeKey(input.fileName);
  if (lowerFile.endsWith(".excalidraw") || lowerFile.includes("excalidraw")) {
    return null;
  }

  const rawType = asString(getField(fm, ["type", "tipo"]));
  const normType = rawType ? normalizeKey(rawType) : "";
  if (
    normType === "sheet" ||
    normType === "ficha" ||
    normType === "character-sheet" ||
    asString(getField(fm, ["sheet_for"]))
  ) {
    return null;
  }

  // Must live under the PC's dedicated folder
  if (!input.pcFolder || !input.path.startsWith(`${input.pcFolder}/`)) {
    return null;
  }

  const relFolder =
    input.folder === input.pcFolder
      ? ""
      : input.folder.startsWith(`${input.pcFolder}/`)
      ? input.folder.slice(input.pcFolder.length + 1)
      : "";
  const firstSubfolder = relFolder
    ? normalizeKey(relFolder.split("/")[0] ?? "")
    : "";

  const inBookSubfolder =
    Boolean(firstSubfolder) && PC_BOOK_SUBFOLDER_RE.test(firstSubfolder);
  const hasBookFlag = asBoolean(getField(fm, ["book", "livro"]));
  const hasBookType = Boolean(normType) && PC_BOOK_EXPLICIT_TYPES.has(normType);
  const hasDirectBookName =
    !relFolder &&
    (PROLOGUE_NAME_RE.test(lowerFile) ||
      TALE_NAME_RE.test(lowerFile) ||
      CHAPTER_NAME_RE.test(lowerFile));

  if (!inBookSubfolder && !hasBookFlag && !hasBookType && !hasDirectBookName) {
    return null;
  }

  const explicitOrder = asNumber(
    getField(fm, ["order", "ordem", "number", "numero", "número"])
  );
  const leadingNumMatch = input.fileName.match(/^\s*(\d+)\s*[-._:\s]/);
  const fileOrder = leadingNumMatch
    ? Number.parseInt(leadingNumMatch[1], 10)
    : undefined;
  const order =
    explicitOrder !== undefined
      ? Math.floor(explicitOrder)
      : fileOrder !== undefined && Number.isFinite(fileOrder)
      ? fileOrder
      : undefined;

  let kind: CharacterBookChapterKind = "chapter";
  if (
    normType === "prologue" ||
    normType === "prologo" ||
    normType === "origem" ||
    normType === "backstory" ||
    firstSubfolder === "prologo" ||
    firstSubfolder === "prologue" ||
    firstSubfolder === "origem" ||
    PROLOGUE_NAME_RE.test(lowerFile) ||
    order === 0
  ) {
    kind = "prologue";
  } else if (
    normType === "tale" ||
    normType === "conto" ||
    normType === "letter" ||
    normType === "carta" ||
    firstSubfolder === "contos" ||
    firstSubfolder === "tales" ||
    firstSubfolder === "cartas" ||
    firstSubfolder === "letters" ||
    TALE_NAME_RE.test(lowerFile)
  ) {
    kind = "tale";
  }

  const titleFromFm = asString(
    getField(fm, ["title", "titulo", "título", "name", "nome"])
  );
  const strippedFileName = input.fileName
    .replace(/^\s*\d+\s*[-._:]\s*/, "")
    .trim();
  const title = titleFromFm || strippedFileName || input.fileName;

  const rawBody = stripYamlFrontmatter(input.body);
  const wordCount = countMarkdownWords(rawBody);

  return {
    path: input.path,
    fileName: input.fileName,
    title,
    kind,
    order,
    date: asString(getField(fm, ["date", "data"])),
    act: asString(getField(fm, ["act", "ato"])),
    subtitle: asString(
      getField(fm, ["subtitle", "subtitulo", "subtítulo", "chapter", "capitulo", "capítulo"])
    ),
    gmOnly: asBoolean(getField(fm, ["gm_only", "gm-only", "somente_mestre"])) || undefined,
    spoiler: asBoolean(getField(fm, ["spoiler", "spoilers"])) || undefined,
    wordCount,
    mtime: input.mtime,
  };
}

export function sortCharacterBookChapters(
  chapters: readonly CharacterBookChapter[]
): CharacterBookChapter[] {
  const kindRank: Record<CharacterBookChapterKind, number> = {
    prologue: 0,
    tale: 1,
    chapter: 1,
  };
  return [...chapters].sort((a, b) => {
    const rankDiff = kindRank[a.kind] - kindRank[b.kind];
    if (rankDiff !== 0) return rankDiff;
    const aHasOrder = a.order !== undefined;
    const bHasOrder = b.order !== undefined;
    if (aHasOrder && bHasOrder && a.order !== b.order) {
      return (a.order ?? 0) - (b.order ?? 0);
    }
    if (aHasOrder !== bHasOrder) return aHasOrder ? -1 : 1;
    if (a.date && b.date && a.date !== b.date) {
      return a.date.localeCompare(b.date);
    }
    return a.title.localeCompare(b.title);
  });
}
