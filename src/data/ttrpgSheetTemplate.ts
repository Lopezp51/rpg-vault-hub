import type { ResolvedLanguage } from "../i18n/index";
import type { PcRecord } from "./types";

const TTRPG_CODEBLOCK_REGEX =
  /```(?:badges|stats|healthpoints|consumable|event-btns|ability|ability-cards|skills|skill-cards|weapons|initiative|spell-components)\b/i;

const GENERIC_PC_FOLDERS = new Set([
  "pcs",
  "personagens",
  "grupo",
  "party",
]);

export interface TtrpgSheetTemplateInput {
  name: string;
  campaign?: string;
  race?: string;
  className?: string;
  subclass?: string;
  alignment?: string;
  level?: number;
  hp?: number;
  ac?: number;
  hitDie?: string;
  initiative?: string;
  spellDc?: number;
  lang?: ResolvedLanguage;
}

/**
 * Pure check: returns true if the Markdown text contains at least one
 * TTRPG UI Toolkit fenced code block.
 */
export function detectTtrpgToolkitBlocks(markdown: string): boolean {
  return TTRPG_CODEBLOCK_REGEX.test(markdown);
}

/**
 * Pure check: returns true if a note basename looks like a dedicated character sheet
 * (e.g. "Ficha", "Ficha Completa", "Ficha - Cassandra", "Character Sheet").
 */
export function isSheetNoteFileName(fileName: string): boolean {
  const normalized = fileName
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return (
    normalized === "ficha" ||
    normalized === "sheet" ||
    normalized.startsWith("ficha ") ||
    normalized.startsWith("ficha-") ||
    normalized.startsWith("ficha_") ||
    normalized.startsWith("sheet ") ||
    normalized.startsWith("sheet-") ||
    normalized.startsWith("sheet_") ||
    normalized.endsWith(" ficha") ||
    normalized.endsWith(" sheet")
  );
}

/**
 * Sanitizes a character name into a safe, unique prefix for TTRPG UI Toolkit
 * `state_key` entries so characters in the same vault never collide.
 */
export function sanitizeStateKeyPrefix(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "character";
}

function sanitizeSheetFileNameSegment(name: string): string {
  return (
    name
      .trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .replace(/\s+/g, " ")
      .replace(/\.+$/g, "")
      .trim() || "Personagem"
  );
}

/**
 * Computes the canonical vault path for a PC's dedicated TTRPG UI Toolkit sheet note.
 * - Dedicated subfolder (e.g. `Campanhas/CoS/PCs/Cassandra/Cassandra.md`) -> `.../Cassandra/Ficha.md`
 * - Generic PCs folder (e.g. `Campanhas/CoS/PCs/Theron.md`) -> `.../PCs/Ficha - Theron.md`
 */
export function resolveSheetNoteTargetPath(
  pc: Pick<PcRecord, "folder" | "title">,
  lang: ResolvedLanguage = "pt-BR"
): string {
  const folder = pc.folder.replace(/^\/+|\/+$/g, "");
  const lastSegment = (folder.split("/").pop() ?? "").toLowerCase();
  const baseLabel = lang === "en" ? "Sheet" : "Ficha";

  if (folder && !GENERIC_PC_FOLDERS.has(lastSegment)) {
    return `${folder}/${baseLabel}.md`;
  }
  const safeName = sanitizeSheetFileNameSegment(pc.title);
  const fileName = `${baseLabel} - ${safeName}.md`;
  return folder ? `${folder}/${fileName}` : fileName;
}

/**
 * Formats a sheet path for storage in the PC note's `sheet_note` frontmatter:
 * uses just the basename when both live in the same folder, else the full vault path.
 */
export function formatSheetNoteFrontmatterRef(
  pcFolder: string,
  sheetPath: string
): string {
  const cleanFolder = pcFolder.replace(/^\/+|\/+$/g, "");
  const cleanSheet = sheetPath.replace(/^\/+|\/+$/g, "");
  if (cleanFolder && cleanSheet.startsWith(`${cleanFolder}/`)) {
    const rest = cleanSheet.slice(cleanFolder.length + 1);
    if (!rest.includes("/")) {
      return rest;
    }
  }
  return cleanSheet;
}

function yamlScalar(value: string): string {
  const trimmed = value.trim();
  if (
    trimmed.length === 0 ||
    /^[-+0-9]/.test(trimmed) ||
    /[:#[\]{}&*!|>'"%@`,?]/.test(trimmed)
  ) {
    return JSON.stringify(trimmed);
  }
  return trimmed;
}

