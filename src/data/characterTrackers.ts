import type { Dnd5eSheetSummary } from "./types";

export type ResourceResetMode = "short" | "long" | "manual";

export interface CharacterCombatState {
  hp: number;
  maxHp: number;
  tempHp: number;
  ac?: number;
  initiative?: string;
  spellDc?: number;
  race?: string;
  subclass?: string;
  alignment?: string;
  hitDiceTotal: number;
  hitDiceUsed: number;
  hitDieType: string;
  deathSuccesses: number;
  deathFailures: number;
}

export interface ResourceTracker {
  id: string;
  label: string;
  current: number;
  max: number;
  resetOn: ResourceResetMode;
}

export interface RestResult {
  combat: CharacterCombatState;
  trackers: ResourceTracker[];
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function asNonEmptyString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function clampInt(value: number, min: number, max: number): number {
  const floored = Math.floor(Number.isFinite(value) ? value : min);
  if (floored < min) return min;
  if (floored > max) return max;
  return floored;
}

function parseResetMode(value: unknown): ResourceResetMode {
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "short" || lower === "curto" || lower === "short_rest") {
      return "short";
    }
    if (lower === "long" || lower === "longo" || lower === "long_rest") {
      return "long";
    }
  }
  return "manual";
}

function makeTrackerId(label: string, fallbackIndex: number): string {
  const slug = label
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || `tracker-${fallbackIndex + 1}`;
}

export function normalizeCombatState(
  raw: unknown,
  sheetSummary?: Dnd5eSheetSummary,
  level?: number
): CharacterCombatState {
  const obj: Record<string, unknown> =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const maxHpRaw =
    asFiniteNumber(obj.maxHp ?? obj.max_hp ?? obj.hpMax ?? obj.hp_max) ??
    sheetSummary?.hpMax ??
    10;
  const maxHp = Math.max(1, Math.floor(maxHpRaw));

  const hpRaw =
    asFiniteNumber(obj.hp ?? obj.hpCurrent ?? obj.hp_current) ??
    sheetSummary?.hpCurrent ??
    maxHp;
  const hp = clampInt(hpRaw, 0, maxHp);

  const tempHpRaw =
    asFiniteNumber(obj.tempHp ?? obj.temp_hp ?? obj.hpTemp ?? obj.hp_temp) ??
    sheetSummary?.hpTemp ??
    0;
  const tempHp = Math.max(0, Math.floor(tempHpRaw));

  const ac = asFiniteNumber(obj.ac ?? obj.ca) ?? sheetSummary?.ac;
  const initiative = asNonEmptyString(
    obj.initiative ?? obj.iniciativa ?? obj.init
  );
  const spellDc = asFiniteNumber(
    obj.spellDc ?? obj.spell_dc ?? obj.cdMagia ?? obj.cd_magia
  );
  const race = asNonEmptyString(obj.race ?? obj.raca) ?? sheetSummary?.race;
  const subclass = asNonEmptyString(obj.subclass ?? obj.subclasse);
  const alignment = asNonEmptyString(obj.alignment ?? obj.alinhamento);

  const defaultHitDiceTotal = Math.max(
    1,
    Math.floor(level ?? sheetSummary?.level ?? 1)
  );
  const hitDiceTotal = Math.max(
    1,
    Math.floor(
      asFiniteNumber(obj.hitDiceTotal ?? obj.hit_dice_total) ??
        defaultHitDiceTotal
    )
  );
  const hitDiceUsed = clampInt(
    asFiniteNumber(obj.hitDiceUsed ?? obj.hit_dice_used) ?? 0,
    0,
    hitDiceTotal
  );
  const hitDieType =
    asNonEmptyString(obj.hitDieType ?? obj.hit_die_type) ?? "d8";

  const deathSuccesses = clampInt(
    asFiniteNumber(obj.deathSuccesses ?? obj.death_successes) ?? 0,
    0,
    3
  );
  const deathFailures = clampInt(
    asFiniteNumber(obj.deathFailures ?? obj.death_failures) ?? 0,
    0,
    3
  );

  return {
    hp,
    maxHp,
    tempHp,
    ac: ac !== undefined ? Math.floor(ac) : undefined,
    initiative,
    spellDc: spellDc !== undefined ? Math.floor(spellDc) : undefined,
    race,
    subclass,
    alignment,
    hitDiceTotal,
    hitDiceUsed,
    hitDieType,
    deathSuccesses,
    deathFailures,
  };
}

export function normalizeTrackers(raw: unknown): ResourceTracker[] {
  if (!Array.isArray(raw)) return [];
  const results: ResourceTracker[] = [];
  const usedIds = new Set<string>();

  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const obj = entry as Record<string, unknown>;
    const label = asNonEmptyString(obj.label ?? obj.name ?? obj.nome);
    if (!label) continue;

    const max = Math.max(1, Math.floor(asFiniteNumber(obj.max ?? obj.total) ?? 1));
    const current = clampInt(
      asFiniteNumber(obj.current ?? obj.atual ?? obj.value) ?? max,
      0,
      max
    );
    const resetOn = parseResetMode(obj.resetOn ?? obj.reset_on ?? obj.reset);
    let id = asNonEmptyString(obj.id) ?? makeTrackerId(label, i);
    while (usedIds.has(id)) {
      id = `${id}-${i + 1}`;
    }
    usedIds.add(id);

    results.push({ id, label, current, max, resetOn });
  }

  return results;
}

export function applyHeal(
  state: CharacterCombatState,
  amount: number
): CharacterCombatState {
  const delta = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (delta === 0) return state;
  const nextHp = clampInt(state.hp + delta, 0, state.maxHp);
  const revived = state.hp === 0 && nextHp > 0;
  return {
    ...state,
    hp: nextHp,
    deathSuccesses: revived ? 0 : state.deathSuccesses,
    deathFailures: revived ? 0 : state.deathFailures,
  };
}

