import type {
  Dnd5eAbilityKey,
  Dnd5eAbilityScore,
  Dnd5eAttackSummary,
  Dnd5eProficiencyLevel,
  Dnd5eSavingThrow,
  Dnd5eSheetSummary,
  Dnd5eSkillSummary,
  Dnd5eSpellcastingSummary,
  Dnd5eSpellSlotSummary,
  Dnd5eSpellSummary,
} from "./types";

const ABILITY_KEYS: readonly Dnd5eAbilityKey[] = [
  "str",
  "dex",
  "con",
  "int",
  "wis",
  "cha",
];

const ABILITY_ALIASES: Record<Dnd5eAbilityKey, string[]> = {
  str: ["str", "strength", "for", "forca"],
  dex: ["dex", "dexterity", "des", "destreza"],
  con: ["con", "constitution", "constituicao"],
  int: ["int", "intelligence", "inteligencia"],
  wis: ["wis", "wisdom", "sab", "sabedoria"],
  cha: ["cha", "charisma", "car", "carisma"],
};

interface StandardSkillDef {
  readonly id: string;
  readonly name: string;
  readonly ability: Dnd5eAbilityKey;
  readonly aliases: readonly string[];
}

export const DND5E_STANDARD_SKILLS: readonly StandardSkillDef[] = [
  { id: "acrobatics", name: "Acrobatics", ability: "dex", aliases: ["acrobatics", "acrobacia"] },
  { id: "animal-handling", name: "Animal Handling", ability: "wis", aliases: ["animal handling", "animal-handling", "lidar com animais"] },
  { id: "arcana", name: "Arcana", ability: "int", aliases: ["arcana", "arcanismo"] },
  { id: "athletics", name: "Athletics", ability: "str", aliases: ["athletics", "atletismo"] },
  { id: "deception", name: "Deception", ability: "cha", aliases: ["deception", "enganacao"] },
  { id: "history", name: "History", ability: "int", aliases: ["history", "historia"] },
  { id: "insight", name: "Insight", ability: "wis", aliases: ["insight", "intuicao"] },
  { id: "intimidation", name: "Intimidation", ability: "cha", aliases: ["intimidation", "intimidacao"] },
  { id: "investigation", name: "Investigation", ability: "int", aliases: ["investigation", "investigacao"] },
  { id: "medicine", name: "Medicine", ability: "wis", aliases: ["medicine", "medicina"] },
  { id: "nature", name: "Nature", ability: "int", aliases: ["nature", "natureza"] },
  { id: "perception", name: "Perception", ability: "wis", aliases: ["perception", "percepcao"] },
  { id: "performance", name: "Performance", ability: "cha", aliases: ["performance", "atuacao"] },
  { id: "persuasion", name: "Persuasion", ability: "cha", aliases: ["persuasion", "persuasao"] },
  { id: "religion", name: "Religion", ability: "int", aliases: ["religion", "religiao"] },
  { id: "sleight-of-hand", name: "Sleight of Hand", ability: "dex", aliases: ["sleight of hand", "sleight-of-hand", "prestidigitacao"] },
  { id: "stealth", name: "Stealth", ability: "dex", aliases: ["stealth", "furtividade"] },
  { id: "survival", name: "Survival", ability: "wis", aliases: ["survival", "sobrevivencia"] },
];