/**
 * Pure generator for a clean, ready-to-play TTRPG UI Toolkit Markdown sheet.
 */
export function buildTtrpgSheetTemplate(input: TtrpgSheetTemplateInput): string {
  const lang: ResolvedLanguage = input.lang ?? "pt-BR";
  const isPt = lang === "pt-BR";

  const name = input.name.trim() || (isPt ? "Personagem" : "Character");
  const race = input.race?.trim() || (isPt ? "Humano" : "Human");
  const className = input.className?.trim() || (isPt ? "Guerreiro" : "Fighter");
  const subclass = input.subclass?.trim() || "";
  const alignment = input.alignment?.trim() || (isPt ? "Neutro" : "Neutral");
  const level =
    typeof input.level === "number" && Number.isFinite(input.level) && input.level > 0
      ? Math.floor(input.level)
      : 1;
  const hp =
    typeof input.hp === "number" && Number.isFinite(input.hp) && input.hp > 0
      ? Math.floor(input.hp)
      : 12;
  const ac =
    typeof input.ac === "number" && Number.isFinite(input.ac) && input.ac > 0
      ? Math.floor(input.ac)
      : 14;
  const hitDie = /^d(?:4|6|8|10|12)$/i.test(input.hitDie?.trim() ?? "")
    ? input.hitDie!.trim().toLowerCase()
    : "d10";
  const initiative = input.initiative?.trim() || "+2";
  const spellDc =
    typeof input.spellDc === "number" && Number.isFinite(input.spellDc) && input.spellDc > 0
      ? Math.floor(input.spellDc)
      : undefined;
  const keyPrefix = sanitizeStateKeyPrefix(name);

  const fmLines: string[] = [
    "---",
    "type: sheet",
    `sheet_for: ${JSON.stringify(`[[${name}]]`)}`,
  ];
  if (input.campaign?.trim()) {
    fmLines.push(`campaign: ${yamlScalar(input.campaign)}`);
  }
  fmLines.push(`race: ${yamlScalar(race)}`);
  fmLines.push(`class: ${yamlScalar(className)}`);
  if (subclass) {
    fmLines.push(`subclass: ${yamlScalar(subclass)}`);
  }
  fmLines.push(`alignment: ${yamlScalar(alignment)}`);
  fmLines.push(`level: ${level}`);
  fmLines.push(`hp: ${hp}`);
  fmLines.push(`ac: ${ac}`);
  fmLines.push(`initiative: ${JSON.stringify(initiative)}`);
  if (spellDc !== undefined) {
    fmLines.push(`spell_dc: ${spellDc}`);
  }
  fmLines.push("ouro: 0");
  fmLines.push("prata: 0");
  fmLines.push("cobre: 0");
  fmLines.push("---");

  const badgeItems: string[] = [
    `  - label: ${isPt ? "Raça" : "Race"}`,
    "    value: '{{ frontmatter.race }}'",
    `  - label: ${isPt ? "Classe" : "Class"}`,
    "    value: '{{ frontmatter.class }}'",
  ];
  if (subclass) {
    badgeItems.push(`  - label: ${isPt ? "Subclasse" : "Subclass"}`);
    badgeItems.push("    value: '{{ frontmatter.subclass }}'");
  }
  badgeItems.push(
    `  - label: ${isPt ? "Nível" : "Level"}`,
    "    value: '{{ frontmatter.level }}'",
    `  - label: ${isPt ? "CA" : "AC"}`,
    "    value: '{{ frontmatter.ac }}'",
    `  - label: ${isPt ? "Iniciativa" : "Initiative"}`,
    "    value: '{{ frontmatter.initiative }}'"
  );
  if (spellDc !== undefined) {
    badgeItems.push(
      `  - label: ${isPt ? "CD Magia" : "Spell DC"}`,
      "    value: '{{ frontmatter.spell_dc }}'"
    );
  }

  return [
    ...fmLines,
    "",
    `# ${name}`,
    "",
    "```badges",
    "items:",
    ...badgeItems,
    "dense: 0",
    "```",
    "",
    `## ${isPt ? "❤️ Vida & Descansos" : "❤️ Health & Rests"}`,
    "",
    "```healthpoints",
    `state_key: ${keyPrefix}_health`,
    "health: '{{ frontmatter.hp }}'",
    "death_saves: always",
    "hitdice:",
    `  dice: ${hitDie}`,
    "  value: '{{ frontmatter.level }}'",
    'reset_on: ["short-rest", "long-rest"]',
    "```",
    "",
    "```event-btns",
    "items:",
    `  - name: ${isPt ? "Descanso Curto" : "Short Rest"}`,
    "    value: short-rest",
    `  - name: ${isPt ? "Descanso Longo" : "Long Rest"}`,
    "    value: long-rest",
    "```",
    "",
    `## ${isPt ? "⚡ Atributos" : "⚡ Abilities"}`,
    "",
    "```ability",
    "abilities:",
    "  strength: 10",
    "  dexterity: 14",
    "  constitution: 14",
    "  intelligence: 10",
    "  wisdom: 12",
    "  charisma: 12",
    "",
    "proficiencies:",
    "  - constitution",
    "```",
    "",
    `### ${isPt ? "🎯 Perícias" : "🎯 Skills"}`,
    "",
    "```skills",
    "proficiencies:",
    "  - Perception",
    "  - Stealth",
    "```",
    "",
    `## ${isPt ? "⚔️ Armas & Equipamento" : "⚔️ Weapons & Equipment"}`,
    "",
    "```weapons",
    `state_key: ${keyPrefix}_weapons`,
    "items:",
    `  - name: ${isPt ? "Arma Principal" : "Main Weapon"}`,
    "    type: Martial Melee",
    "    damage: 1d8",
    "    damage_type: Slashing",
    "    properties:",
    "      - Versatile",
    "```",
    "",
    "```badges",
    "items:",
    `  - label: ${isPt ? "🟡 Ouro" : "🟡 Gold"}`,
    "    value: '{{ frontmatter.ouro }}'",
    `  - label: ${isPt ? "⚪ Prata" : "⚪ Silver"}`,
    "    value: '{{ frontmatter.prata }}'",
    `  - label: ${isPt ? "🟤 Cobre" : "🟤 Copper"}`,
    "    value: '{{ frontmatter.cobre }}'",
    "dense: 1",
    "```",
    "",
    `## ${isPt ? "📦 Cargas & Recursos" : "📦 Resources & Charges"}`,
    "",
    "```consumable",
    "items:",
    `  - label: "${isPt ? "✨ Recurso Principal" : "✨ Core Feature"}"`,
    `    state_key: ${keyPrefix}_feature_1`,
    "    uses: 2",
    "    reset_on: short-rest",
    `  - label: "${isPt ? "🔹 Espaços de 1º Nível" : "🔹 1st-Level Slots"}"`,
    `    state_key: ${keyPrefix}_slot_1`,
    "    uses: 2",
    "    reset_on: long-rest",
    "```",
    "",
    `## ${isPt ? "📜 Traços & Habilidades" : "📜 Traits & Features"}`,
    "",
    `- **${isPt ? "Traço Racial" : "Racial Trait"}:** ${isPt ? "Descreva aqui as habilidades da sua raça." : "Describe your racial traits here."}`,
    `- **${isPt ? "Habilidade de Classe" : "Class Feature"}:** ${isPt ? "Descreva aqui os recursos principais da sua classe." : "Describe your key class features here."}`,
    "",
  ].join("\n");
}
