import type { Dnd5eAbilityScore, Dnd5eSheetSummary } from "./types";

type AbilityKey = "str" | "dex" | "con" | "int" | "wis" | "cha";

const ABILITY_ALIASES: Record<AbilityKey, string[]> = {
  str: ["str", "strength", "for", "forca"],
  dex: ["dex", "dexterity", "des", "destreza"],
  con: ["con", "constitution", "constituicao"],
  int: ["int", "intelligence", "inteligencia"],
  wis: ["wis", "wisdom", "sab", "sabedoria"],
  cha: ["cha", "charisma", "car", "carisma"],
};

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function readNumber(val: unknown): number | undefined {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function readString(val: unknown): string | undefined {
  if (typeof val !== "string") return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseClassesList(rawClasses: unknown): {
  summary?: string;
  totalLevel?: number;
} {
  if (!Array.isArray(rawClasses)) return {};
  const parts: string[] = [];
  let sumLevel = 0;

  for (const entry of rawClasses) {
    if (!isRecord(entry)) continue;
    const cname =
      readString(entry.name) ??
      readString(entry.class) ??
      readString(entry.className);
    const subclass =
      readString(entry.subclass) ?? readString(entry.subclassName);
    const lvl = readNumber(entry.level);
    if (lvl !== undefined && lvl > 0) {
      sumLevel += lvl;
    }
    if (!cname) continue;
    const label = subclass ? `${cname} (${subclass})` : cname;
    parts.push(lvl !== undefined ? `${label} ${lvl}` : label);
  }

  return {
    summary: parts.length > 0 ? parts.join(" / ") : undefined,
    totalLevel: sumLevel > 0 ? sumLevel : undefined,
  };
}

function parseAbilities(
  rawAbilities: unknown
): Partial<Record<AbilityKey, Dnd5eAbilityScore>> | undefined {
  if (!isRecord(rawAbilities)) return undefined;
  const result: Partial<Record<AbilityKey, Dnd5eAbilityScore>> = {};
  let count = 0;

  const normalizedKeys = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rawAbilities)) {
    const norm = k
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    normalizedKeys.set(norm, v);
  }

  for (const abilityKey of Object.keys(ABILITY_ALIASES) as AbilityKey[]) {
    let rawVal: unknown;
    for (const alias of ABILITY_ALIASES[abilityKey]) {
      if (normalizedKeys.has(alias)) {
        rawVal = normalizedKeys.get(alias);
        break;
      }
    }
    if (rawVal === undefined) continue;

    let score: number | undefined;
    let mod: number | undefined;
    if (isRecord(rawVal)) {
      score =
        readNumber(rawVal.score) ??
        readNumber(rawVal.total) ??
        readNumber(rawVal.value) ??
        readNumber(rawVal.base);
      mod = readNumber(rawVal.modifier) ?? readNumber(rawVal.mod);
    } else {
      score = readNumber(rawVal);
    }

    if (score !== undefined) {
      result[abilityKey] = {
        score,
        mod: mod ?? Math.floor((score - 10) / 2),
      };
      count += 1;
    }
  }

  return count > 0 ? result : undefined;
}

function readAcValue(val: unknown): number | undefined {
  const direct = readNumber(val);
  if (direct !== undefined) return direct;
  if (isRecord(val)) {
    return (
      readNumber(val.total) ??
      readNumber(val.value) ??
      readNumber(val.current) ??
      readNumber(val.base)
    );
  }
  return undefined;
}

/**
 * Pure defensive parser for `automated-dnd-character-sheet` (`v0.40.830`) sidecar JSON.
 * Handles both full nested v0.40+ structures (`identity`, `build`, `hitPoints`,
 * `defences`, `abilities`, `rulesContext`) and compact flat formats.
 * Strictly read-only: never mutates the input object.
 */
