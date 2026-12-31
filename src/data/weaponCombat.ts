import type { ResolvedInventoryItem } from "./types";

/**
 * Pure D&D 5e weapon attack/damage calculator and Roll20 macro formatter.
 * Derives proficiency bonus, ability modifiers (STR/DEX/Finesse/Ranged),
 * magic bonuses, full damage formulas, and ready-to-paste Roll20 commands
 * directly from `Ficha.md` (`ability` + `weapons` blocks + level) and
 * optional explicit overrides on `Mochila.md` items.
 *
 * Kept strictly pure (no `obsidian` import) for unit testability.
 */

export type AbilityKey = "str" | "dex" | "con" | "int" | "wis" | "cha";

export interface SheetAbilityScores {
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  cha?: number;
}

export interface SheetWeaponSpec {
  name: string;
  type?: string;
  damage?: string;
  damageType?: string;
  properties: string[];
  attackBonus?: string;
}

export interface SheetCombatProfile {
  level?: number;
  proficiencyBonus?: number;
  abilities: SheetAbilityScores;
  weapons: SheetWeaponSpec[];
}

export interface ResolvedWeaponCombat {
  /** Signed to-hit bonus string, e.g. `"+7"` or `"+2"` */
  attackBonusText?: string;
  /** Numeric to-hit bonus */
  attackBonusNum?: number;
  /** Compact damage formula with modifier, e.g. `"1d4+4"` or `"1d12-1"` */
  damageFormula?: string;
  /** Damage type, e.g. `"Slashing"`, `"Piercing"` */
  damageType?: string;
  /** Weapon properties from sheet, e.g. `["Finesse", "Reach"]` */
  properties: string[];
  /** Selected ability key used for calculation (when derived) */
  abilityUsed?: AbilityKey;
  /** Ability modifier used */
  abilityMod?: number;
  /** Proficiency bonus included */
  proficiencyBonus?: number;
  /** Magic bonus detected (e.g. +1 from "Longsword +1") */
  magicBonus: number;
  /** Ready-to-paste attack roll formula, e.g. `"1d20+7"` */
  rollAttack?: string;
  /** Ready-to-paste damage roll formula, e.g. `"1d4+4"` */
  rollDamage?: string;
  /** Ready-to-paste critical damage formula, e.g. `"2d4+4"` */
  rollCrit?: string;
}

const FINESSE_HINT_REGEX =
  /\b(?:chicote|whip|adaga|dagger|rapieira|rapier|shortsword|espada\s+curta|cimitarra|scimitar|dardo|dart)\b/i;

const RANGED_HINT_REGEX =
  /\b(?:arco|bow|longbow|shortbow|besta|crossbow|funda|sling|zarabatana|blowgun|pistola|pistol|mosquete|musket)\b/i;

const DICE_EXPR_REGEX = /^(\d+)d(\d+)(?:\s*([+-]\s*\d+))?$/i;

function normalizeMatchKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function computeAbilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function computeProficiencyBonus(level: number | undefined): number {
  if (typeof level !== "number" || !Number.isFinite(level) || level < 1) {
    return 2;
  }
  return Math.floor((Math.floor(level) - 1) / 4) + 2;
}