function isRecord(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function normText(val: string): string {
  return val
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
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

function readNamedString(val: unknown): string | undefined {
  const direct = readString(val);
  if (direct) return direct;
  if (isRecord(val)) {
    return readString(val.name) ?? readString(val.label) ?? readString(val.title);
  }
  return undefined;
}

function normalizeAbilityKey(raw: unknown): Dnd5eAbilityKey | undefined {
  const str = readString(raw);
  if (!str) return undefined;
  const norm = normText(str);
  for (const key of ABILITY_KEYS) {
    if (ABILITY_ALIASES[key].includes(norm)) return key;
  }
  return undefined;
}

function sumModifierValues(rawModifiers: unknown): number {
  if (!Array.isArray(rawModifiers)) return 0;
  let sum = 0;
  for (const entry of rawModifiers) {
    const direct = readNumber(entry);
    if (direct !== undefined) {
      sum += direct;
      continue;
    }
    if (isRecord(entry)) {
      if (entry.enabled === false) continue;
      const v = readNumber(entry.value) ?? readNumber(entry.amount) ?? readNumber(entry.bonus);
      if (v !== undefined) sum += v;
    }
  }
  return sum;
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

function parseClassInstances(
  rawInstances: unknown,
  rawLevelHistory: unknown
): {
  summary?: string;
  totalLevel?: number;
} {
  if (!Array.isArray(rawInstances) || rawInstances.length === 0) return {};

  const levelCounts = new Map<string, number>();
  let historyTotal = 0;
  if (Array.isArray(rawLevelHistory)) {
    for (const entry of rawLevelHistory) {
      if (!isRecord(entry)) continue;
      historyTotal += 1;
      const cid = readString(entry.classInstanceId);
      if (cid) {
        levelCounts.set(cid, (levelCounts.get(cid) ?? 0) + 1);
      }
    }
  }

  const parts: string[] = [];
  for (const inst of rawInstances) {
    if (!isRecord(inst)) continue;
    const cname = readString(inst.name);
    if (!cname) continue;
    const subclass = readString(inst.subclassName) ?? readString(inst.subclass);
    const cid = readString(inst.id);
    const lvl =
      (cid ? levelCounts.get(cid) : undefined) ?? readNumber(inst.level);
    const label = subclass ? `${cname} (${subclass})` : cname;
    parts.push(lvl !== undefined && lvl > 0 ? `${label} ${lvl}` : label);
  }

  return {
    summary: parts.length > 0 ? parts.join(" / ") : undefined,
    totalLevel: historyTotal > 0 ? historyTotal : undefined,
  };
}

function parseAbilities(
  rawAbilities: unknown
): Partial<Record<Dnd5eAbilityKey, Dnd5eAbilityScore>> | undefined {
  if (!isRecord(rawAbilities)) return undefined;
  const result: Partial<Record<Dnd5eAbilityKey, Dnd5eAbilityScore>> = {};
  let count = 0;

  const normalizedKeys = new Map<string, unknown>();
  for (const [k, v] of Object.entries(rawAbilities)) {
    normalizedKeys.set(normText(k), v);
  }

  for (const abilityKey of ABILITY_KEYS) {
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
      const manualOverride = readNumber(rawVal.manualOverride);
      const explicitScore =
        readNumber(rawVal.score) ??
        readNumber(rawVal.total) ??
        readNumber(rawVal.value);
      const base = readNumber(rawVal.base);

      if (manualOverride !== undefined) {
        score = manualOverride;
      } else if (explicitScore !== undefined) {
        score = explicitScore;
      } else if (base !== undefined) {
        score = base + sumModifierValues(rawVal.modifiers);
      }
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

function computeLevelHistoryMaxHp(
  rawLevelHistory: unknown,
  hitPointsObj: Record<string, unknown> | undefined,
  conMod: number
): number | undefined {
  if (!Array.isArray(rawLevelHistory) || rawLevelHistory.length === 0) {
    return undefined;
  }
  let total = 0;
  let counted = 0;
  for (const entry of rawLevelHistory) {
    if (!isRecord(entry) || !isRecord(entry.hitPoints)) continue;
    const dieVal = readNumber(entry.hitPoints.dieValue);
    if (dieVal === undefined) continue;
    total += Math.max(1, dieVal + conMod);
    counted += 1;
  }
  if (counted === 0) return undefined;
  const adjustments = sumModifierValues(hitPointsObj?.adjustments);
  return Math.max(1, total + adjustments);
}

function multiplierToLevel(mult: number): Dnd5eProficiencyLevel {
  if (mult >= 2) return "expertise";
  if (mult >= 1) return "proficient";
  if (mult > 0) return "half";
  return "none";
}

function parseSavingThrowsAndSkills(
  rawProficiencies: unknown,
  abilities: Partial<Record<Dnd5eAbilityKey, Dnd5eAbilityScore>> | undefined,
  proficiencyBonus: number
): {
  savingThrows?: Partial<Record<Dnd5eAbilityKey, Dnd5eSavingThrow>>;
  skills?: Dnd5eSkillSummary[];
} {
  if (!abilities) return {};

  const saveProfs = new Set<Dnd5eAbilityKey>();
  const skillMultipliers = new Map<string, number>();

  if (Array.isArray(rawProficiencies)) {
    for (const entry of rawProficiencies) {
      if (!isRecord(entry)) continue;
      const kind = normText(readString(entry.kind) ?? "");
      const name = readString(entry.name);
      if (!name) continue;
      const mult = readNumber(entry.multiplier) ?? 1;
      if (mult <= 0) continue;

      if (kind === "saving-throw" || kind === "save") {
        const ab = normalizeAbilityKey(name);
        if (ab) saveProfs.add(ab);
      } else if (kind === "skill") {
        const normName = normText(name);
        const match = DND5E_STANDARD_SKILLS.find(
          (sk) => sk.id === normName || sk.aliases.includes(normName)
        );
        if (match) {
          const prev = skillMultipliers.get(match.id) ?? 0;
          if (mult > prev) skillMultipliers.set(match.id, mult);
        }
      }
    }
  }

  const savingThrows: Partial<Record<Dnd5eAbilityKey, Dnd5eSavingThrow>> = {};
  for (const key of ABILITY_KEYS) {
    const ab = abilities[key];
    if (!ab) continue;
    const proficient = saveProfs.has(key);
    savingThrows[key] = {
      mod: ab.mod + (proficient ? proficiencyBonus : 0),
      proficient,
    };
  }

  const skills: Dnd5eSkillSummary[] = DND5E_STANDARD_SKILLS.map((sk) => {
    const abMod = abilities[sk.ability]?.mod ?? 0;
    const mult = skillMultipliers.get(sk.id) ?? 0;
    const level = multiplierToLevel(mult);
    const bonus = Math.floor(proficiencyBonus * mult);
    return {
      id: sk.id,
      name: sk.name,
      ability: sk.ability,
      mod: abMod + bonus,
      level,
    };
  });

  return {
    savingThrows: Object.keys(savingThrows).length > 0 ? savingThrows : undefined,
    skills,
  };
}

function parseSpeedsAndSenses(combatObj: Record<string, unknown> | undefined): {
  speed?: number;
  speeds?: Record<string, number>;
  senses?: string[];
} {
  if (!combatObj) return {};

  let speed: number | undefined;
  let speeds: Record<string, number> | undefined;
  if (isRecord(combatObj.speeds)) {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(combatObj.speeds)) {
      const n = readNumber(v);
      if (n !== undefined && n > 0) {
        out[k] = n;
      }
    }
    if (Object.keys(out).length > 0) {
      speeds = out;
      speed = out.walk ?? Object.values(out)[0];
    }
  } else {
    speed = readNumber(combatObj.speed);
  }

  const senses: string[] = [];
  if (isRecord(combatObj.senses)) {
    for (const [k, v] of Object.entries(combatObj.senses)) {
      const n = readNumber(v);
      if (n !== undefined && n > 0) {
        const label = k.charAt(0).toUpperCase() + k.slice(1);
        senses.push(`${label} ${n} ft`);
      }
    }
  }
  if (Array.isArray(combatObj.customSenses)) {
    for (const entry of combatObj.customSenses) {
      const s = readNamedString(entry);
      if (s) senses.push(s);
    }
  }

  return {
    speed,
    speeds,
    senses: senses.length > 0 ? senses : undefined,
  };
}

function parseActions(rawActions: unknown): Dnd5eAttackSummary[] | undefined {
  if (!Array.isArray(rawActions) || rawActions.length === 0) return undefined;
  const attacks: Dnd5eAttackSummary[] = [];

  for (const entry of rawActions) {
    if (!isRecord(entry)) continue;
    const name = readString(entry.name);
    if (!name) continue;

    const attackObj = isRecord(entry.attack) ? entry.attack : undefined;
    const rawBonus =
      readNumber(entry.attackBonus) ??
      readNumber(attackObj?.bonus) ??
      readNumber(attackObj?.toHit);
    const attackBonus =
      rawBonus !== undefined
        ? rawBonus >= 0
          ? `+${rawBonus}`
          : String(rawBonus)
        : readString(entry.attackBonus) ?? readString(attackObj?.formula);

    let damage =
      readString(entry.damage) ??
      readString(entry.damageFormula) ??
      readString(attackObj?.damage);
    if (!damage && Array.isArray(entry.damageEntries)) {
      const parts: string[] = [];
      for (const dmg of entry.damageEntries) {
        if (!isRecord(dmg)) continue;
        const formula = readString(dmg.formula) ?? readString(dmg.dice);
        const type = readString(dmg.damageType) ?? readString(dmg.type);
        if (formula) {
          parts.push(type ? `${formula} ${type}` : formula);
        }
      }
      if (parts.length > 0) damage = parts.join(" + ");
    }

    const kind =
      readString(entry.actionType) ??
      readString(entry.activation) ??
      readString(entry.kind);

    attacks.push({ name, attackBonus, damage, kind });
  }

  return attacks.length > 0 ? attacks.slice(0, 16) : undefined;
}

function parseSpellcasting(
  rawSpellcasting: unknown,
  abilities: Partial<Record<Dnd5eAbilityKey, Dnd5eAbilityScore>> | undefined,
  proficiencyBonus: number
): Dnd5eSpellcastingSummary | undefined {
  if (!isRecord(rawSpellcasting)) return undefined;

  let ability: Dnd5eAbilityKey | undefined = normalizeAbilityKey(
    rawSpellcasting.ability
  );
  if (!ability && Array.isArray(rawSpellcasting.profiles)) {
    for (const prof of rawSpellcasting.profiles) {
      if (!isRecord(prof)) continue;
      const ab = normalizeAbilityKey(prof.ability);
      if (ab) {
        ability = ab;
        break;
      }
    }
  }

  const abMod = ability ? abilities?.[ability]?.mod : undefined;
  const spellSaveDc =
    readNumber(rawSpellcasting.spellSaveDc) ??
    readNumber(rawSpellcasting.saveDc) ??
    (abMod !== undefined ? 8 + proficiencyBonus + abMod : undefined);
  const spellAttackBonus =
    readNumber(rawSpellcasting.spellAttackBonus) ??
    readNumber(rawSpellcasting.attackBonus) ??
    (abMod !== undefined ? proficiencyBonus + abMod : undefined);

  const slotPools: Dnd5eSpellSlotSummary[] = [];
  if (Array.isArray(rawSpellcasting.slotPools)) {
    for (const pool of rawSpellcasting.slotPools) {
      if (!isRecord(pool)) continue;
      const level = readNumber(pool.level);
      const max = readNumber(pool.maximum) ?? readNumber(pool.max);
      if (level === undefined || max === undefined || max <= 0) continue;
      const spent = readNumber(pool.spent);
      const current =
        readNumber(pool.current) ??
        (spent !== undefined ? Math.max(0, max - spent) : max);
      slotPools.push({
        level,
        current: Math.max(0, Math.min(max, current)),
        max,
        kind: readString(pool.kind),
      });
    }
    slotPools.sort((a, b) => a.level - b.level);
  }

  const spells: Dnd5eSpellSummary[] = [];
  if (Array.isArray(rawSpellcasting.spells)) {
    for (const sp of rawSpellcasting.spells) {
      if (!isRecord(sp)) continue;
      const name = readString(sp.name);
      if (!name) continue;
      const level = readNumber(sp.level) ?? 0;
      spells.push({
        name,
        level,
        prepared: typeof sp.prepared === "boolean" ? sp.prepared : undefined,
        concentration:
          typeof sp.concentration === "boolean" ? sp.concentration : undefined,
        ritual: typeof sp.ritual === "boolean" ? sp.ritual : undefined,
      });
    }
    spells.sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  }

  if (
    spellSaveDc === undefined &&
    spellAttackBonus === undefined &&
    slotPools.length === 0 &&
    spells.length === 0
  ) {
    return undefined;
  }

  return {
    ability,
    spellSaveDc,
    spellAttackBonus,
    slotPools,
    spells,
  };
}

/**
 * Pure defensive parser for `automated-dnd-character-sheet` (`v0.40.830`) sidecar JSON.
 * Handles real v0.40.830 nested structures (`identity`, `build.classInstances`,
 * `build.levelHistory`, `abilities.<full>.base`, `playState`, `proficiencies`,
 * `actions`, `spellcasting`) as well as legacy/compact flat formats.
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
  const playState = isRecord(root.playState) ? root.playState : undefined;
  const combat = isRecord(playState?.combat)
    ? playState.combat
    : isRecord(root.combat)
    ? root.combat
    : undefined;
  const defences = isRecord(root.defences)
    ? root.defences
    : isRecord(root.defenses)
    ? root.defenses
    : undefined;
  const rulesContext = isRecord(root.rulesContext)
    ? root.rulesContext
    : undefined;

  const abilities =
    parseAbilities(root.abilities) ??
    parseAbilities(build?.abilities) ??
    existing?.abilities;

  const conMod = abilities?.con?.mod ?? 0;

  const rootHpObj = isRecord(root.hitPoints)
    ? root.hitPoints
    : isRecord(root.hp)
    ? root.hp
    : undefined;
  const playHpObj = isRecord(playState?.hitPoints)
    ? playState.hitPoints
    : isRecord(combat?.hitPoints)
    ? combat.hitPoints
    : isRecord(combat?.hp)
    ? combat.hp
    : undefined;

  const hpCurrent =
    readNumber(playHpObj?.current) ??
    readNumber(rootHpObj?.current) ??
    readNumber(root.currentHp) ??
    readNumber(root.hpCurrent);
  const hpMax =
    readNumber(rootHpObj?.max) ??
    readNumber(rootHpObj?.maximum) ??
    readNumber(playHpObj?.max) ??
    readNumber(playHpObj?.maximum) ??
    readNumber(root.maxHp) ??
    readNumber(root.hpMax) ??
    computeLevelHistoryMaxHp(build?.levelHistory, rootHpObj, conMod);
  const hpTemp =
    readNumber(playHpObj?.temporary) ??
    readNumber(playHpObj?.temp) ??
    readNumber(rootHpObj?.temp) ??
    readNumber(rootHpObj?.temporary) ??
    readNumber(root.tempHp) ??
    readNumber(root.hpTemp);

  const ac =
    readAcValue(defences?.armorClass) ??
    readAcValue(defences?.ac) ??
    readAcValue(root.armorClass) ??
    readAcValue(root.ac) ??
    readAcValue(combat?.armorClass) ??
    readAcValue(combat?.ac) ??
    readNumber(combat?.manualArmorClass);

  const classInstances = parseClassInstances(
    build?.classInstances,
    build?.levelHistory
  );
  const buildClasses = parseClassesList(build?.classes);
  const rootClasses = parseClassesList(root.classes);
  const classSummary =
    readString(build?.classSummary) ??
    classInstances.summary ??
    buildClasses.summary ??
    readString(root.classSummary) ??
    rootClasses.summary ??
    readString(build?.class) ??
    readString(root.class);

  const level =
    readNumber(build?.level) ??
    readNumber(build?.totalLevel) ??
    classInstances.totalLevel ??
    buildClasses.totalLevel ??
    readNumber(root.level) ??
    rootClasses.totalLevel;

  const effectiveLevel = level ?? existing?.level;
  const proficiencyBonus =
    readNumber(root.proficiencyBonus) ??
    (effectiveLevel !== undefined && effectiveLevel > 0
      ? Math.ceil(effectiveLevel / 4) + 1
      : 2);

  const dexMod = abilities?.dex?.mod;
  const initBonus = readNumber(combat?.initiativeBonus);
  const initiative =
    readNumber(combat?.initiative) ??
    (dexMod !== undefined ? dexMod + (initBonus ?? 0) : initBonus);

  const { speed, speeds, senses } = parseSpeedsAndSenses(combat);

  const deathSavesObj = isRecord(playState?.deathSaves)
    ? playState.deathSaves
    : undefined;
  const deathSaves =
    deathSavesObj &&
    (readNumber(deathSavesObj.successes) !== undefined ||
      readNumber(deathSavesObj.failures) !== undefined)
      ? {
          successes: Math.max(
            0,
            Math.min(3, readNumber(deathSavesObj.successes) ?? 0)
          ),
          failures: Math.max(
            0,
            Math.min(3, readNumber(deathSavesObj.failures) ?? 0)
          ),
        }
      : undefined;

  const inspiration =
    typeof playState?.inspiration === "boolean"
      ? playState.inspiration
      : undefined;
  const exhaustion = readNumber(playState?.exhaustion);
  const conditions: string[] | undefined = Array.isArray(playState?.conditions)
    ? playState.conditions
        .map((c) => readNamedString(c))
        .filter((s): s is string => Boolean(s))
    : undefined;

  const { savingThrows, skills } = parseSavingThrowsAndSkills(
    root.proficiencies,
    abilities,
    proficiencyBonus
  );

  const attacks = parseActions(root.actions);
  const spellcasting = parseSpellcasting(
    root.spellcasting,
    abilities,
    proficiencyBonus
  );

  const name =
    readString(identity?.name) ??
    readString(root.name) ??
    existing?.name;

  const race =
    readNamedString(build?.species) ??
    readNamedString(identity?.species) ??
    readNamedString(identity?.race) ??
    readNamedString(root.species) ??
    readNamedString(root.race) ??
    existing?.race;

  const background =
    readNamedString(build?.background) ??
    readNamedString(identity?.background) ??
    readNamedString(root.background) ??
    existing?.background;

  const edition =
    readString(rulesContext?.defaultEdition) ??
    readString(rulesContext?.edition) ??
    readString(root.edition) ??
    existing?.edition;

  const status =
    readString(identity?.status) ??
    readString(root.status) ??
    existing?.status;

  return {
    characterId,
    name,
    level: effectiveLevel,
    classSummary: classSummary ?? existing?.classSummary,
    edition,
    status,
    race,
    background,
    hpCurrent: hpCurrent ?? existing?.hpCurrent,
    hpMax: hpMax ?? existing?.hpMax,
    hpTemp: hpTemp ?? existing?.hpTemp,
    ac: ac ?? existing?.ac,
    proficiencyBonus,
    initiative: initiative ?? existing?.initiative,
    speed: speed ?? existing?.speed,
    speeds: speeds ?? existing?.speeds,
    senses: senses ?? existing?.senses,
    inspiration: inspiration ?? existing?.inspiration,
    exhaustion: exhaustion ?? existing?.exhaustion,
    conditions:
      conditions && conditions.length > 0 ? conditions : existing?.conditions,
    deathSaves: deathSaves ?? existing?.deathSaves,
    abilities,
    savingThrows: savingThrows ?? existing?.savingThrows,
    skills: skills ?? existing?.skills,
    attacks: attacks ?? existing?.attacks,
    spellcasting: spellcasting ?? existing?.spellcasting,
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