export function parseDnd5eSidecarJson(
  rawJson: unknown,
  existing: Dnd5eSheetSummary | undefined,
  characterId: string
): Dnd5eSheetSummary | undefined {
  if (!isRecord(rawJson)) return existing;

  // Support optional envelope like { character: { ... } } or { data: { ... } }
  const root: Record<string, unknown> = isRecord(rawJson.character)
    ? rawJson.character
    : isRecord(rawJson.data)
    ? rawJson.data
    : rawJson;

  const identity = isRecord(root.identity) ? root.identity : undefined;
  const build = isRecord(root.build) ? root.build : undefined;
  const combat = isRecord(root.combat) ? root.combat : undefined;
  const defences = isRecord(root.defences)
    ? root.defences
    : isRecord(root.defenses)
    ? root.defenses
    : undefined;
  const rulesContext = isRecord(root.rulesContext)
    ? root.rulesContext
    : undefined;

  const hpObj = isRecord(root.hitPoints)
    ? root.hitPoints
    : isRecord(root.hp)
    ? root.hp
    : isRecord(combat?.hitPoints)
    ? combat.hitPoints
    : isRecord(combat?.hp)
    ? combat.hp
    : undefined;

  const hpCurrent =
    readNumber(hpObj?.current) ??
    readNumber(root.currentHp) ??
    readNumber(root.hpCurrent);
  const hpMax =
    readNumber(hpObj?.max) ??
    readNumber(hpObj?.maximum) ??
    readNumber(root.maxHp) ??
    readNumber(root.hpMax);
  const hpTemp =
    readNumber(hpObj?.temp) ??
    readNumber(hpObj?.temporary) ??
    readNumber(root.tempHp) ??
    readNumber(root.hpTemp);

  const ac =
    readAcValue(defences?.armorClass) ??
    readAcValue(defences?.ac) ??
    readAcValue(root.armorClass) ??
    readAcValue(root.ac) ??
    readAcValue(combat?.armorClass) ??
    readAcValue(combat?.ac);

  const buildClasses = parseClassesList(build?.classes);
  const rootClasses = parseClassesList(root.classes);
  const classSummary =
    readString(build?.classSummary) ??
    buildClasses.summary ??
    readString(root.classSummary) ??
    rootClasses.summary ??
    readString(build?.class) ??
    readString(root.class);

  const level =
    readNumber(build?.level) ??
    readNumber(build?.totalLevel) ??
    buildClasses.totalLevel ??
    readNumber(root.level) ??
    rootClasses.totalLevel;

  const name =
    readString(identity?.name) ??
    readString(root.name) ??
    existing?.name;

  const race =
    readString(identity?.species) ??
    readString(identity?.race) ??
    readString(root.species) ??
    readString(root.race) ??
    existing?.race;

  const background =
    readString(identity?.background) ??
    readString(build?.background) ??
    readString(root.background) ??
    existing?.background;

  const edition =
    readString(rulesContext?.edition) ??
    readString(root.edition) ??
    existing?.edition;

  const status =
    readString(identity?.status) ??
    readString(root.status) ??
    existing?.status;

  const abilities =
    parseAbilities(root.abilities) ??
    parseAbilities(build?.abilities) ??
    existing?.abilities;

  return {
    characterId,
    name,
    level: level ?? existing?.level,
    classSummary: classSummary ?? existing?.classSummary,
    edition,
    status,
    race,
    background,
    hpCurrent: hpCurrent ?? existing?.hpCurrent,
    hpMax: hpMax ?? existing?.hpMax,
    hpTemp: hpTemp ?? existing?.hpTemp,
    ac: ac ?? existing?.ac,
    abilities,
    source: "sidecar",
  };
}

/**
 * Parses a raw JSON string defensively; returns `existing` if JSON is malformed.
 */
export function parseDnd5eSidecarText(
  rawText: string,
  existing: Dnd5eSheetSummary | undefined,
  characterId: string
): Dnd5eSheetSummary | undefined {
  try {
    const parsed: unknown = JSON.parse(rawText);
    return parseDnd5eSidecarJson(parsed, existing, characterId);
  } catch {
    return existing;
  }
}