export function formatSignedBonus(value: number): string {
  const rounded = Math.trunc(value);
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

export function parseSignedBonus(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const cleaned = raw.trim().replace(/\s+/g, "");
  const m = cleaned.match(/^([+-]?\d+)$/);
  if (!m) return undefined;
  const num = Number.parseInt(m[1], 10);
  return Number.isFinite(num) ? num : undefined;
}

export function detectMagicBonusFromName(name: string): number {
  const m = name.match(/(?:^|\s)\+(\d)\b/);
  if (!m) return 0;
  const n = Number.parseInt(m[1], 10);
  return Number.isFinite(n) && n > 0 && n <= 5 ? n : 0;
}

/**
 * Extracts ability scores (`strength`..`charisma`) from `ttrpg-ui-toolkit`
 * ```` ```ability ```` or ```` ```ability-cards ```` fenced blocks.
 */
export function parseAbilityScoresFromSheet(
  rawMarkdown: string
): SheetAbilityScores {
  const out: SheetAbilityScores = {};
  const blockRegex = /```(?:ability|ability-cards)\s*\r?\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  const mapKey: Record<string, AbilityKey> = {
    strength: "str",
    str: "str",
    forca: "str",
    dexterity: "dex",
    dex: "dex",
    destreza: "dex",
    constitution: "con",
    con: "con",
    constituicao: "con",
    intelligence: "int",
    int: "int",
    inteligencia: "int",
    wisdom: "wis",
    wis: "wis",
    sabedoria: "wis",
    charisma: "cha",
    cha: "cha",
    carisma: "cha",
  };

  while ((match = blockRegex.exec(rawMarkdown)) !== null) {
    const body = match[1];
    const lines = body.replace(/\r\n/g, "\n").split("\n");
    for (const line of lines) {
      const kv = line.match(/^\s*([a-zA-ZÀ-ÿ_]+)\s*:\s*(\d+)\s*$/);
      if (!kv) continue;
      const keyNorm = normalizeMatchKey(kv[1]);
      const ab = mapKey[keyNorm];
      if (!ab) continue;
      const num = Number.parseInt(kv[2], 10);
      if (Number.isFinite(num) && num >= 1 && num <= 40) {
        out[ab] = num;
      }
    }
  }

  return out;
}

/**
 * Extracts weapon specifications from `ttrpg-ui-toolkit` ```` ```weapons ```` blocks.
 */
export function parseWeaponsFromSheet(rawMarkdown: string): SheetWeaponSpec[] {
  const specs: SheetWeaponSpec[] = [];
  const blockRegex = /```weapons\s*\r?\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(rawMarkdown)) !== null) {
    const lines = match[1].replace(/\r\n/g, "\n").split("\n");
    const itemsIdx = lines.findIndex((l) => /^\s*items\s*:\s*$/.test(l));
    if (itemsIdx === -1) continue;

    let current: SheetWeaponSpec | null = null;
    let inProperties = false;
    let itemIndent: number | null = null;

    for (let i = itemsIdx + 1; i < lines.length; i += 1) {
      const line = lines[i];
      if (!line.trim()) continue;

      const listMatch = line.match(/^(\s*)-\s+(.*)$/);
      if (listMatch) {
        const indent = listMatch[1].length;
        const rest = listMatch[2].trim();

        if (itemIndent === null || indent <= itemIndent) {
          if (itemIndent === null) itemIndent = indent;
          if (current && current.name) {
            specs.push(current);
          }
          current = { name: "", properties: [] };
          inProperties = false;
          const inlineKv = rest.match(/^([a-zA-Z_]+)\s*:\s*(.*)$/);
          if (inlineKv) {
            const k = inlineKv[1].toLowerCase();
            const v = unquoteYaml(inlineKv[2]);
            if (k === "name") current.name = v;
            else if (k === "type") current.type = v;
            else if (k === "damage") current.damage = v;
            else if (k === "damage_type" || k === "damagetype")
              current.damageType = v;
            else if (k === "attack_bonus" || k === "to_hit" || k === "bonus")
              current.attackBonus = v;
          }
          continue;
        }

        if (inProperties && current) {
          const prop = unquoteYaml(rest);
          if (prop) current.properties.push(prop);
          continue;
        }
      }

      if (!current) continue;

      const kv = line.match(/^\s*([a-zA-Z_]+)\s*:\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1].toLowerCase();
      const val = unquoteYaml(kv[2]);

      if (key === "properties") {
        inProperties = true;
        if (val.startsWith("[") && val.endsWith("]")) {
          const inner = val.slice(1, -1);
          for (const part of inner.split(",")) {
            const p = unquoteYaml(part);
            if (p) current.properties.push(p);
          }
          inProperties = false;
        }
        continue;
      }

      inProperties = false;
      if (key === "name") current.name = val;
      else if (key === "type") current.type = val;
      else if (key === "damage") current.damage = val;
      else if (key === "damage_type" || key === "damagetype")
        current.damageType = val;
      else if (key === "attack_bonus" || key === "to_hit" || key === "bonus")
        current.attackBonus = val;
    }

    if (current && current.name) {
      specs.push(current);
    }
  }

  return specs;
}

export function extractSheetCombatProfile(
  rawMarkdown: string,
  level?: number
): SheetCombatProfile {
  const abilities = parseAbilityScoresFromSheet(rawMarkdown);
  const weapons = parseWeaponsFromSheet(rawMarkdown);
  const proficiencyBonus =
    level !== undefined ? computeProficiencyBonus(level) : undefined;
  return {
    level,
    proficiencyBonus,
    abilities,
    weapons,
  };
}

/**
 * Formats a pure dice roll formula for a d20 check with signed bonus (e.g. `1d20+7`).
 */
export function buildD20RollFormula(bonus: number): string {
  const rounded = Math.trunc(bonus);
  if (rounded === 0) return "1d20";
  return `1d20${formatSignedBonus(rounded)}`;
}

/**
 * Builds a clean damage formula (e.g. `1d4+4`, `1d12-1`) and its doubled-dice
 * critical hit counterpart (`2d4+4`, `2d12-1`).
 */
export function buildDamageAndCritFormulas(
  rawDamage: string | undefined,
  extraModifier: number
): { damage?: string; crit?: string } {
  if (!rawDamage) return {};
  const trimmed = rawDamage.trim();
  if (!trimmed) return {};

  // Match simple single dice expression like "1d4", "2d6", "1d8 + 2"
  const simple = trimmed.match(DICE_EXPR_REGEX);
  if (simple) {
    const count = Number.parseInt(simple[1], 10);
    const sides = Number.parseInt(simple[2], 10);
    const explicitModStr = simple[3]?.replace(/\s+/g, "");

    if (explicitModStr) {
      const explicitMod = Number.parseInt(explicitModStr, 10);
      const modSuffix =
        explicitMod === 0 ? "" : formatSignedBonus(explicitMod);
      return {
        damage: `${count}d${sides}${modSuffix}`,
        crit: `${count * 2}d${sides}${modSuffix}`,
      };
    }

    const modSuffix =
      extraModifier === 0 ? "" : formatSignedBonus(extraModifier);
    return {
      damage: `${count}d${sides}${modSuffix}`,
      crit: `${count * 2}d${sides}${modSuffix}`,
    };
  }

  // Fallback: compound dice expression (e.g. "1d8 + 1d6"), preserve as-is
  if (/\d+d\d+/i.test(trimmed)) {
    const compact = trimmed.replace(/\s+/g, "");
    const crit = compact.replace(/(\d+)d(\d+)/gi, (_m, c: string, s: string) => {
      return `${Number.parseInt(c, 10) * 2}d${s}`;
    });
    return { damage: compact, crit };
  }

  return {};
}

function findMatchingSheetWeapon(
  itemName: string,
  weapons: readonly SheetWeaponSpec[]
): SheetWeaponSpec | undefined {
  const target = normalizeMatchKey(itemName);
  if (!target) return undefined;

  const exact = weapons.find((w) => normalizeMatchKey(w.name) === target);
  if (exact) return exact;

  // Strip magic suffix like "+1" for matching base weapon entry
  const baseTarget = target.replace(/\s*\+\d+\s*$/, "").trim();
  if (baseTarget && baseTarget !== target) {
    const baseMatch = weapons.find(
      (w) => normalizeMatchKey(w.name) === baseTarget
    );
    if (baseMatch) return baseMatch;
  }

  return weapons.find((w) => {
    const wKey = normalizeMatchKey(w.name);
    return wKey.length >= 3 && (target.includes(wKey) || wKey.includes(target));
  });
}

/**
 * Resolves attack bonus, damage formula, damage type, properties, and Roll20
 * roll commands for an inventory weapon item.
 */
export function resolveWeaponCombatStats(
  item: Pick<
    ResolvedInventoryItem,
    "name" | "category" | "stat" | "attackBonus" | "damageType"
  >,
  profile?: SheetCombatProfile
): ResolvedWeaponCombat | undefined {
  if (item.category !== "weapon") return undefined;

  const sheetWeapon = profile
    ? findMatchingSheetWeapon(item.name, profile.weapons)
    : undefined;

  const properties = sheetWeapon ? [...sheetWeapon.properties] : [];
  const damageType = item.damageType ?? sheetWeapon?.damageType;
  const magicBonus = detectMagicBonusFromName(item.name);

  const abilities = profile?.abilities ?? {};
  const strMod =
    abilities.str !== undefined ? computeAbilityModifier(abilities.str) : undefined;
  const dexMod =
    abilities.dex !== undefined ? computeAbilityModifier(abilities.dex) : undefined;

  const propNorms = properties.map((p) => normalizeMatchKey(p));
  const typeNorm = normalizeMatchKey(sheetWeapon?.type ?? "");

  const isFinesse =
    propNorms.some((p) => p.includes("finesse") || p.includes("acuidade")) ||
    (!sheetWeapon && FINESSE_HINT_REGEX.test(item.name));
  const isRanged =
    typeNorm.includes("ranged") ||
    typeNorm.includes("distancia") ||
    propNorms.some((p) => p.includes("ammunition") || p.includes("municao")) ||
    (!sheetWeapon && RANGED_HINT_REGEX.test(item.name));

  let abilityUsed: AbilityKey | undefined;
  let abilityMod: number | undefined;

  if (isFinesse) {
    if (dexMod !== undefined && strMod !== undefined) {
      if (dexMod >= strMod) {
        abilityUsed = "dex";
        abilityMod = dexMod;
      } else {
        abilityUsed = "str";
        abilityMod = strMod;
      }
    } else if (dexMod !== undefined) {
      abilityUsed = "dex";
      abilityMod = dexMod;
    } else if (strMod !== undefined) {
      abilityUsed = "str";
      abilityMod = strMod;
    }
  } else if (isRanged) {
    if (dexMod !== undefined) {
      abilityUsed = "dex";
      abilityMod = dexMod;
    }
  } else if (strMod !== undefined) {
    abilityUsed = "str";
    abilityMod = strMod;
  }

  const profBonus =
    profile?.proficiencyBonus ??
    (profile?.level !== undefined
      ? computeProficiencyBonus(profile.level)
      : undefined);

  const explicitAttack =
    parseSignedBonus(item.attackBonus) ??
    parseSignedBonus(sheetWeapon?.attackBonus);

  let attackBonusNum: number | undefined;
  if (explicitAttack !== undefined) {
    attackBonusNum = explicitAttack;
  } else if (abilityMod !== undefined && profBonus !== undefined) {
    attackBonusNum = abilityMod + profBonus + magicBonus;
  }

  const rawDamageSource =
    item.stat && /\d+d\d+/i.test(item.stat)
      ? item.stat
      : sheetWeapon?.damage ?? item.stat;

  const damageModifier = (abilityMod ?? 0) + magicBonus;
  const { damage: damageFormula, crit: critFormula } =
    buildDamageAndCritFormulas(rawDamageSource, damageModifier);

  if (attackBonusNum === undefined && !damageFormula) {
    return undefined;
  }

  return {
    attackBonusText:
      attackBonusNum !== undefined
        ? formatSignedBonus(attackBonusNum)
        : undefined,
    attackBonusNum,
    damageFormula,
    damageType,
    properties,
    abilityUsed,
    abilityMod,
    proficiencyBonus: profBonus,
    magicBonus,
    rollAttack:
      attackBonusNum !== undefined
        ? buildD20RollFormula(attackBonusNum)
        : undefined,
    rollDamage: damageFormula,
    rollCrit: critFormula,
  };
}