export function applyDamage(
  state: CharacterCombatState,
  amount: number
): CharacterCombatState {
  const dmg = Math.max(0, Math.floor(Number.isFinite(amount) ? amount : 0));
  if (dmg === 0) return state;

  const absorbedByTemp = Math.min(state.tempHp, dmg);
  const nextTempHp = state.tempHp - absorbedByTemp;
  const remainingDmg = dmg - absorbedByTemp;
  const nextHp = Math.max(0, state.hp - remainingDmg);

  return {
    ...state,
    hp: nextHp,
    tempHp: nextTempHp,
  };
}

export function applyTempHp(
  state: CharacterCombatState,
  amount: number
): CharacterCombatState {
  const nextTemp = Math.max(
    0,
    Math.floor(Number.isFinite(amount) ? amount : 0)
  );
  return {
    ...state,
    tempHp: nextTemp,
  };
}

export function toggleHitDie(
  state: CharacterCombatState,
  index: number
): CharacterCombatState {
  if (index < 0 || index >= state.hitDiceTotal) return state;
  const remaining = state.hitDiceTotal - state.hitDiceUsed;
  const nextRemaining = index + 1 === remaining ? index : index + 1;
  return {
    ...state,
    hitDiceUsed: state.hitDiceTotal - nextRemaining,
  };
}

export function toggleDeathSave(
  state: CharacterCombatState,
  kind: "success" | "failure",
  index: number
): CharacterCombatState {
  if (index < 0 || index > 2) return state;
  const currentCount =
    kind === "success" ? state.deathSuccesses : state.deathFailures;
  const nextCount = index < currentCount ? index : Math.min(3, index + 1);

  return kind === "success"
    ? { ...state, deathSuccesses: nextCount }
    : { ...state, deathFailures: nextCount };
}

export function applyShortRest(
  state: CharacterCombatState,
  trackers: ResourceTracker[]
): RestResult {
  const nextTrackers = trackers.map((tr) =>
    tr.resetOn === "short" ? { ...tr, current: tr.max } : tr
  );
  return {
    combat: { ...state },
    trackers: nextTrackers,
  };
}

export function applyLongRest(
  state: CharacterCombatState,
  trackers: ResourceTracker[]
): RestResult {
  const recoveredHitDice = Math.max(1, Math.floor(state.hitDiceTotal / 2));
  const nextHitDiceUsed = Math.max(0, state.hitDiceUsed - recoveredHitDice);

  const nextCombat: CharacterCombatState = {
    ...state,
    hp: state.maxHp,
    tempHp: 0,
    hitDiceUsed: nextHitDiceUsed,
    deathSuccesses: 0,
    deathFailures: 0,
  };

  const nextTrackers = trackers.map((tr) =>
    tr.resetOn === "short" || tr.resetOn === "long"
      ? { ...tr, current: tr.max }
      : tr
  );

  return {
    combat: nextCombat,
    trackers: nextTrackers,
  };
}

export function adjustTracker(
  trackers: ResourceTracker[],
  id: string,
  delta: number
): ResourceTracker[] {
  const step = Math.trunc(Number.isFinite(delta) ? delta : 0);
  if (step === 0) return trackers;
  return trackers.map((tr) =>
    tr.id === id
      ? { ...tr, current: clampInt(tr.current + step, 0, tr.max) }
      : tr
  );
}

export function setTrackerCurrent(
  trackers: ResourceTracker[],
  id: string,
  nextValue: number
): ResourceTracker[] {
  return trackers.map((tr) =>
    tr.id === id
      ? { ...tr, current: clampInt(nextValue, 0, tr.max) }
      : tr
  );
}

export function addTracker(
  trackers: ResourceTracker[],
  input: { label: string; max: number; resetOn: ResourceResetMode }
): ResourceTracker[] {
  const label = input.label.trim();
  if (!label) return trackers;
  const max = Math.max(1, Math.floor(Number.isFinite(input.max) ? input.max : 1));
  const existingIds = new Set(trackers.map((t) => t.id));
  let id = makeTrackerId(label, trackers.length);
  let suffix = 2;
  while (existingIds.has(id)) {
    id = `${makeTrackerId(label, trackers.length)}-${suffix}`;
    suffix += 1;
  }

  return [
    ...trackers,
    {
      id,
      label,
      current: max,
      max,
      resetOn: input.resetOn,
    },
  ];
}

export function removeTracker(
  trackers: ResourceTracker[],
  id: string
): ResourceTracker[] {
  return trackers.filter((tr) => tr.id !== id);
}

export function serializeCombatForFrontmatter(
  state: CharacterCombatState
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    hp: state.hp,
    maxHp: state.maxHp,
    tempHp: state.tempHp,
    hitDiceTotal: state.hitDiceTotal,
    hitDiceUsed: state.hitDiceUsed,
    hitDieType: state.hitDieType,
    deathSuccesses: state.deathSuccesses,
    deathFailures: state.deathFailures,
  };
  if (state.ac !== undefined) out.ac = state.ac;
  if (state.initiative) out.initiative = state.initiative;
  if (state.spellDc !== undefined) out.spellDc = state.spellDc;
  if (state.race) out.race = state.race;
  if (state.subclass) out.subclass = state.subclass;
  if (state.alignment) out.alignment = state.alignment;
  return out;
}

export function serializeTrackersForFrontmatter(
  trackers: ResourceTracker[]
): Record<string, unknown>[] {
  return trackers.map((tr) => ({
    id: tr.id,
    label: tr.label,
    current: tr.current,
    max: tr.max,
    resetOn: tr.resetOn,
  }));
}
